-- RC Snackbar eSG: Datenbank für den Onlineshop (Supabase / Postgres)
-- Alle Tabellen liegen im Schema "shop", das von außen nicht erreichbar ist.
-- Der Shop spricht nur mit den Funktionen public.shop_*, die Rolle und Regeln selbst prüfen.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema shop;
revoke all on schema shop from public;

create table shop.einstellungen (
  id boolean primary key default true check (id),
  min_cent int not null default 100,
  max_cent int not null default 2150,
  max_lagertage int not null default 7,
  kalender_bis date not null default '2030-04-30',
  loeschen_nach_tagen int not null default 90
);
insert into shop.einstellungen default values;

create table shop.pausen (nr int primary key, von time not null, bis time not null);
insert into shop.pausen values (1,'09:10','09:20'), (2,'10:25','10:35'), (6,'15:00','15:10');

create table shop.abholtage (tag int not null, pause int not null references shop.pausen, primary key (tag, pause));
insert into shop.abholtage values (1,1),(1,2),(1,6),(2,1),(2,2),(2,6),(3,1),(3,2),(3,6),(4,1),(4,2),(4,6),(5,1),(5,2);

create table shop.packtermine (tag int primary key, von time not null, fertig time not null, pause int not null references shop.pausen);
insert into shop.packtermine values (1,'14:00','15:00',6), (3,'10:35','15:00',2), (4,'10:35','15:00',2);

create table shop.schliessungen (
  id uuid primary key default gen_random_uuid(),
  von date not null, bis date not null check (bis >= von),
  name text not null check (length(name) between 1 and 60),
  art text not null default 'eigen' check (art in ('ferien','feiertag','eigen')),
  pausen int[]                      -- null = ganzer Tag
);

create table shop.produkte (
  id text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  name text not null check (length(name) between 1 and 60),
  cent int not null check (cent between 1 and 10000),
  kategorie text not null check (length(kategorie) between 1 and 30),
  bild text not null default '' check (bild = '' or bild ~ '^bilder/[A-Za-z0-9._-]+$'),
  aktion boolean not null default false,
  verfuegbar boolean not null default true,
  sort int not null default 1000
);

-- Nur Team und Admins haben ein Konto mit Code. Schüler melden sich mit Name und Klasse an.
create table shop.personen (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  rolle text not null default 'team' check (rolle in ('team','admin')),
  code_hash text not null,
  fehlversuche int not null default 0,
  gesperrt_bis timestamptz
);
create unique index on shop.personen (lower(name));

-- person_id gesetzt = Team, sonst Schüler mit name und klasse.
-- Schüler sehen nur Bestellungen ihrer eigenen Sitzung. Wer einen fremden Namen eintippt, sieht also nichts Fremdes.
create table shop.sitzungen (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea not null unique,
  person_id uuid references shop.personen on delete cascade,
  name text, klasse text,
  gueltig_bis timestamptz not null,
  check (person_id is not null or (length(name) between 3 and 60 and length(klasse) between 1 and 10))
);

create table shop.bestellungen (
  id uuid primary key,
  code text not null,
  sitzung_id uuid references shop.sitzungen on delete set null,
  name text not null, klasse text not null,
  datum date not null, pause int not null references shop.pausen,
  schluss timestamp not null,       -- Ortszeit
  positionen jsonb not null,        -- [{id,name,menge,cent}], Preise vom Zeitpunkt der Bestellung
  summe_cent int not null,
  status text not null default 'neu' check (status in ('neu','gepackt','abgeholt','nicht_abgeholt','storniert')),
  erstellt timestamptz not null default now(),
  unique (datum, code)
);
create index on shop.bestellungen (sitzung_id);

alter table shop.einstellungen enable row level security;
alter table shop.pausen        enable row level security;
alter table shop.abholtage     enable row level security;
alter table shop.packtermine   enable row level security;
alter table shop.schliessungen enable row level security;
alter table shop.produkte      enable row level security;
alter table shop.personen      enable row level security;
alter table shop.sitzungen     enable row level security;
alter table shop.bestellungen  enable row level security;

-- ---------- Interne Helfer ----------

create function shop.jetzt() returns timestamp language sql stable set search_path = '' as
$$ select now() at time zone 'Europe/Berlin' $$;

create function shop.faellt_aus(p_datum date, p_pause int) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from shop.schliessungen s
    where p_datum between s.von and s.bis and (s.pausen is null or p_pause = any(s.pausen)))
$$;

-- Gleiche Regel wie abholfenster() in js/kalender.js
create function shop.abholfenster(p_jetzt timestamp)
returns table (schluss timestamp, packtag date, datum date, pause int, von time, bis time)
language sql stable set search_path = '' set jit = off as $$
  with e as (select * from shop.einstellungen),
  tage as (
    select p_jetzt::date + i as d, extract(isodow from p_jetzt::date + i)::int as tag
    from generate_series(0, 119) i, e where p_jetzt::date + i <= e.kalender_bis),
  packen as materialized (
    select t.d, t.d + p.von as start, t.d + p.fertig as fertig,
           lead(t.d + p.fertig) over (order by t.d + p.von) as naechster
    from tage t join shop.packtermine p on p.tag = t.tag
    where t.d + p.von > p_jetzt and not shop.faellt_aus(t.d, p.pause)),
  zeiten as materialized (
    select t.d, a.pause, x.von, x.bis
    from tage t join shop.abholtage a on a.tag = t.tag join shop.pausen x on x.nr = a.pause
    where not shop.faellt_aus(t.d, a.pause)),
  treffer as (
    select p.start, p.d as packtag, z.*
    from packen p join zeiten z on z.d + z.von >= p.fertig
      and (p.naechster is null or z.d + z.von < p.naechster), e
    where z.d - p.d <= e.max_lagertage)
  select t.start, t.packtag, t.d, t.pause, t.von, t.bis from treffer t
  where t.start = (select min(start) from treffer) order by t.d, t.von
$$;

create function shop.person(p_token text, p_rollen text[] default array['team','admin'])
returns shop.personen language plpgsql stable set search_path = '' as $$
declare r shop.personen;
begin
  select p.* into r from shop.sitzungen s join shop.personen p on p.id = s.person_id
   where s.token_hash = sha256(convert_to(coalesce(p_token,''),'UTF8')) and s.gueltig_bis > now();
  if r.id is null then raise exception 'Bitte melde dich neu an.' using errcode = 'P0401'; end if;
  if not r.rolle = any(p_rollen) then raise exception 'Dafür fehlt dir die Berechtigung.' using errcode = 'P0403'; end if;
  return r;
end $$;

create function shop.gast(p_token text) returns shop.sitzungen
language plpgsql stable set search_path = '' as $$
declare s shop.sitzungen;
begin
  select * into s from shop.sitzungen where person_id is null and gueltig_bis > now()
    and token_hash = sha256(convert_to(coalesce(p_token,''),'UTF8'));
  if s.id is null then raise exception 'Bitte melde dich neu an.' using errcode = 'P0401'; end if;
  return s;
end $$;

create function shop.neue_sitzung(p_person uuid, p_name text, p_klasse text, p_dauer interval) returns text
language plpgsql volatile set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  -- Aufräumen: abgelaufene Anmeldungen und alte Bestellungen
  delete from shop.sitzungen where gueltig_bis < now();
  delete from shop.bestellungen where datum < shop.jetzt()::date - (select loeschen_nach_tagen from shop.einstellungen);
  insert into shop.sitzungen (token_hash, person_id, name, klasse, gueltig_bis)
  values (sha256(convert_to(t,'UTF8')), p_person, p_name, p_klasse, now() + p_dauer);
  return t;
end $$;

create function shop.zufall(p_zeichen text, p_laenge int) returns text
language plpgsql volatile set search_path = '' as $$
declare r text := ''; b int; n int := length(p_zeichen);
begin
  while length(r) < p_laenge loop
    b := get_byte(extensions.gen_random_bytes(1), 0);
    if b < 256 - 256 % n then r := r || substr(p_zeichen, b % n + 1, 1); end if;
  end loop;
  return r;
end $$;

create function shop.neuer_code(p_person uuid) returns text
language plpgsql volatile set search_path = '' as $$
declare c text := shop.zufall('0123456789', 5);
begin
  update shop.personen set code_hash = extensions.crypt(c, extensions.gen_salt('bf', 8)),
    fehlversuche = 0, gesperrt_bis = null where id = p_person;
  delete from shop.sitzungen where person_id = p_person;
  return c;
end $$;

-- Nur im SQL-Editor: select shop.admin_anlegen('Vorname Nachname');  → gibt den Code zurück
create function shop.admin_anlegen(p_name text) returns text
language plpgsql volatile set search_path = '' as $$
declare i uuid;
begin
  insert into shop.personen (name, rolle, code_hash) values (p_name, 'admin', '-') returning id into i;
  return shop.neuer_code(i);
end $$;

create function shop.als_json(b shop.bestellungen) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(b) - 'sitzung_id' - 'schluss' || jsonb_build_object(
    'schluss', to_char(b.schluss, 'YYYY-MM-DD"T"HH24:MI'),
    'stornierbar', b.status = 'neu' and shop.jetzt() < b.schluss,
    'entfaellt', b.status in ('neu','gepackt') and shop.faellt_aus(b.datum, b.pause))
$$;

-- ---------- Funktionen für den Shop ----------

create function public.shop_start() returns jsonb
language sql stable security definer set search_path = '' as $$
  with f as (select * from shop.abholfenster(shop.jetzt()))
  select jsonb_build_object(
    'produkte', (select coalesce(jsonb_agg(to_jsonb(p) - 'sort' order by p.sort, p.name), '[]') from shop.produkte p),
    'fenster', jsonb_build_object(
      'schluss', (select to_char(min(schluss), 'YYYY-MM-DD"T"HH24:MI') from f),
      'packtag', (select min(packtag) from f),
      'zeiten', (select coalesce(jsonb_agg(jsonb_build_object('datum', datum, 'pause', pause,
        'von', to_char(von,'HH24:MI'), 'bis', to_char(bis,'HH24:MI')) order by datum, von), '[]') from f)),
    'schliessungen', (select coalesce(jsonb_agg(to_jsonb(s) order by s.von), '[]') from shop.schliessungen s
      where s.bis >= shop.jetzt()::date and s.von <= shop.jetzt()::date + 366))
$$;

create function public.shop_anmelden(p_name text, p_klasse text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare n text := regexp_replace(trim(coalesce(p_name,'')), '\s+', ' ', 'g'); k text := trim(coalesce(p_klasse,''));
begin
  if n !~ '\S \S' or length(n) > 60 then return jsonb_build_object('fehler', 'Bitte gib deinen Vor- und Nachnamen ein.'); end if;
  if length(k) not between 1 and 10 then return jsonb_build_object('fehler', 'Bitte wähle deine Klasse.'); end if;
  return jsonb_build_object('token', shop.neue_sitzung(null, n, k, interval '30 days'), 'name', n, 'klasse', k);
end $$;

-- Gibt bei falschen Daten {fehler} zurück statt abzubrechen, damit der Fehlversuch gezählt bleibt.
create function public.shop_team_anmelden(p_name text, p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r shop.personen;
begin
  select * into r from shop.personen where lower(name) = lower(regexp_replace(trim(p_name), '\s+', ' ', 'g')) for update;
  if r.id is null then return jsonb_build_object('fehler', 'Name oder Code stimmen nicht.'); end if;
  if r.gesperrt_bis > now() then
    return jsonb_build_object('fehler', 'Zu viele Fehlversuche. Versuch es in 15 Minuten noch einmal.');
  end if;
  if extensions.crypt(trim(coalesce(p_code,'')), r.code_hash) <> r.code_hash then
    update shop.personen set
      fehlversuche = case when r.fehlversuche >= 4 then 0 else r.fehlversuche + 1 end,
      gesperrt_bis = case when r.fehlversuche >= 4 then now() + interval '15 minutes' end where id = r.id;
    return jsonb_build_object('fehler', 'Name oder Code stimmen nicht.');
  end if;
  update shop.personen set fehlversuche = 0, gesperrt_bis = null where id = r.id;
  return jsonb_build_object('token', shop.neue_sitzung(r.id, null, null, interval '7 days'), 'name', r.name, 'rolle', r.rolle);
end $$;

create function public.shop_abmelden(p_token text) returns void
language sql volatile security definer set search_path = '' as $$
  delete from shop.sitzungen where token_hash = sha256(convert_to(p_token,'UTF8'))
$$;

create function public.shop_bestellen(p_token text, p_id uuid, p_positionen jsonb, p_datum date, p_pause int, p_summe int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r shop.sitzungen; e shop.einstellungen; b shop.bestellungen; pos jsonb; s int; f record; anzahl int;
begin
  r := shop.gast(p_token);
  perform 1 from shop.sitzungen where id = r.id for update;   -- eine Bestellung nach der anderen
  -- Doppelt gesendet (z. B. schlechtes Netz)? Dann die vorhandene Bestellung zurückgeben.
  select * into b from shop.bestellungen where id = p_id;
  if b.id is not null then
    if b.sitzung_id is distinct from r.id then raise exception 'Ungültige Bestellung.'; end if;
    return shop.als_json(b);
  end if;
  select * into e from shop.einstellungen;
  if jsonb_typeof(p_positionen) is distinct from 'array' or jsonb_array_length(p_positionen) not between 1 and 60 then
    raise exception 'Der Warenkorb ist leer.'; end if;
  select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'menge', x.menge, 'cent', p.cent) order by p.sort),
         sum(p.cent * x.menge), count(*)
    into pos, s, anzahl
    from jsonb_to_recordset(p_positionen) x(id text, menge int) join shop.produkte p on p.id = x.id
   where p.verfuegbar and x.menge between 1 and 50;
  if anzahl <> jsonb_array_length(p_positionen) then
    raise exception 'Ein Artikel ist gerade nicht mehr verfügbar. Bitte prüfe deinen Warenkorb.'; end if;
  if (select count(distinct x->>'id') from jsonb_array_elements(p_positionen) x) <> anzahl then
    raise exception 'Ungültige Bestellung.'; end if;
  if s <> p_summe then raise exception 'Ein Preis hat sich geändert. Bitte prüfe deinen Warenkorb.'; end if;
  if s < e.min_cent then raise exception 'Der Mindestbestellwert ist nicht erreicht.'; end if;
  if s > e.max_cent then raise exception 'Der Höchstbestellwert ist überschritten.'; end if;
  if (select count(*) from shop.bestellungen where lower(name) = lower(r.name) and lower(klasse) = lower(r.klasse) and status = 'neu') >= 5 then
    raise exception 'Unter diesem Namen gibt es schon 5 offene Bestellungen.'; end if;
  select * into f from shop.abholfenster(shop.jetzt()) a where a.datum = p_datum and a.pause = p_pause;
  if f.datum is null then
    raise exception 'Diese Abholzeit ist nicht mehr wählbar. Bitte such dir eine neue aus.' using errcode = 'P0409'; end if;
  loop
    begin
      insert into shop.bestellungen (id, code, sitzung_id, name, klasse, datum, pause, schluss, positionen, summe_cent)
      values (p_id, shop.zufall('ACDEFHJKMNPRTUVWXY34679', 4), r.id, r.name, r.klasse, p_datum, p_pause, f.schluss, pos, s)
      returning * into b;
      exit;
    exception when unique_violation then
      if exists (select 1 from shop.bestellungen where id = p_id) then raise; end if;  -- sonst: Code vergeben, neuer Versuch
    end;
  end loop;
  return shop.als_json(b);
end $$;

create function public.shop_meine(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r shop.sitzungen;
begin
  r := shop.gast(p_token);
  return (select coalesce(jsonb_agg(shop.als_json(b) order by b.erstellt desc), '[]')
    from (select * from shop.bestellungen where sitzung_id = r.id order by erstellt desc limit 10) b);
end $$;

create function public.shop_stornieren(p_token text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare r shop.sitzungen;
begin
  r := shop.gast(p_token);
  update shop.bestellungen set status = 'storniert'
   where id = p_id and sitzung_id = r.id and status = 'neu' and shop.jetzt() < schluss;
  if not found then raise exception 'Die Bestellung lässt sich nicht mehr stornieren.'; end if;
end $$;

-- ---------- Team ----------

create function public.shop_team(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  return (select coalesce(jsonb_agg(shop.als_json(b) order by b.datum, b.pause, b.erstellt), '[]')
    from shop.bestellungen b
   where b.status <> 'storniert' and (b.status in ('neu','gepackt') or b.datum >= shop.jetzt()::date - 14));
end $$;

create function public.shop_status(p_token text, p_id uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  if p_status is null or p_status not in ('neu','gepackt','abgeholt','nicht_abgeholt') then raise exception 'Unbekannter Status.'; end if;
  update shop.bestellungen set status = p_status where id = p_id and status <> 'storniert';
  if not found then raise exception 'Diese Bestellung wurde storniert.'; end if;
end $$;

create function public.shop_verfuegbar(p_token text, p_id text, p_verfuegbar boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  update shop.produkte set verfuegbar = p_verfuegbar where id = p_id;
end $$;

-- ---------- Verwaltung (Admin) ----------

create function public.shop_produkt_speichern(p_token text, p_produkt jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['admin']);
  insert into shop.produkte (id, name, cent, kategorie, bild, aktion)
  values (p_produkt->>'id', trim(p_produkt->>'name'), (p_produkt->>'cent')::int, trim(p_produkt->>'kategorie'),
          coalesce(p_produkt->>'bild',''), coalesce((p_produkt->>'aktion')::boolean, false))
  on conflict (id) do update set name = excluded.name, cent = excluded.cent, kategorie = excluded.kategorie,
    bild = excluded.bild, aktion = excluded.aktion;
end $$;

create function public.shop_produkt_loeschen(p_token text, p_id text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['admin']);
  delete from shop.produkte where id = p_id;
end $$;

create function public.shop_personen(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r shop.personen;
begin
  r := shop.person(p_token, array['admin']);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'rolle', rolle, 'ich', id = r.id)
    order by name), '[]') from shop.personen);
end $$;

-- Gibt den neuen Code im Klartext zurück. Er ist nur dieses eine Mal sichtbar.
create function public.shop_person_anlegen(p_token text, p_name text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare i uuid;
begin
  perform shop.person(p_token, array['admin']);
  insert into shop.personen (name, code_hash) values (regexp_replace(trim(p_name), '\s+', ' ', 'g'), '-')
    on conflict do nothing returning id into i;
  if i is null then raise exception 'Diesen Namen gibt es im Team schon.'; end if;
  return shop.neuer_code(i);
end $$;

create function shop.andere_person(p_token text, p_id uuid) returns void
language plpgsql stable set search_path = '' as $$
declare r shop.personen;
begin
  r := shop.person(p_token, array['admin']);
  if r.id = p_id then raise exception 'Das geht nicht mit dem eigenen Konto.'; end if;
end $$;

create function public.shop_code_neu(p_token text, p_id uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.andere_person(p_token, p_id);
  return shop.neuer_code(p_id);
end $$;

create function public.shop_rolle(p_token text, p_id uuid, p_rolle text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.andere_person(p_token, p_id);
  update shop.personen set rolle = p_rolle where id = p_id;
  delete from shop.sitzungen where person_id = p_id;
end $$;

create function public.shop_person_loeschen(p_token text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.andere_person(p_token, p_id);
  delete from shop.personen where id = p_id;
end $$;

-- Gibt zurück, wie viele offene Bestellungen in die neue Schließung fallen.
create function public.shop_schliessung_anlegen(p_token text, p_von date, p_bis date, p_name text, p_pausen int[]) returns int
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['admin']);
  insert into shop.schliessungen (von, bis, name, pausen) values (p_von, p_bis, trim(p_name), nullif(p_pausen, '{}'));
  return (select count(*) from shop.bestellungen where status in ('neu','gepackt') and datum between p_von and p_bis
    and (p_pausen is null or p_pausen = '{}' or pause = any(p_pausen)));
end $$;

create function public.shop_schliessung_loeschen(p_token text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['admin']);
  delete from shop.schliessungen where id = p_id and art = 'eigen';
end $$;

-- ---------- Rechte: von außen nur die shop_*-Funktionen ----------
revoke all on all tables in schema shop from public;
revoke all on all functions in schema shop from public;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'shop\_%' loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;

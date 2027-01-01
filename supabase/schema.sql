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
  max_pause int default 5 check (max_pause between 1 and 999),   -- Bestellungen je Pause, null = keine Grenze
  kalender_bis date not null default '2030-04-30',
  loeschen_nach_tagen int not null default 60 check (loeschen_nach_tagen >= 30),   -- danach werden Bestellungen gelöscht
  -- Sperre: ab so vielen nicht abgeholten Bestellungen in diesem Zeitraum, für so viele Tage ab dem letzten Termin
  sperre_ab int not null default 2,
  sperre_zeitraum int not null default 60,
  sperre_tage int not null default 14,
  -- Shop pausiert, pause_bis null = bis das Team wieder öffnet
  pause_an boolean not null default false,
  pause_text text not null default '' check (length(pause_text) <= 200),
  pause_bis date,
  gesichert_am date,                 -- letzte Sicherung, die ein Admin heruntergeladen hat
  geheim bytea not null default extensions.gen_random_bytes(32)   -- Schlüssel für shop.wer(), verlässt die Datenbank nie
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
  -- Datei im Ordner bilder oder ein im Teambereich hochgeladenes, verkleinertes Foto
  bild text not null default '' check (length(bild) < 150000 and (bild = '' or bild ~ '^bilder/[A-Za-z0-9._-]+$' or bild ~ '^data:image/(jpeg|webp);base64,[A-Za-z0-9+/=]+$')),
  aktion boolean not null default false,
  aktion_cent int check (aktion_cent between 1 and 10000),   -- Aktionspreis, null = normaler Preis
  ab date,                           -- erhältlich ab: vorher bestellbar, aber erst ab diesem Tag abholbar. null = immer
  verfuegbar boolean not null default true,
  sort int not null default 1000,
  bestand int check (bestand between 0 and 9999),   -- trägt das Team von Hand ein, 0 = ausverkauft, null = keine Angabe
  -- Von der Packung abgeschrieben: {allergene, spuren, vegan, halal, am}. null = noch nicht geprüft
  angaben jsonb,
  -- Snack-Tüte: ids der enthaltenen Artikel. null = normaler Artikel
  inhalt text[] check (cardinality(inhalt) between 2 and 6)
);

-- Snack der Woche, höchstens einer. cent = Angebotspreis, null = normaler Preis
create table shop.tipp (
  id boolean primary key default true check (id),
  produkt text not null references shop.produkte on delete cascade,
  cent int check (cent between 1 and 10000),
  text text not null default '' check (length(text) <= 120),
  bis date not null
);

-- Wünsche fürs Sortiment. Erst wenn das Team einen Wunsch freigibt, sehen ihn alle und können abstimmen.
create table shop.wuensche (
  id uuid primary key default gen_random_uuid(),
  text text not null check (length(text) between 2 and 60),
  frei boolean not null default false,
  von bytea,                         -- Prüfwert aus Name und Klasse, siehe shop.wer(), nach 180 Tagen gelöscht
  sitzung_id uuid,                   -- Anmeldung, die ihn eingereicht hat. Nur sie sieht ihn vor der Freigabe, denn Namen werden nicht geprüft
  erstellt timestamptz not null default now()
);
create unique index on shop.wuensche (lower(text));
create table shop.stimmen (
  wunsch uuid not null references shop.wuensche on delete cascade,
  wer bytea not null,
  erstellt timestamptz not null default now(),
  primary key (wunsch, wer)
);

-- Nur Team und Admins haben ein Konto mit Code. Schüler melden sich mit Name und Klasse an.
create table shop.personen (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  rolle text not null default 'team' check (rolle in ('team','vorstand','admin')),
  code_hash text not null            -- bcrypt, der Code selbst steht nirgends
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
  sitzung_id uuid references shop.sitzungen on delete set null,
  name text not null, klasse text not null,
  datum date not null, pause int not null references shop.pausen,
  schluss timestamp not null,       -- Ortszeit
  positionen jsonb not null,        -- [{id,name,menge,cent,inhalt?:[{id,name}]}], Preise vom Zeitpunkt der Bestellung
  summe_cent int not null,
  geschenk jsonb,                    -- {fuer, nachricht}
  status text not null default 'neu' check (status in ('neu','gepackt','abgeholt','nicht_abgeholt','storniert')),
  erstellt timestamptz not null default now(),
  erlassen boolean not null default false    -- nicht abgeholt, zählt aber nicht für die Sperre
);
create index on shop.bestellungen (sitzung_id);

-- Änderungsverlauf der Artikel: wer hat wann was geändert. Schreibt der Trigger unten, gelöscht wird nach 90 Tagen.
create table shop.verlauf (
  id bigint generated always as identity primary key,
  wann timestamptz not null default now(),
  wer text not null, art text not null check (art in ('neu','geaendert','geloescht')),
  produkt text not null, name text not null,
  vorher jsonb, nachher jsonb          -- bei „geaendert“ nur die geänderten Felder, bei „geloescht“ der ganze Artikel
);

-- Zählt Anmeldeversuche je Internetanschluss in Abschnitten von 10 Minuten. Statt der IP-Adresse steht hier nur ein Prüfwert.
create table shop.versuche (
  schluessel bytea not null, abschnitt timestamptz not null, anzahl int not null,
  primary key (schluessel, abschnitt)
);

alter table shop.versuche      enable row level security;
alter table shop.verlauf       enable row level security;
alter table shop.einstellungen enable row level security;
alter table shop.pausen        enable row level security;
alter table shop.abholtage     enable row level security;
alter table shop.packtermine   enable row level security;
alter table shop.schliessungen enable row level security;
alter table shop.produkte      enable row level security;
alter table shop.tipp          enable row level security;
alter table shop.wuensche      enable row level security;
alter table shop.stimmen       enable row level security;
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
  -- Der Vorstand darf, was das Team darf. Auswertung und Teamliste nennen ihn ausdrücklich, Einstellungen bleiben beim Admin.
  if not (r.rolle = any(p_rollen) or r.rolle = 'vorstand' and 'team' = any(p_rollen)) then raise exception 'Dafür fehlt dir die Berechtigung.' using errcode = 'P0403'; end if;
  perform set_config('shop.wer', r.name, true);   -- nur für diesen Aufruf, für den Änderungsverlauf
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

-- Läuft jede Nacht (unten) und bei jeder Anmeldung. Die Fristen stehen auch in datenschutz.html, dort mit ändern.
create function shop.aufraeumen() returns void language sql volatile set search_path = '' as $$
  delete from shop.bestellungen where datum < shop.jetzt()::date - (select loeschen_nach_tagen from shop.einstellungen);
  delete from shop.sitzungen where gueltig_bis < now();
  delete from shop.stimmen where erstellt < now() - interval '180 days';
  update shop.wuensche set von = null where von is not null and erstellt < now() - interval '180 days';
  delete from shop.verlauf where wann < now() - interval '90 days';
  delete from shop.versuche where abschnitt < now() - interval '1 hour';
$$;

create function shop.neue_sitzung(p_person uuid, p_name text, p_klasse text, p_dauer interval) returns text
language plpgsql volatile set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  perform shop.aufraeumen();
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

create function shop.code_rein(p_code text) returns text
language sql immutable set search_path = '' as $$ select regexp_replace(lower(coalesce(p_code, '')), '[^a-z0-9]', '', 'g') $$;

-- Zehn Zeichen wie k7mfp-2xw9r, ohne die leicht verwechselten i, l, o, 0 und 1
create function shop.neuer_code(p_person uuid) returns text
language plpgsql volatile set search_path = '' as $$
declare c text := shop.zufall('abcdefghjkmnpqrstuvwxyz23456789', 10);
begin
  update shop.personen set code_hash = extensions.crypt(c, extensions.gen_salt('bf', 10)) where id = p_person;
  delete from shop.sitzungen where person_id = p_person;
  return left(c, 5) || '-' || right(c, 5);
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
  select to_jsonb(b) - 'sitzung_id' - 'schluss' - 'erlassen' || jsonb_build_object(
    'schluss', to_char(b.schluss, 'YYYY-MM-DD"T"HH24:MI'),
    'stornierbar', b.status = 'neu' and shop.jetzt() < b.schluss,
    'entfaellt', b.status in ('neu','gepackt') and shop.faellt_aus(b.datum, b.pause))
$$;

-- Tüten in einzelne Artikel zerlegen, wie stuecke() in js/sortiment.js
create function shop.pausiert() returns boolean language sql stable set search_path = '' as $$
  select pause_an and (pause_bis is null or pause_bis >= shop.jetzt()::date) from shop.einstellungen
$$;

create function shop.stuecke(p_positionen jsonb) returns table (id text, menge int)
language sql immutable set search_path = '' as $$
  select t->>'id', sum((x->>'menge')::int)::int
    from jsonb_array_elements(p_positionen) x, jsonb_array_elements(coalesce(x->'inhalt', jsonb_build_array(x))) t group by 1
$$;

create function shop.preis(p shop.produkte) returns int
language sql stable set search_path = '' as $$
  select least(p.cent, case when p.aktion then p.aktion_cent end,
    (select t.cent from shop.tipp t where t.produkt = p.id and t.bis >= shop.jetzt()::date))
$$;

-- Vergleichspreis: normaler Preis, bei Tüten die Summe der einzelnen Artikel
create function shop.statt(p shop.produkte) returns int
language sql stable set search_path = '' as $$
  select case when p.inhalt is null then p.cent else (select sum(shop.preis(t))::int from shop.produkte t where t.id = any(p.inhalt)) end
$$;

-- Prüfwert statt Name, damit niemand doppelt abstimmt. Mit Schlüssel, sonst ließen sich Namen einfach durchprobieren.
create function shop.wer(s shop.sitzungen) returns bytea
language sql stable set search_path = '' as $$
  select extensions.hmac(convert_to(lower(s.name || '|' || s.klasse), 'UTF8'), (select geheim from shop.einstellungen), 'sha256') $$;

-- Wer hat zuletzt etwas nicht abgeholt, und bis wann ist er gesperrt? Termine, die ausgefallen sind, zählen nicht.
create function shop.nicht_abgeholt() returns table (name text, klasse text, anzahl int, bis date)
language sql stable set search_path = '' as $$
  select min(b.name), min(b.klasse), count(*)::int,
         case when count(*) >= e.sperre_ab and max(b.datum) + e.sperre_tage >= shop.jetzt()::date then max(b.datum) + e.sperre_tage end
    from shop.bestellungen b, shop.einstellungen e
   where b.status = 'nicht_abgeholt' and not b.erlassen and b.name <> '' and not shop.faellt_aus(b.datum, b.pause)
     and b.datum >= shop.jetzt()::date - e.sperre_zeitraum
   group by lower(b.name), lower(b.klasse), e.sperre_ab, e.sperre_tage
$$;
create function shop.gesperrt_bis(p_name text, p_klasse text) returns date
language sql stable set search_path = '' as $$
  select bis from shop.nicht_abgeholt() where lower(name) = lower(p_name) and lower(klasse) = lower(p_klasse)
$$;

-- ---------- Funktionen für den Shop ----------

-- Zählt einen Versuch und sagt, ob er noch erlaubt ist. p_name leer = alle Versuche dieses Anschlusses zusammen.
-- cf-connecting-ip setzt Supabase selbst, Anfragen mit eigenem Wert lehnt es ab (403, geprüft am 01.01.2027). Bei IPv6 zählt der ganze Anschluss (/64).
create function shop.versuch(p_art text, p_name text, p_max int, p_zahl int default 1) returns boolean
language plpgsql volatile set search_path = '' as $$
declare kopf jsonb := nullif(current_setting('request.headers', true), '')::jsonb; ip inet := nullif(kopf->>'cf-connecting-ip', '')::inet; n int;
begin
  if kopf is null then return true; end if;   -- Aufruf direkt in der Datenbank. Fehlt nur die Adresse, zählen alle zusammen
  if family(ip) = 6 then ip := network(set_masklen(ip, 64)); end if;
  insert into shop.versuche as v values (
    extensions.hmac(convert_to(concat_ws('|', p_art, lower(p_name), ip), 'UTF8'), (select geheim from shop.einstellungen), 'sha256'),
    date_bin('10 minutes', now(), 'epoch'), p_zahl)
  on conflict (schluessel, abschnitt) do update set anzahl = v.anzahl + p_zahl returning anzahl into n;
  return n <= p_max;
end $$;

-- Freie Plätze in einer Pause, null = keine Grenze
create function shop.frei(p_datum date, p_pause int) returns int language sql stable set search_path = '' as $$
  select case when e.max_pause is not null then   -- greatest() allein würde aus null eine 0 machen
    greatest(0, e.max_pause - (select count(*) from shop.bestellungen b where b.datum = p_datum and b.pause = p_pause and b.status <> 'storniert'))::int end
  from shop.einstellungen e
$$;

-- Ohne Anmeldung lesbar, deshalb nichts Internes: Bestand nur, wenn er knapp ist (bis 3), bei Pausen nur voll oder nicht.
create function shop.startdaten(p_intern boolean) returns jsonb
language sql stable set search_path = '' as $$
  with f as (select * from shop.abholfenster(shop.jetzt()))
  select jsonb_build_object(
    'produkte', (select coalesce(jsonb_agg(to_jsonb(p) - 'sort' || jsonb_build_object(
        'cent', shop.preis(p), 'normal', shop.statt(p), 'basis', p.cent,
        'bestand', case when p_intern or p.bestand <= 3 then p.bestand end) order by p.sort, p.name), '[]') from shop.produkte p),
    'pause', (select jsonb_build_object('text', pause_text, 'bis', pause_bis) from shop.einstellungen where shop.pausiert()),
    'tipp', (select to_jsonb(t) - 'id' from shop.tipp t where t.bis >= shop.jetzt()::date),
    'fenster', jsonb_build_object(
      'schluss', (select to_char(min(schluss), 'YYYY-MM-DD"T"HH24:MI') from f),
      'packtag', (select min(packtag) from f),
      'zeiten', (select coalesce(jsonb_agg(jsonb_build_object('datum', datum, 'pause', pause,
        'von', to_char(von,'HH24:MI'), 'bis', to_char(bis,'HH24:MI'), 'voll', coalesce(shop.frei(datum, pause) = 0, false)) order by datum, von), '[]') from f)),
    'schliessungen', (select coalesce(jsonb_agg(to_jsonb(s) order by s.von), '[]') from shop.schliessungen s
      where s.bis >= shop.jetzt()::date and s.von <= shop.jetzt()::date + 366))
    || case when p_intern then (select jsonb_build_object('max_pause', max_pause, 'gesichert_am', gesichert_am) from shop.einstellungen) else '{}' end
$$;

create function public.shop_start() returns jsonb
language sql stable security definer set search_path = '' as $$ select shop.startdaten(false) $$;

create function public.shop_team_start(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  return shop.startdaten(true);
end $$;

create function public.shop_anmelden(p_name text, p_klasse text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare n text := regexp_replace(trim(coalesce(p_name,'')), '\s+', ' ', 'g'); k text := trim(coalesce(p_klasse,''));
begin
  if n !~ '\S \S' or length(n) > 60 then return jsonb_build_object('fehler', 'Bitte gib deinen Vor- und Nachnamen ein.'); end if;
  if length(k) not between 1 and 10 then return jsonb_build_object('fehler', 'Bitte wähle deine Klasse.'); end if;
  -- Hoch angesetzt, weil sich die ganze Schule einen Anschluss teilt. Bremst nur Programme, die massenhaft Namen anlegen.
  if not shop.versuch('schueler', '', 400) then
    return jsonb_build_object('fehler', 'Gerade melden sich sehr viele auf einmal an. Versuch es in 10 Minuten noch einmal.'); end if;
  return jsonb_build_object('token', shop.neue_sitzung(null, n, k, interval '30 days'), 'name', n, 'klasse', k);
end $$;

-- Code: 31^10 Möglichkeiten. Groß/klein, Striche und Leerzeichen sind egal.
-- Nach 10 falschen Codes für einen Namen (40 für alle zusammen) ist für diesen Internetanschluss höchstens 10 Minuten Pause.
-- Damit niemand das Team aussperren kann, gilt das nicht für Geräte, auf denen es schon mit „7 Tage angemeldet bleiben“ drin war.
-- Die haben p_geraet: ein Prüfwert, den nur ein richtiger Code liefert und der mit einem neuen Code verfällt.
create function public.shop_team_anmelden(p_name text, p_code text, p_merken boolean default false, p_geraet text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r shop.personen; c text := shop.code_rein(p_code); n text := left(coalesce(lower(regexp_replace(trim(p_name), '\s+', ' ', 'g')), ''), 60); g text; frei boolean;
begin
  select * into r from shop.personen where lower(name) = n for share;   -- wartet, falls gerade ein neuer Code entsteht
  g := encode(sha256(convert_to('geraet|' || r.code_hash, 'UTF8')), 'hex');
  frei := coalesce(g = p_geraet, false);
  if not frei and (not shop.versuch('team', n, 10) or not shop.versuch('team-alle', '', 40)) then
    return jsonb_build_object('fehler', 'Zu viele Versuche. Warte 10 Minuten und versuch es dann noch einmal.'); end if;
  -- Auch bei unbekanntem Namen rechnen, damit die Antwortzeit nicht verrät, welche Namen es gibt
  if extensions.crypt(c, coalesce(r.code_hash, extensions.gen_salt('bf', 10))) is distinct from r.code_hash then
    return jsonb_build_object('fehler', 'Name oder Code stimmen nicht.'); end if;
  if not frei then perform shop.versuch('team', n, 0, -1), shop.versuch('team-alle', '', 0, -1); end if;   -- richtig: zählt nicht
  return jsonb_build_object('name', r.name, 'rolle', r.rolle, 'merken', coalesce(p_merken, false),
    'geraet', case when p_merken then g end,
    'token', shop.neue_sitzung(r.id, null, null, case when p_merken then interval '7 days' else interval '8 hours' end));
end $$;

create function public.shop_abmelden(p_token text) returns void
language sql volatile security definer set search_path = '' as $$
  delete from shop.sitzungen where token_hash = sha256(convert_to(p_token,'UTF8'))
$$;

create function public.shop_bestellen(p_token text, p_id uuid, p_positionen jsonb, p_datum date, p_pause int, p_summe int, p_geschenk jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r shop.sitzungen; e shop.einstellungen; b shop.bestellungen; pos jsonb; s int; f record; fenster record; anzahl int; sperre date;
begin
  r := shop.gast(p_token);
  perform 1 from shop.sitzungen where id = r.id for update;   -- eine Bestellung nach der anderen
  -- Doppelt gesendet (z. B. schlechtes Netz)? Dann die vorhandene Bestellung zurückgeben.
  select * into b from shop.bestellungen where id = p_id;
  if b.id is not null then
    if b.sitzung_id is distinct from r.id then raise exception 'Ungültige Bestellung.'; end if;
    return shop.als_json(b);
  end if;
  if shop.pausiert() then raise exception 'Die eSG hat gerade geschlossen. Zurzeit kannst du nichts bestellen.'; end if;
  if p_geschenk is not null and jsonb_typeof(p_geschenk) <> 'null' then
    p_geschenk := jsonb_build_object('fuer', trim(coalesce(p_geschenk->>'fuer', '')), 'nachricht', trim(coalesce(p_geschenk->>'nachricht', '')));
    if length(p_geschenk->>'fuer') not between 1 and 60 or length(p_geschenk->>'nachricht') > 120 then
      raise exception 'Bitte gib an, für wen das Geschenk ist. Die Nachricht darf höchstens 120 Zeichen haben.'; end if;
  else p_geschenk := null; end if;
  sperre := shop.gesperrt_bis(r.name, r.klasse);
  if sperre is not null then
    raise exception 'Du hast mehrere Bestellungen nicht abgeholt und kannst bis zum % nichts bestellen. Sprich das Team an, wenn das nicht stimmt.', to_char(sperre, 'DD.MM.'); end if;
  select * into e from shop.einstellungen;
  if jsonb_typeof(p_positionen) is distinct from 'array' or jsonb_array_length(p_positionen) not between 1 and 60 then
    raise exception 'Der Warenkorb ist leer.'; end if;
  select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'menge', x.menge, 'cent', shop.preis(p))
           || case when p.inhalt is null then '{}' else jsonb_build_object('inhalt',
                (select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by array_position(p.inhalt, t.id)) from shop.produkte t where t.id = any(p.inhalt))) end order by p.sort),
         sum(shop.preis(p) * x.menge), count(*)
    into pos, s, anzahl
    from jsonb_to_recordset(p_positionen) x(id text, menge int) join shop.produkte p on p.id = x.id
   where p.verfuegbar and x.menge between 1 and 50
     and not exists (select 1 from shop.produkte t where t.id = any(p.inhalt) and not t.verfuegbar);
  if anzahl <> jsonb_array_length(p_positionen) then
    raise exception 'Ein Artikel ist gerade nicht mehr verfügbar. Bitte prüfe deinen Warenkorb.'; end if;
  if (select count(distinct x->>'id') from jsonb_array_elements(p_positionen) x) <> anzahl then
    raise exception 'Ungültige Bestellung.'; end if;
  select p.name, p.bestand as rest into f
    from shop.stuecke(pos) x join shop.produkte p on p.id = x.id
   where p.bestand < x.menge limit 1;
  if found then
    raise exception '%', case when f.rest = 0 then format('%s ist gerade ausverkauft. Dein Warenkorb wurde angepasst, bitte prüfe ihn.', f.name)
      when f.rest <= 3 then format('Von %s ist nur noch %s da. Dein Warenkorb wurde angepasst, bitte prüfe ihn.', f.name, f.rest)
      else format('So viel %s ist nicht mehr da. Nimm bitte weniger.', f.name) end; end if;
  if s <> p_summe then raise exception 'Ein Preis hat sich geändert. Bitte prüfe deinen Warenkorb.'; end if;
  if s < e.min_cent then raise exception 'Der Mindestbestellwert ist nicht erreicht.'; end if;
  if s > e.max_cent then raise exception 'Der Höchstbestellwert ist überschritten.'; end if;
  -- Zählt je Anmeldung, nicht je Name: Sonst könnte man andere mit 5 Bestellungen unter ihrem Namen aussperren
  if (select count(*) from shop.bestellungen where sitzung_id = r.id and status = 'neu') >= 5 then
    raise exception 'Du hast schon 5 offene Bestellungen.'; end if;
  select * into fenster from shop.abholfenster(shop.jetzt()) a where a.datum = p_datum and a.pause = p_pause;
  if fenster.datum is null then
    raise exception 'Diese Abholzeit ist nicht mehr wählbar. Bitte such dir eine neue aus.' using errcode = 'P0409'; end if;
  select p.name, p.ab into f from shop.stuecke(pos) x join shop.produkte p on p.id = x.id where p.ab > p_datum limit 1;
  if found then raise exception '% gibt es erst ab dem %. Bitte wähle eine spätere Pause.', f.name, to_char(f.ab, 'DD.MM.'); end if;
  -- Zwei gleichzeitige Bestellungen für dieselbe Pause nacheinander prüfen, sonst rutscht eine zu viel durch
  perform pg_advisory_xact_lock(hashtext('shop.pause'), (p_datum - date '2000-01-01') * 10 + p_pause);
  if shop.frei(p_datum, p_pause) = 0 then
    raise exception 'Diese Pause ist inzwischen voll. Bitte wähle eine andere.' using errcode = 'P0409'; end if;
  -- Auch wieder stornierte zählen, sonst ließe sich die Datenbank mit Bestellen und Stornieren füllen
  if not shop.versuch('bestellen', '', 60) then raise exception 'Gerade kommen sehr viele Anfragen von diesem Anschluss. Bitte versuch es in 10 Minuten noch einmal.'; end if;
  insert into shop.bestellungen (id, sitzung_id, name, klasse, datum, pause, schluss, positionen, summe_cent, geschenk)
  values (p_id, r.id, r.name, r.klasse, p_datum, p_pause, fenster.schluss, pos, s, p_geschenk)
  returning * into b;
  return shop.als_json(b);
end $$;

create function public.shop_meine(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r shop.sitzungen;
begin
  r := shop.gast(p_token);
  return jsonb_build_object('gesperrt_bis', shop.gesperrt_bis(r.name, r.klasse),
    'bestellungen', (select coalesce(jsonb_agg(shop.als_json(b) order by b.erstellt desc), '[]')
      from (select * from shop.bestellungen where sitzung_id = r.id order by erstellt desc limit 10) b));
end $$;

-- Freigegebene Wünsche und die eigenen, die noch auf das Team warten
create function public.shop_wuensche(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r shop.sitzungen := shop.gast(p_token); ich bytea := shop.wer(r);
begin
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.frei desc, x.stimmen desc, x.text), '[]') from (
    select w.id, w.text, w.frei, (select count(*) from shop.stimmen s where s.wunsch = w.id) as stimmen,
           exists (select 1 from shop.stimmen s where s.wunsch = w.id and s.wer = ich) as meine
      from shop.wuensche w where w.frei or w.sitzung_id = r.id) x);
end $$;

create function public.shop_wunsch(p_token text, p_text text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare r shop.sitzungen := shop.gast(p_token); ich bytea := shop.wer(r); t text := regexp_replace(trim(coalesce(p_text,'')), '\s+', ' ', 'g'); i uuid;
begin
  if length(t) not between 2 and 60 then raise exception 'Bitte schreib in höchstens 60 Zeichen, was du dir wünschst.'; end if;
  if (select count(*) from shop.wuensche where von = ich and not frei) >= 3 then
    raise exception 'Du hast schon 3 Wünsche eingereicht. Warte, bis das Team sie angesehen hat.'; end if;
  -- Namen sind frei erfindbar, deshalb zusätzlich eine Grenze je Anschluss und insgesamt
  if not shop.versuch('wunsch', '', 30) then raise exception 'Gerade kommen sehr viele Anfragen von diesem Anschluss. Bitte versuch es in 10 Minuten noch einmal.'; end if;
  if (select count(*) from shop.wuensche where not frei) >= 100 then
    raise exception 'Es warten schon sehr viele Wünsche auf das Team. Versuch es bitte später noch einmal.'; end if;
  insert into shop.wuensche (text, von, sitzung_id) values (t, ich, r.id) on conflict do nothing returning id into i;
  if i is null then raise exception 'Diesen Wunsch gibt es schon.'; end if;
  insert into shop.stimmen (wunsch, wer) values (i, ich);
end $$;

create function public.shop_stimme(p_token text, p_id uuid, p_an boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare ich bytea := shop.wer(shop.gast(p_token));
begin
  if not shop.versuch('stimme', p_id::text, 60) then raise exception 'Gerade kommen sehr viele Anfragen von diesem Anschluss. Bitte versuch es in 10 Minuten noch einmal.'; end if;
  if p_an then insert into shop.stimmen (wunsch, wer) select id, ich from shop.wuensche where id = p_id and frei on conflict do nothing;
  else delete from shop.stimmen where wunsch = p_id and wer = ich; end if;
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
  -- storniert: falsche oder erfundene Bestellung, der Platz in der Pause wird wieder frei
  if p_status is null or p_status not in ('neu','gepackt','abgeholt','nicht_abgeholt','storniert') then raise exception 'Unbekannter Status.'; end if;
  update shop.bestellungen set status = p_status where id = p_id and status <> 'storniert' and (p_status <> 'storniert' or status in ('neu','gepackt'));
  if not found then raise exception '%', case when p_status = 'storniert' then 'Diese Bestellung lässt sich nicht mehr stornieren.' else 'Diese Bestellung wurde storniert.' end; end if;
end $$;

-- Shop pausieren und wieder öffnen
create function public.shop_pause(p_token text, p_an boolean, p_text text, p_bis date) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  -- Vorher prüfen: Die Fehlermeldung einer verletzten Tabellenregel würde die ganze Zeile verraten, auch „geheim“
  if p_an is null or length(trim(p_text)) > 200 then raise exception 'Der Hinweis darf höchstens 200 Zeichen haben.'; end if;
  update shop.einstellungen set pause_an = p_an, pause_text = trim(coalesce(p_text, '')), pause_bis = p_bis where id;
end $$;

-- [{id, bestand}], bestand null = keine Angabe
create function public.shop_grenze(p_token text, p_max int) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  if p_max not between 1 and 999 then raise exception 'Bitte eine Zahl von 1 bis 999 eintragen.'; end if;
  update shop.einstellungen set max_pause = p_max where id;
end $$;

create function public.shop_bestand(p_token text, p_werte jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  update shop.produkte p set bestand = x.bestand from jsonb_to_recordset(p_werte) x(id text, bestand int) where p.id = x.id;
end $$;

-- p_angaben null = zurück auf „noch nicht geprüft“
create function public.shop_angaben(p_token text, p_id text, p_angaben jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare erlaubt jsonb := '["Gluten","Krebstiere","Eier","Fisch","Erdnüsse","Soja","Milch","Schalenfrüchte","Sellerie","Senf","Sesam","Sulfite","Lupinen","Weichtiere"]';
begin
  perform shop.person(p_token, array['team','admin']);
  if p_angaben is not null and jsonb_typeof(p_angaben) <> 'null' then
    if jsonb_typeof(p_angaben->'allergene') is distinct from 'array' or jsonb_typeof(p_angaben->'spuren') is distinct from 'array'
       or jsonb_typeof(p_angaben->'vegan') is distinct from 'boolean' or jsonb_typeof(p_angaben->'halal') is distinct from 'boolean'
       or not erlaubt @> (p_angaben->'allergene') or not erlaubt @> (p_angaben->'spuren') then
      raise exception 'Ungültige Angaben.'; end if;
    p_angaben := jsonb_build_object('allergene', p_angaben->'allergene', 'spuren', p_angaben->'spuren',
      'vegan', p_angaben->'vegan', 'halal', p_angaben->'halal', 'am', shop.jetzt()::date);
  else p_angaben := null; end if;
  update shop.produkte set angaben = p_angaben where id = p_id;
end $$;

create function public.shop_nicht_abgeholt(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.bis desc nulls last, x.anzahl desc, x.name), '[]') from shop.nicht_abgeholt() x);
end $$;

create function public.shop_erlassen(p_token text, p_name text, p_klasse text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  update shop.bestellungen set erlassen = true
   where status = 'nicht_abgeholt' and lower(name) = lower(p_name) and lower(klasse) = lower(p_klasse);
end $$;

create function public.shop_team_wuensche(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.frei, x.stimmen desc, x.text), '[]') from (
    select w.id, w.text, w.frei, (select count(*) from shop.stimmen s where s.wunsch = w.id) as stimmen from shop.wuensche w) x);
end $$;

-- Gibt einen Wunsch frei (auch mit geändertem Text). p_id null = eigener Vorschlag vom Team
create function public.shop_wunsch_frei(p_token text, p_id uuid, p_text text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t text := regexp_replace(trim(coalesce(p_text,'')), '\s+', ' ', 'g');
begin
  perform shop.person(p_token, array['team','admin']);
  if length(t) not between 2 and 60 then raise exception 'Der Text muss 2 bis 60 Zeichen lang sein.'; end if;
  if exists (select 1 from shop.wuensche where lower(text) = lower(t) and id is distinct from p_id) then
    raise exception 'Diesen Wunsch gibt es schon.'; end if;
  if p_id is null then insert into shop.wuensche (text, frei) values (t, true);
  else update shop.wuensche set text = t, frei = true where id = p_id; end if;
end $$;

create function public.shop_wunsch_loeschen(p_token text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  delete from shop.wuensche where id = p_id;
end $$;

create function public.shop_verfuegbar(p_token text, p_id text, p_verfuegbar boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  update shop.produkte set verfuegbar = p_verfuegbar where id = p_id;
end $$;

-- ---------- Verwaltung: Sortiment (Team), Personen, Kalender und Auswertung (Admin) ----------

create function public.shop_produkt_speichern(p_token text, p_produkt jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  if p_produkt->>'id' = 'constructor' then raise exception 'Diese Kennung geht nicht.'; end if;   -- hat in JavaScript eine eigene Bedeutung
  -- Sonst könnte eine Tüte sich selbst enthalten, daran bliebe der Shop hängen
  if exists (select 1 from shop.produkte p where p.id = p_produkt->>'id' and (p.inhalt is null) <> (nullif(p_produkt->'inhalt', 'null') is null)) then
    raise exception 'Aus einem Artikel lässt sich keine Snack-Tüte machen und umgekehrt. Leg ihn neu an.'; end if;
  if (p_produkt->>'aktion_cent')::int >= (p_produkt->>'cent')::int then raise exception 'Der Aktionspreis muss unter dem normalen Preis liegen.'; end if;
  if exists (select 1 from jsonb_array_elements_text(nullif(p_produkt->'inhalt', 'null')) x
      where not exists (select 1 from shop.produkte p where p.id = x and p.inhalt is null)) then
    raise exception 'In eine Tüte passen nur einzelne Artikel aus dem Sortiment.'; end if;
  insert into shop.produkte (id, name, cent, kategorie, bild, aktion, aktion_cent, ab, inhalt)
  values (p_produkt->>'id', trim(regexp_replace(p_produkt->>'name', '\s+', ' ', 'g')), (p_produkt->>'cent')::int, trim(regexp_replace(p_produkt->>'kategorie', '\s+', ' ', 'g')),
          coalesce(p_produkt->>'bild',''), coalesce((p_produkt->>'aktion')::boolean, false), (p_produkt->>'aktion_cent')::int, (p_produkt->>'ab')::date,
          (select array_agg(distinct x) from jsonb_array_elements_text(nullif(p_produkt->'inhalt', 'null')) x))
  on conflict (id) do update set name = excluded.name, cent = excluded.cent, kategorie = excluded.kategorie,
    bild = excluded.bild, aktion = excluded.aktion, aktion_cent = excluded.aktion_cent, ab = excluded.ab, inhalt = excluded.inhalt;
end $$;

-- Bestand und „ausverkauft“ stehen nicht im Verlauf, das ändert sich ständig.
create function shop.protokoll() returns trigger language plpgsql security definer set search_path = '' as $$
declare w text := nullif(current_setting('shop.wer', true), ''); a jsonb; n jsonb; v jsonb; x jsonb; egal text[] := array['bestand','verfuegbar','sort'];
begin
  if w is null then return null; end if;   -- direkt in der Datenbank geändert
  delete from shop.verlauf where wann < now() - interval '90 days';
  if tg_op = 'INSERT' then insert into shop.verlauf (wer, art, produkt, name) values (w, 'neu', new.id, new.name);
  elsif tg_op = 'DELETE' then insert into shop.verlauf (wer, art, produkt, name, vorher) values (w, 'geloescht', old.id, old.name, to_jsonb(old));
  else
    a := to_jsonb(old) - egal; n := to_jsonb(new) - egal;
    select jsonb_object_agg(key, a->key), jsonb_object_agg(key, value) into v, x from jsonb_each(n) where a->key is distinct from value;
    if v is not null then insert into shop.verlauf (wer, art, produkt, name, vorher, nachher) values (w, 'geaendert', new.id, new.name, v, x); end if;
  end if;
  return null;
end $$;
create trigger protokoll after insert or update or delete on shop.produkte for each row execute function shop.protokoll();

create function public.shop_verlauf(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]') from (
    select v.id, to_char(v.wann at time zone 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI') as wann, v.wer, v.art, v.produkt, v.name,
           v.vorher - 'bild' || case when v.vorher ? 'bild' then '{"bild": true}' else '{}' end::jsonb as vorher,   -- Fotos nicht mitschicken
           v.nachher - 'bild' as nachher
      from shop.verlauf v order by v.id desc limit 50) x);
end $$;

-- Nimmt eine Änderung oder ein Löschen zurück. Steht danach selbst im Verlauf.
create function public.shop_zurueck(p_token text, p_id bigint) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v shop.verlauf; p shop.produkte; r shop.produkte;
begin
  perform shop.person(p_token, array['team','admin']);
  select * into v from shop.verlauf where id = p_id;
  if v.id is null or v.art = 'neu' then raise exception 'Das lässt sich nicht zurücknehmen.'; end if;
  select * into p from shop.produkte where id = v.produkt for update;
  if v.art = 'geloescht' then
    if p.id is not null then raise exception 'Diesen Artikel gibt es schon wieder.'; end if;
    r := jsonb_populate_record(null::shop.produkte, v.vorher);
  else
    if p.id is null then raise exception 'Diesen Artikel gibt es nicht mehr.'; end if;
    if not to_jsonb(p) @> v.nachher then raise exception 'Das wurde seitdem noch einmal geändert. Nimm zuerst die neuere Änderung zurück.'; end if;
    r := jsonb_populate_record(p, v.vorher);
  end if;
  if r.aktion_cent >= r.cent then raise exception 'Der Aktionspreis läge dann über dem normalen Preis. Ändere zuerst die Aktion.'; end if;
  if exists (select 1 from unnest(r.inhalt) x where not exists (select 1 from shop.produkte t where t.id = x and t.inhalt is null)) then
    raise exception 'Ein Artikel aus dieser Tüte fehlt im Sortiment.'; end if;
  if v.art = 'geloescht' then insert into shop.produkte select r.*;
  else update shop.produkte set name = r.name, cent = r.cent, kategorie = r.kategorie, bild = r.bild, aktion = r.aktion,
         aktion_cent = r.aktion_cent, ab = r.ab, inhalt = r.inhalt, angaben = r.angaben where id = r.id; end if;
end $$;

create function public.shop_produkt_loeschen(p_token text, p_id text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t text;
begin
  perform shop.person(p_token, array['team','admin']);
  select name into t from shop.produkte where p_id = any(inhalt) limit 1;
  if t is not null then raise exception 'Der Artikel steckt in der Snack-Tüte „%“. Ändere oder lösche zuerst die Tüte.', t; end if;
  delete from shop.produkte where id = p_id;
end $$;

-- p_produkt null = kein Snack der Woche
create function public.shop_tipp(p_token text, p_produkt text, p_cent int, p_text text, p_bis date) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  if p_cent >= (select cent from shop.produkte where id = p_produkt) then
    raise exception 'Der Angebotspreis muss unter dem normalen Preis liegen.'; end if;
  delete from shop.tipp where id;   -- Supabase verlangt immer ein where
  if p_produkt is not null then
    insert into shop.tipp (produkt, cent, text, bis) values (p_produkt, p_cent, trim(coalesce(p_text,'')), p_bis); end if;
end $$;

-- Verkäufe ohne Namen. Gerechnet wird in js/auswertung.js.
create function public.shop_auswertung(p_token text, p_von date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['vorstand','admin']);
  return (select coalesce(jsonb_agg(jsonb_build_object('datum', datum, 'pause', pause, 'status', status,
      'positionen', positionen, 'summe_cent', summe_cent) order by datum, pause), '[]')
    from shop.bestellungen where status in ('abgeholt','nicht_abgeholt') and datum >= p_von);
end $$;

create function public.shop_personen(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r shop.personen;
begin
  r := shop.person(p_token, array['vorstand','admin']);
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
  if p_rolle is null or p_rolle not in ('team','vorstand','admin') then raise exception 'Diese Rolle gibt es nicht.'; end if;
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

-- ---------- Sicherung ----------

-- Lädt ein Admin im Teambereich herunter. Ohne Namen, Klassen, offene Bestellungen, Codes und Schlüssel.
create function public.shop_sicherung(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['admin']);
  update shop.einstellungen set gesichert_am = shop.jetzt()::date where id;
  return jsonb_build_object('art', 'rc-snackbar-sicherung', 'fassung', 1, 'stand', to_char(shop.jetzt(), 'YYYY-MM-DD"T"HH24:MI'),
    'einstellungen', (select to_jsonb(e) - 'geheim' from shop.einstellungen e),
    'schliessungen', (select coalesce(jsonb_agg(to_jsonb(x) order by von), '[]') from shop.schliessungen x),
    'produkte', (select coalesce(jsonb_agg(to_jsonb(x) order by sort, id), '[]') from shop.produkte x),
    'tipp', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from shop.tipp x),
    'wuensche', (select coalesce(jsonb_agg(to_jsonb(x) - array['von','sitzung_id'] order by erstellt, id), '[]') from shop.wuensche x),
    'bestellungen', (select coalesce(jsonb_agg(to_jsonb(x) - array['sitzung_id','geschenk'] || '{"name": "", "klasse": ""}' order by datum, id), '[]')
      from shop.bestellungen x where status in ('abgeholt','nicht_abgeholt')));
end $$;

-- Nur im SQL-Editor: select shop.einspielen('…Inhalt der Datei…');
-- Ersetzt Sortiment, Öffnung und Einstellungen. Bestellungen und Wünsche kommen nur dazu, gelöscht wird keine.
create function shop.einspielen(p jsonb) returns text
language plpgsql volatile set search_path = '' as $$
declare e shop.einstellungen;
begin
  if p->>'art' is distinct from 'rc-snackbar-sicherung' or p->>'fassung' is distinct from '1' then raise exception 'Das ist keine Sicherung des Shops.'; end if;
  select * into e from shop.einstellungen;
  e := jsonb_populate_record(e, (p->'einstellungen') - 'geheim');
  delete from shop.einstellungen where id; insert into shop.einstellungen select e.*;
  delete from shop.schliessungen where true; insert into shop.schliessungen select * from jsonb_populate_recordset(null::shop.schliessungen, p->'schliessungen');
  delete from shop.produkte where true; insert into shop.produkte select * from jsonb_populate_recordset(null::shop.produkte, p->'produkte');
  insert into shop.tipp select * from jsonb_populate_recordset(null::shop.tipp, p->'tipp');
  insert into shop.wuensche select * from jsonb_populate_recordset(null::shop.wuensche, p->'wuensche') on conflict do nothing;
  insert into shop.bestellungen select * from jsonb_populate_recordset(null::shop.bestellungen, p->'bestellungen') on conflict do nothing;
  return format('Eingespielt, Stand %s: %s Artikel, %s abgeschlossene Bestellungen.', p->>'stand', jsonb_array_length(p->'produkte'), jsonb_array_length(p->'bestellungen'));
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

-- ---------- Jede Nacht aufräumen (nur bei Supabase, lokal fehlt pg_cron) ----------
do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('shop-aufraeumen', '15 2 * * *', 'select shop.aufraeumen()');
  end if;
end $$;

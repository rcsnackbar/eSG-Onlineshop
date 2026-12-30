-- Einmal in der laufenden Datenbank ausführen (30.12.2026): Grenze für Anmeldeversuche und Sicherung.
-- Danach gleicher Stand wie schema.sql. Alles oder nichts: Bei einem Fehler bleibt die Datenbank, wie sie war.
begin;

-- Zählt Anmeldeversuche je Internetanschluss in Abschnitten von 10 Minuten. Statt der IP-Adresse steht hier nur ein Prüfwert.
create table shop.versuche (
  schluessel bytea not null, abschnitt timestamptz not null, anzahl int not null,
  primary key (schluessel, abschnitt)
);
alter table shop.versuche enable row level security;
alter table shop.einstellungen add column gesichert_am date;

create or replace function shop.aufraeumen() returns void language sql volatile set search_path = '' as $$
  delete from shop.bestellungen where datum < shop.jetzt()::date - (select loeschen_nach_tagen from shop.einstellungen);
  delete from shop.sitzungen where gueltig_bis < now();
  delete from shop.stimmen where erstellt < now() - interval '180 days';
  update shop.wuensche set von = null where von is not null and erstellt < now() - interval '180 days';
  delete from shop.verlauf where wann < now() - interval '90 days';
  delete from shop.versuche where abschnitt < now() - interval '1 hour';
$$;

create or replace function shop.versuch(p_art text, p_name text, p_max int, p_zahl int default 1) returns boolean
language plpgsql volatile set search_path = '' as $$
declare ip inet := nullif(nullif(current_setting('request.headers', true), '')::jsonb->>'cf-connecting-ip', '')::inet; n int;
begin
  if ip is null then return true; end if;   -- Aufruf direkt in der Datenbank
  if family(ip) = 6 then ip := network(set_masklen(ip, 64)); end if;
  insert into shop.versuche as v values (
    extensions.hmac(convert_to(concat_ws('|', p_art, lower(p_name), ip), 'UTF8'), (select geheim from shop.einstellungen), 'sha256'),
    date_bin('10 minutes', now(), 'epoch'), p_zahl)
  on conflict (schluessel, abschnitt) do update set anzahl = v.anzahl + p_zahl returning anzahl into n;
  return n <= p_max;
end $$;

create or replace function shop.startdaten(p_intern boolean) returns jsonb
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

create or replace function public.shop_anmelden(p_name text, p_klasse text) returns jsonb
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

drop function public.shop_team_anmelden(text, text, boolean);
create or replace function public.shop_team_anmelden(p_name text, p_code text, p_merken boolean default false, p_geraet text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r shop.personen; c text := shop.code_rein(p_code); n text := left(coalesce(lower(regexp_replace(trim(p_name), '\s+', ' ', 'g')), ''), 60); g text; frei boolean;
begin
  select * into r from shop.personen where lower(name) = n;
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

create or replace function public.shop_sicherung(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['admin']);
  update shop.einstellungen set gesichert_am = shop.jetzt()::date where id;
  return jsonb_build_object('art', 'rc-snackbar-sicherung', 'fassung', 1, 'stand', to_char(shop.jetzt(), 'YYYY-MM-DD"T"HH24:MI'),
    'einstellungen', (select to_jsonb(e) - 'geheim' from shop.einstellungen e),
    'schliessungen', (select coalesce(jsonb_agg(to_jsonb(x) order by von), '[]') from shop.schliessungen x),
    'produkte', (select coalesce(jsonb_agg(to_jsonb(x) order by sort, id), '[]') from shop.produkte x),
    'tipp', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from shop.tipp x),
    'wuensche', (select coalesce(jsonb_agg(to_jsonb(x) - 'von' order by erstellt, id), '[]') from shop.wuensche x),
    'bestellungen', (select coalesce(jsonb_agg(to_jsonb(x) - array['sitzung_id','geschenk'] || '{"name": "", "klasse": ""}' order by datum, id), '[]')
      from shop.bestellungen x where status in ('abgeholt','nicht_abgeholt')));
end $$;

create or replace function shop.einspielen(p jsonb) returns text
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

commit;

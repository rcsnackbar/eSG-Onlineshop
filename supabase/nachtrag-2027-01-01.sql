-- Einmal in der laufenden Datenbank ausführen (01.01.2027): Lücken aus der Sicherheitsprüfung.
-- Danach gleicher Stand wie schema.sql. Alles oder nichts: Bei einem Fehler bleibt die Datenbank, wie sie war.
begin;

-- Wünsche vor der Freigabe sieht nur die Anmeldung, die sie eingereicht hat
alter table shop.wuensche add column sitzung_id uuid;

create or replace function public.shop_bestellen(p_token text, p_id uuid, p_positionen jsonb, p_datum date, p_pause int, p_summe int, p_geschenk jsonb default null)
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

create or replace function public.shop_wuensche(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r shop.sitzungen := shop.gast(p_token); ich bytea := shop.wer(r);
begin
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.frei desc, x.stimmen desc, x.text), '[]') from (
    select w.id, w.text, w.frei, (select count(*) from shop.stimmen s where s.wunsch = w.id) as stimmen,
           exists (select 1 from shop.stimmen s where s.wunsch = w.id and s.wer = ich) as meine
      from shop.wuensche w where w.frei or w.sitzung_id = r.id) x);
end $$;

create or replace function public.shop_wunsch(p_token text, p_text text) returns void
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

create or replace function public.shop_status(p_token text, p_id uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  -- storniert: falsche oder erfundene Bestellung, der Platz in der Pause wird wieder frei
  if p_status is null or p_status not in ('neu','gepackt','abgeholt','nicht_abgeholt','storniert') then raise exception 'Unbekannter Status.'; end if;
  update shop.bestellungen set status = p_status where id = p_id and status <> 'storniert' and (p_status <> 'storniert' or status in ('neu','gepackt'));
  if not found then raise exception '%', case when p_status = 'storniert' then 'Diese Bestellung lässt sich nicht mehr stornieren.' else 'Diese Bestellung wurde storniert.' end; end if;
end $$;

create or replace function public.shop_pause(p_token text, p_an boolean, p_text text, p_bis date) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.person(p_token, array['team','admin']);
  -- Vorher prüfen: Die Fehlermeldung einer verletzten Tabellenregel würde die ganze Zeile verraten, auch „geheim“
  if p_an is null or length(trim(p_text)) > 200 then raise exception 'Der Hinweis darf höchstens 200 Zeichen haben.'; end if;
  update shop.einstellungen set pause_an = p_an, pause_text = trim(coalesce(p_text, '')), pause_bis = p_bis where id;
end $$;

create or replace function public.shop_produkt_speichern(p_token text, p_produkt jsonb) returns void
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

create or replace function public.shop_rolle(p_token text, p_id uuid, p_rolle text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform shop.andere_person(p_token, p_id);
  if p_rolle is null or p_rolle not in ('team','vorstand','admin') then raise exception 'Diese Rolle gibt es nicht.'; end if;
  update shop.personen set rolle = p_rolle where id = p_id;
  delete from shop.sitzungen where person_id = p_id;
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
    'wuensche', (select coalesce(jsonb_agg(to_jsonb(x) - array['von','sitzung_id'] order by erstellt, id), '[]') from shop.wuensche x),
    'bestellungen', (select coalesce(jsonb_agg(to_jsonb(x) - array['sitzung_id','geschenk'] || '{"name": "", "klasse": ""}' order by datum, id), '[]')
      from shop.bestellungen x where status in ('abgeholt','nicht_abgeholt')));
end $$;

create or replace function shop.versuch(p_art text, p_name text, p_max int, p_zahl int default 1) returns boolean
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

create or replace function public.shop_team_anmelden(p_name text, p_code text, p_merken boolean default false, p_geraet text default null) returns jsonb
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

create or replace function public.shop_stimme(p_token text, p_id uuid, p_an boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare ich bytea := shop.wer(shop.gast(p_token));
begin
  if not shop.versuch('stimme', p_id::text, 60) then raise exception 'Gerade kommen sehr viele Anfragen von diesem Anschluss. Bitte versuch es in 10 Minuten noch einmal.'; end if;
  if p_an then insert into shop.stimmen (wunsch, wer) select id, ich from shop.wuensche where id = p_id and frei on conflict do nothing;
  else delete from shop.stimmen where wunsch = p_id and wer = ich; end if;
end $$;

commit;

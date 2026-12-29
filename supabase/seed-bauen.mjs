// Erzeugt supabase/seed.sql aus js/kalender.js und js/sortiment.js:  node supabase/seed-bauen.mjs
import { writeFileSync } from "node:fs";
import { festeSchliessungen } from "../js/kalender.js";
import { SORTIMENT } from "../js/sortiment.js";
const q = s => `'${String(s).replace(/'/g, "''")}'`;
writeFileSync(new URL("./seed.sql", import.meta.url), `-- Automatisch erzeugt mit: node supabase/seed-bauen.mjs
insert into shop.schliessungen (von, bis, name, art) values
${festeSchliessungen().map(s => `  (${q(s.von)}, ${q(s.bis)}, ${q(s.name)}, ${q(s.art)})`).join(",\n")};

insert into shop.produkte (id, name, cent, kategorie, bild, aktion, ab, inhalt, angaben, sort) values
${SORTIMENT.map((p, i) => `  (${q(p.id)}, ${q(p.name)}, ${p.cent}, ${q(p.kategorie)}, ${q(p.bild)}, ${p.aktion}, ${p.ab ? q(p.ab) : "null"}, ${p.inhalt ? q(`{${p.inhalt}}`) : "null"}, ${p.angaben ? q(JSON.stringify(p.angaben)) : "null"}, ${(i + 1) * 10})`).join(",\n")};
`);

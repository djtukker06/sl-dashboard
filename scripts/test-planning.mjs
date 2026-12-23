// Tests voor de planning (strokenplanning, migratie 0053), zonder database en zonder netwerk:
//   - lib/planning/kern.ts: dagen en ISO-weken (ook rond de jaarwisseling en zomertijd),
//     feestdagen, banen, dubbel geboekt, dichte weken, latere stroken, trajecten, koppelen op
//     naam, wijzigingen (alleen verschillen, ongedaan maken), invoercontrole en de Excel-tabel;
//   - bronbewaking: pagina en API gaan via de teamcheck, 0053 = UITVOEREN_0053.sql, alleen
//     toevoegend, geen klantgegevens in de openbare repo, back-up, rail en de blokken in het CRM.
// RLS, planning_wijzigen en planning_importeren staan in scripts/test-rls.mjs (scenario E, PGlite).
//
// Gebruik:  node scripts/test-planning.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lees = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

let K;
try {
  K = await import(pathToFileURL(path.join(ROOT, "lib", "planning", "kern.ts")).href);
} catch (e) {
  if (process.execArgv.includes("--experimental-strip-types")) throw e;
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}

let goed = 0;
let fout = 0;
function test(naam, fn) {
  try {
    fn();
    goed++;
  } catch (e) {
    fout++;
    console.log(`  FOUT  ${naam}\n        ${e.message.split("\n").slice(0, 6).join("\n        ")}`);
  }
}
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S = (n, van, tot, extra = {}) => ({ id: id(n), rijId: id(900), soort: "strook", titel: "", van, tot, voorlopig: false, klaar: false, personen: [], notitie: "", ...extra });
const A = id(801);
const B = id(802);

// ---------- dagen en weken ----------
test("dagnummer heen en terug, ook over zomertijd en schrikkeljaar", () => {
  for (const d of ["2026-12-31", "2027-03-28", "2027-10-31", "2028-02-29", "2000-01-01"]) assert.equal(K.nrDag(K.dagNr(d)), d);
  assert.equal(K.dagNr("2027-03-29") - K.dagNr("2027-03-27"), 2);
});
test("ISO-weken: 2027 begint op 4 januari met week 1, 1 januari is nog week 53", () => {
  const w = (d) => K.weekNr(K.dagNr(d));
  assert.deepEqual(["2026-12-28", "2027-01-01", "2027-01-03", "2027-01-04", "2027-12-31", "2028-01-03"].map(w), [53, 53, 53, 1, 52, 1]);
  assert.equal(K.nrDag(K.maandagNr(K.dagNr("2027-01-03"))), "2026-12-28");
  assert.equal(K.weekdag(K.dagNr("2027-01-04")), 0);
});
test("isDag weigert onzin", () => {
  assert.ok(K.isDag("2028-02-29"));
  for (const d of ["2027-02-29", "2027-13-01", "1999-12-31", "2101-01-01", "4-1-2027", "", null, 5]) assert.equal(K.isDag(d), false, String(d));
});
test("weken en periodes in woorden", () => {
  assert.equal(K.weekTekst("2027-01-04", "2027-01-17"), "wk 1–2");
  assert.equal(K.weekTekst("2027-01-04", "2027-01-10"), "wk 1");
  assert.equal(K.weekTekst("2026-12-28", "2027-01-10"), "wk 53–1");
  assert.equal(K.periodeTekst("2027-01-04", "2027-01-17"), "4–17 jan");
  assert.equal(K.periodeTekst("2027-01-25", "2027-02-07"), "25 jan – 7 feb");
  assert.equal(K.periodeTekst("2026-12-28", "2027-01-03"), "28 dec 2026 – 3 jan 2027");
  assert.equal(K.lengteTekst("2027-01-04", "2027-01-17"), "2 weken");
  assert.equal(K.lengteTekst("2027-01-04", "2027-01-08"), "1 week");
  assert.equal(K.lengteTekst("2027-01-05", "2027-01-07"), "3 dagen");
  assert.equal(K.lengteTekst("2027-01-05", "2027-01-05"), "1 dag");
});
test("feestdagen 2027, en Koningsdag op zaterdag als de 27e een zondag is (2025)", () => {
  const f = Object.fromEntries([...K.feestdagen(2027)].map(([nr, n]) => [K.nrDag(nr), n]));
  assert.equal(f["2027-03-26"], "Goede Vrijdag");
  assert.equal(f["2027-03-28"], "Eerste paasdag");
  assert.equal(f["2027-05-06"], "Hemelvaartsdag");
  assert.equal(f["2027-05-17"], "Tweede pinksterdag");
  assert.equal(f["2027-04-27"], "Koningsdag");
  assert.ok([...K.feestdagen(2025)].some(([nr, n]) => K.nrDag(nr) === "2025-04-26" && n === "Koningsdag"));
});

// ---------- stroken ----------
test("banen: overlap onder elkaar, aansluitend op dezelfde baan, ruimte voor een label", () => {
  const l = [S(1, "2027-01-04", "2027-01-17"), S(2, "2027-01-11", "2027-01-24"), S(3, "2027-01-18", "2027-01-31")];
  const { baan, aantal } = K.banen(l);
  assert.deepEqual([aantal, ...l.map((s) => baan.get(s.id))], [2, 0, 1, 0]);
  assert.equal(K.banen([]).aantal, 1);
  assert.equal(K.banen([l[0], l[2]], (s) => K.dagNr(s.tot) + 10).aantal, 2);
});
test("dubbel geboekt: zelfde persoon tegelijk; klaar, mijlpaal en dichte weken tellen niet", () => {
  const a = S(1, "2027-01-04", "2027-01-17", { personen: [A, B] });
  const b = S(2, "2027-01-11", "2027-01-31", { personen: [B] });
  const [x] = K.botsingenVan(a, [a, b], []);
  assert.deepEqual([x.strook.id, x.van, x.tot, x.personen], [b.id, "2027-01-11", "2027-01-17", [B]]);
  assert.equal(K.botsingenVan(a, [a, { ...b, personen: [] }], []).length, 0);
  assert.equal(K.botsingenVan(a, [a, { ...b, klaar: true }], []).length, 0);
  assert.equal(K.botsingenVan(a, [a, { ...b, soort: "mijlpaal", van: "2027-01-12", tot: "2027-01-12" }], []).length, 0);
  assert.equal(K.botsingenVan(a, [a, b], [{ id: id(5), van: "2027-01-11", tot: "2027-01-15", reden: "" }]).length, 0);
});
test("werkweken zonder de weken dat we dicht zijn", () => {
  const d = [{ id: id(5), van: "2027-07-26", tot: "2027-08-08", reden: "Bouwvak" }];
  assert.deepEqual(K.wekenVan({ van: "2027-07-19", tot: "2027-08-15" }, d), { totaal: 4, werk: 2 });
  assert.equal(K.weekDicht(K.dagNr("2027-07-26"), d).reden, "Bouwvak");
  assert.equal(K.weekDicht(K.dagNr("2027-08-09"), d), null);
});
test("latere stroken: alleen dezelfde rij, en pas na het einde", () => {
  const a = S(1, "2027-01-04", "2027-01-17");
  const l = [a, S(2, "2027-01-11", "2027-01-24"), S(3, "2027-01-18", "2027-01-31"), S(4, "2027-02-01", "2027-02-07", { rijId: id(901) })];
  assert.deepEqual(K.latere(a, l).map((s) => s.id), [id(3)]);
  assert.deepEqual([K.schuif(a, 14).van, K.schuif(a, 14).tot], ["2027-01-18", "2027-01-31"]);
});
test("traject: fases sluiten aan, slaan dichte weken over, mijlpaal op de laatste vrijdag", () => {
  const web = K.TRAJECTEN.find((t) => t.id === "website");
  const f = K.plaatsTraject(web, "2027-01-06", []);
  assert.deepEqual([f[0].van, f[0].tot, f[1].van], ["2027-01-04", "2027-01-10", "2027-01-11"]);
  const live = f.at(-1);
  assert.equal(live.soort, "mijlpaal");
  assert.equal(live.van, live.tot);
  assert.equal(K.weekdag(K.dagNr(live.van)), 4);
  const dicht = [{ id: id(5), van: "2027-01-04", tot: "2027-01-10", reden: "" }];
  assert.equal(K.plaatsTraject(web, "2027-01-06", dicht)[0].van, "2027-01-11");
  const midden = K.plaatsTraject({ id: "x", naam: "x", fases: [{ titel: "a", weken: 2 }] }, "2027-01-04", [{ id: id(5), van: "2027-01-11", tot: "2027-01-17", reden: "" }]);
  assert.equal(midden[0].tot, "2027-01-24", "twee werkweken, met de dichte week ertussen");
});
test("koppelen op naam", () => {
  const p = (naam, klantNaam = null, klantId = null) => ({ naam, klantNaam, klantId });
  const r = (naam, klantId = null) => ({ naam, klantId });
  assert.equal(K.past(r("Bloem & Blad"), p("Bloem en Blad")), 4);
  assert.equal(K.past(r("Bakkerij Jansen"), p("Website", "Bakkerij Jansen")), 3);
  assert.equal(K.past(r("Iets anders", A), p("Website", "Bakkerij", A)), 3);
  assert.equal(K.past(r("Jansen Tuinen"), p("Website Jansen Tuinen 2027")), 1);
  assert.equal(K.past(r("Jansen Tuinen"), p("Jan")), 0, "korte stukjes tellen niet");
  assert.equal(K.past(r("Jansen Tuinen"), p("Huisstijl", "Pietersen")), 0);
});

test("naam op het bord: eigen naam blijft, anders de klant, anders het project", () => {
  const p = { naam: "Website", klantNaam: "Jansen Advies" };
  assert.deepEqual(K.rijTitel({ naam: "Piet Jansen", eigenNaam: true }, p), { naam: "Piet Jansen", sub: "Website" });
  assert.deepEqual(K.rijTitel({ naam: "Website", eigenNaam: false }, p), { naam: "Jansen Advies", sub: "Website" });
  assert.deepEqual(K.rijTitel(null, { naam: "Website", klantNaam: null }), { naam: "Website", sub: "" });
  assert.deepEqual(K.rijTitel({ naam: "Bloem & Blad", eigenNaam: true }, { naam: "Bloem en Blad", klantNaam: "Blad BV" }), { naam: "Bloem & Blad", sub: "Blad BV" });
  assert.deepEqual(K.rijTitel({ naam: "Los", eigenNaam: false }, null), { naam: "Los", sub: "" });
});

// ---------- wijzigingen ----------
test("wijziging: alleen verschillen, in kolomnamen van de database", () => {
  const oud = S(1, "2027-01-04", "2027-01-17");
  const w = K.naarWijziging([
    { tabel: "stroken", id: oud.id, oud, nieuw: { ...oud, rijId: id(901), tot: "2027-01-24" } },
    { tabel: "stroken", id: id(2), oud, nieuw: oud },
    { tabel: "dicht", id: id(3), oud: { id: id(3), van: "2027-01-04", tot: "2027-01-04", reden: "" }, nieuw: null }
  ]);
  assert.deepEqual(w.stroken.wijzig, [{ id: oud.id, rij_id: id(901), tot: "2027-01-24" }]);
  assert.deepEqual([w.dicht.weg, w.stroken.maak.length], [[id(3)], 0]);
});
test("ongedaan maken is precies het omgekeerde", () => {
  const s = S(1, "2027-01-04", "2027-01-17");
  const maak = [{ tabel: "stroken", id: s.id, oud: null, nieuw: s }];
  assert.deepEqual(K.naarWijziging(K.omgekeerd(maak)).stroken.weg, [s.id]);
  assert.deepEqual(K.omgekeerd(K.omgekeerd(maak)), maak);
});
test("wat het scherm stuurt komt ongewijzigd door de controle", () => {
  const rij = { id: id(900), projectId: A, klantId: null, naam: "Website", eigenNaam: true, kleur: "turkoois", positie: 1.5 };
  const s = S(1, "2027-01-04", "2027-01-17", { titel: "Ontwerp", personen: [A], notitie: "a\nb" });
  const w = K.naarWijziging([
    { tabel: "rijen", id: rij.id, oud: null, nieuw: rij },
    { tabel: "stroken", id: s.id, oud: null, nieuw: s }
  ]);
  const p = K.parseWijziging(JSON.parse(JSON.stringify(w)));
  assert.equal(p.ok, true, p.fout);
  assert.deepEqual(p.waarde, w);
});
test("invoer: onbekende velden vallen weg, fouten geven een nette melding", () => {
  const een = (stroken) => K.parseWijziging({ stroken });
  const basis = { id: id(1), rij_id: id(900), van: "2027-01-04", tot: "2027-01-10" };
  const p = een({ maak: [{ ...basis, created_by: A, titel: "  Bouw \n fase " }] });
  assert.deepEqual(p.waarde.stroken.maak[0], { id: id(1), rij_id: id(900), soort: "strook", titel: "Bouw fase", van: "2027-01-04", tot: "2027-01-10", voorlopig: false, klaar: false, personen: [], notitie: "" });
  for (const [wat, k] of [
    ["einde vóór begin", { maak: [{ ...basis, tot: "2027-01-03" }] }],
    ["geen datum", { maak: [{ ...basis, van: undefined }] }],
    ["ongeldig id", { maak: [{ ...basis, id: "1" }] }],
    ["onbekende soort", { wijzig: [{ id: id(1), soort: "blok" }] }],
    ["personen geen lijst", { wijzig: [{ id: id(1), personen: "x" }] }],
    ["weg zonder uuid", { weg: ["alles"] }],
    ["geen lijst", { weg: "x" }],
    ["te veel", { weg: Array.from({ length: 501 }, (_, i) => id(i)) }],
    ["niets", {}]
  ]) {
    const r = een(k);
    assert.equal(r.ok, false, wat);
    assert.ok(r.fout.length > 5, wat);
  }
  assert.equal(K.parseWijziging(null).ok, false);
  assert.equal(K.parseWijziging({ rijen: { maak: [{ id: id(1), naam: " " }] } }).ok, false);
  assert.equal(K.parseWijziging({ rijen: { wijzig: [{ id: id(1), kleur: "wit" }] } }).ok, false);
});
test("Excel: tabs en regeleinden weg, geen formules", () => {
  const t = K.alsTabel([{ klant: "=SOM(A1)", project: "a\tb", status: "Bezig", strook: S(1, "2027-01-04", "2027-01-17", { notitie: "x\ny" }), wie: "Bo" }], []);
  const [kop, rij] = t.split("\n");
  assert.equal(kop.split("\t").length, rij.split("\t").length);
  assert.ok(rij.startsWith("'=SOM(A1)\ta b\tBezig"));
  assert.ok(rij.endsWith("x y"));
});

// ---------- bron ----------
test("pagina en API gaan via de teamcheck, zonder service-role", () => {
  assert.match(lees("app/(app)/planning/page.tsx"), /vereisTeamlidPagina\('\/planning'\)/);
  const api = lees("app/api/planning/route.ts");
  for (const m of ["GET", "POST"]) assert.match(api, new RegExp(`export const ${m} = teamlidRoute\\(`));
  assert.ok(!/service-role|systeemClient/.test(api + lees("lib/planning/repo.ts")));
});
test("migratie 0053: alleen toevoegend, zelfde kleuren als de code, gelijk aan UITVOEREN_0053.sql", () => {
  const m = lees("supabase/migrations/0053_planning.sql");
  assert.equal(m, lees("supabase/UITVOEREN_0053.sql"));
  const code = m.replace(/--.*$/gm, "");
  assert.ok(!/drop table|drop column|truncate|alter table public\.(projects|clients|tasks)/i.test(code));
  assert.ok(!/(update|delete from|insert into) public\.(projects|clients|tasks)/i.test(code), "raakt projecten, klanten en taken niet aan");
  assert.ok(code.includes(`(${K.PLAN_KLEUREN.map((k) => `'${k}'`).join(", ")})`));
  assert.ok(!/planning_importeren\(\$/.test(code), "de import zelf (met klantnamen) hoort niet in de openbare repo");
  assert.match(lees(".gitignore"), /^\/supabase\/prive\/$/m);
});
test("elke kleur bestaat in de stijl", () => {
  const css = lees("app/(app)/notities.css") + lees("app/(app)/planning.css");
  for (const k of K.PLAN_KLEUREN.filter((x) => x !== "grijs")) assert.ok(css.includes(`[data-kleur="${k}"]`), k);
});
test("ingebouwd in het CRM: rail, laadscherm, back-up, project, klant en dashboard", () => {
  assert.match(lees("lib/modules.ts"), /id: 'planning'/);
  assert.match(lees("components/shell/LadenScherm.tsx"), /case 'planning'/);
  for (const t of ["planning_rijen", "planning_stroken", "planning_dicht"]) assert.ok(lees("lib/backup/formaat-kern.ts").includes(`naam: '${t}'`), t);
  for (const f of ["components/crm/ProjectInhoud.tsx", "components/crm/KlantInhoud.tsx"]) assert.match(lees(f), /<PlanningBlok /, f);
  assert.match(lees("app/(app)/page.tsx"), /<StrokenWidget lid=\{lid\} \/>/);
});

console.log(`\ntest-planning: ${goed} geslaagd, ${fout} mislukt`);
process.exit(fout ? 1 : 0);

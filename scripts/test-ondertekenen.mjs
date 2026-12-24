// Tests voor E-sign, zonder database, netwerk of browser:
//   - kluis-kern   versleutelen (AES-256-GCM, gebonden aan document + onderdeel), geknoei en een
//                  andere sleutel vallen op, token, codehash, ondertekensessie;
//   - tekst        Nederlandse tijd (zomer/winter, rond middernacht), bedragen, e-mail maskeren;
//   - kern         velden van het sjabloon, canonieke hash, handtekening controleren, SVG;
//   - sjablonen    volledige tekst, geen ondertekening door Studio Levant, lege velden;
//   - tekst        uit de editor: alleen toegestane knopen, opmaak en links blijven over;
//   - weergave     alles geescapet, ook in de PDF; bewijspagina;
//   - broncode     routes controleren toegang, proxy laat alleen exacte tokenpaden vrij.
//
// Gebruik:  node scripts/test-ondertekenen.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { register } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
register(
  "data:text/javascript," +
    encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if ((spec.startsWith('./') || spec.startsWith('../')) && !/\\.[cm]?[jt]s$/.test(spec) && ctx.parentURL?.endsWith('.ts')) {
    for (const einde of ['.ts', '/index.ts']) { try { return await next(spec + einde, ctx); } catch {} }
  }
  return next(spec, ctx);
}`),
  import.meta.url,
);
const laad = (p) => import(pathToFileURL(path.join(ROOT, "lib", "ondertekenen", p)).href);
const lees = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");
let K, T, R, S, W, P, M, V, D, PP, I;
try {
  [K, T, R, S, W, P, M, V, D, PP, I] = await Promise.all(["kluis-kern.ts", "tekst.ts", "kern.ts", "sjablonen/index.ts", "weergave.ts", "pdf-html.ts", "model.ts", "velden.ts", "doc.ts", "pdf-paginas.ts", "indeling.ts"].map(laad));
} catch (err) {
  if (process.env.OT_CHILD) throw err;
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", fileURLToPath(import.meta.url)], { stdio: "inherit", env: { ...process.env, OT_CHILD: "1" } });
  process.exit(r.status ?? 1);
}

let n = 0;
let mis = 0;
function test(naam, fn) {
  n++;
  try {
    fn();
  } catch (e) {
    mis++;
    console.log(`  FOUT  ${naam}\n        ${String(e.message).split("\n").slice(0, 6).join("\n        ")}`);
  }
}

// ---------- kluis ----------
const sleutel = randomBytes(32);
const s = K.leidSleutelsAf(sleutel);
test("hoofdsleutel: alleen 32 bytes base64", () => {
  assert.deepEqual(K.leesHoofdsleutel(sleutel.toString("base64")), sleutel);
  assert.deepEqual(K.leesHoofdsleutel(sleutel.toString("base64url")), sleutel);
  for (const fout of [undefined, null, "", "kort", randomBytes(31).toString("base64"), randomBytes(33).toString("base64"), "!".repeat(44)]) assert.equal(K.leesHoofdsleutel(fout), null);
});
test("afgeleide sleutels verschillen per doel; id verraadt niets", () => {
  assert.equal(new Set([s.data, s.code, s.sessie, sleutel].map((b) => b.toString("hex"))).size, 4);
  assert.match(s.id, /^[0-9a-f]{16}$/);
});
test("tekst: heen en terug, elke keer anders, leesbare tekst komt niet voor", () => {
  const a = K.versleutelTekst(s, "Łucja handtekening", "doc-1", "bewijs");
  assert.notEqual(a, K.versleutelTekst(s, "Łucja handtekening", "doc-1", "bewijs"));
  assert.ok(!Buffer.from(a.slice(3), "base64").toString("latin1").includes("handtekening"));
  assert.equal(K.ontsleutelTekst(s, a, "doc-1", "bewijs"), "Łucja handtekening");
});
test("tekst en bytes: ander document, ander onderdeel, andere sleutel of geknoei wordt geweigerd", () => {
  const a = K.versleutelTekst(s, "x", "doc-1", "bewijs");
  assert.throws(() => K.ontsleutelTekst(s, a, "doc-2", "bewijs"));
  assert.throws(() => K.ontsleutelTekst(s, a, "doc-1", "handtekening"));
  assert.throws(() => K.ontsleutelTekst(K.leidSleutelsAf(randomBytes(32)), a, "doc-1", "bewijs"));
  assert.throws(() => K.ontsleutelTekst(s, "x", "doc-1", "bewijs"));
  const pdf = randomBytes(5000);
  const b = K.versleutelBytes(s, pdf, "doc-1", "pdf");
  assert.deepEqual(K.ontsleutelBytes(s, b, "doc-1", "pdf"), pdf);
  for (const plek of [0, 9, 25, 40, b.length - 1]) {
    const k = Buffer.from(b);
    k[plek] ^= 1;
    assert.throws(() => K.ontsleutelBytes(s, k, "doc-1", "pdf"), `byte ${plek}`);
  }
  assert.throws(() => K.ontsleutelBytes(s, b.subarray(0, 20), "doc-1", "pdf"));
});
test("token: 256 bits, uniek, vast patroon", () => {
  const t = new Set(Array.from({ length: 200 }, K.nieuwToken));
  assert.equal(t.size, 200);
  for (const x of t) assert.match(x, K.TOKEN);
  for (const fout of ["", "a".repeat(42), "a".repeat(44), "../".repeat(14) + "a", "a".repeat(42) + "/"]) assert.ok(!K.TOKEN.test(fout));
});
test("codehash: gebonden aan document en sleutel", () => {
  assert.equal(K.codeHash(s, "d", "123456"), K.codeHash(s, "d", "123456"));
  assert.notEqual(K.codeHash(s, "d", "123456"), K.codeHash(s, "e", "123456"));
  assert.notEqual(K.codeHash(s, "d", "123456"), K.codeHash(K.leidSleutelsAf(randomBytes(32)), "d", "123456"));
});
test("ondertekensessie: alleen dit document en deze link, 2 uur, niet te vervalsen", () => {
  const nu = Date.now();
  const w = K.maakSessie(s, "d", "h", nu);
  assert.equal(K.leesSessie(s, w, "d", "h", nu + 1000), nu);
  assert.equal(K.leesSessie(s, w, "e", "h", nu), null);
  assert.equal(K.leesSessie(s, w, "d", "i", nu), null);
  assert.equal(K.leesSessie(s, w, "d", "h", nu + K.SESSIE_MS), null);
  assert.equal(K.leesSessie(s, w.replace(/^\d+/, String(nu + 50)), "d", "h", nu), null);
  for (const fout of [undefined, "", "x", `${nu}.`, `${nu}.${"a".repeat(43)}`]) assert.equal(K.leesSessie(s, fout, "d", "h", nu), null);
});

// ---------- tekst ----------
test("datums in Nederlandse tijd", () => {
  assert.equal(T.datumNL("2026-03-01"), "1 maart 2026");
  assert.equal(T.datumNL("2026-02-30"), "");
  assert.equal(T.momentDatum("2026-12-16T23:30:00Z"), "17 december 2026");
  assert.equal(T.momentTekst("2026-07-01T10:05:09Z", true), "1 juli 2026 om 12:05:09");
  assert.equal(T.momentTekst("2026-01-01T23:00:00Z"), "2 januari 2026 om 00:00");
});
test("einde van de dag: 23:59:59 in winter en zomer, ook over de klokwissel", () => {
  assert.equal(T.eindeVanDag(new Date("2026-12-16T12:00:00Z"), 14), "2026-12-30T22:59:59.000Z");
  assert.equal(T.eindeVanDag(new Date("2026-07-01T12:00:00Z"), 7), "2026-07-08T21:59:59.000Z");
  assert.equal(T.eindeVanDag(new Date("2026-03-22T12:00:00Z"), 7), "2026-03-29T21:59:59.000Z");
  assert.equal(T.eindeVanDag(new Date("2026-10-18T12:00:00Z"), 7), "2026-10-25T22:59:59.000Z");
});
test("bedragen", () => {
  for (const [a, b] of [["1250", "1.250,00"], ["1.250", "1.250,00"], ["1250,5", "1.250,50"], ["1250.50", "1.250,50"], ["€ 1.250,-", "1.250,00"], ["0,99", "0,99"], ["1.234.567,89", "1.234.567,89"], [" 750 ", "750,00"]]) assert.equal(T.normaliseerBedrag(a), b, a);
  for (const fout of ["", "0", "-5", "abc", "1,234.50", "12.34.56", "1.25,00", "1e5"]) assert.equal(T.normaliseerBedrag(fout), null, fout);
});
test("e-mail maskeren", () => {
  assert.equal(T.maskeerEmail("jan@bakkerij.nl"), "j••@bakkerij.nl");
  assert.equal(T.maskeerEmail("j@x.nl"), "j••@x.nl");
  assert.ok(!T.maskeerEmail("margriet.jansen@x.nl").includes("argriet"));
});

// ---------- velden, sjablonen en tekst ----------
const VOL = { bedrijfsnaam: "Bakkerij Jansen", contactpersoon: "Jan Jansen", email: "Jan@Bakkerij.nl", website: "bakkerij.nl", datum: "2026-12-16", vergoeding: "1750", btw: "exclusief" };
test("velden: normaliseren, onbekende velden vervallen, verplicht alleen bij versturen", () => {
  const { waarden, fouten } = R.leesVelden(V.VELDEN, { ...VOL, vreemd: "x", __proto__: { y: 1 } }, true);
  assert.deepEqual(fouten, {});
  assert.deepEqual(waarden, { ...VOL, email: "jan@bakkerij.nl", vergoeding: "1.750,00" });
  assert.deepEqual(R.leesVelden(V.VELDEN, {}, false), { waarden: {}, fouten: {} });
  assert.equal(Object.keys(R.leesVelden(V.VELDEN, {}, true).fouten).length, 7);
  for (const raar of [null, undefined, "x", [], 5]) assert.deepEqual(R.leesVelden(V.VELDEN, raar, false).waarden, {});
});
test("velden: ongeldige waarden, ook in een concept", () => {
  const f = R.leesVelden(V.VELDEN, { email: "geen", datum: "2026-13-01", vergoeding: "veel", btw: "nul" }, false).fouten;
  assert.deepEqual(Object.keys(f).sort(), ["btw", "datum", "email", "vergoeding"]);
  for (const e of ["a@b", "a b@c.nl", "a@b.nl, c@d.nl", "a@b.nl\nbcc:x@y.nl", "<a@b.nl>"]) assert.ok(!R.isEmail(e), e);
});
test("schoneRegel: regeleinden, stuurtekens en richtingstekens eruit", () => {
  assert.equal(R.schoneRegel("  Jan\r\nBcc: x\u202e \u200bJansen ", 50), "Jan Bcc: x Jansen");
  assert.equal(R.schoneRegel("abcdef", 3), "abc");
  assert.equal(R.schoneRegel({}, 3), "");
});
const bouw = (sj, velden) => {
  const { waarden } = R.leesVelden(V.VELDEN, velden, false);
  const w = {};
  for (const id of V.gebruikteVelden(sj.doc, sj.koptekst)) if (V.veldWaarde(id, waarden)) w[id] = V.veldWaarde(id, waarden);
  return { versie: 2, titel: sj.titel, koptekst: sj.koptekst, doc: D.leesDoc(sj.doc), waarden: w };
};
const weergave = { beeld: (naam) => `/b/${naam}` };
const tekstVan = (inhoud, o = {}) => W.documentHtml(inhoud, { ...weergave, ...o }).replace(/<wbr>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const analyse = S.origineel("website-analyse");
const oplevering = S.origineel("oplevering-website");
const inhoud = bouw(oplevering, VOL);
const teller = (doc, type) => [...D.alleKnopen(doc)].filter((k) => k.type === type).length;
test("standaard: elk nieuw document begint met de website analyse", () => {
  assert.equal(S.STANDAARD, "website-analyse");
  assert.equal(S.SJABLONEN[0].id, S.STANDAARD);
  for (const type of ["voorblad", "inhoudsopgave"]) assert.equal(teller(analyse.doc, type), 1, type);
  assert.ok(teller(analyse.doc, "beeld") >= 3 && D.openPlekken(analyse.doc) > 50);
  const t = tekstVan(bouw(analyse, VOL));
  for (const deel of ["Inleiding", "WAT ZIEN WE", "WAT KAN BETER", "WAT LEVERT HET OP", "Conclusie en vervolg", "Beste Jan Jansen", "december 2026", "Voor Bakkerij Jansen"]) assert.ok(t.includes(deel), deel);
});
test("overeenkomst: alle artikelen, ingevulde gegevens, alleen de opdrachtgever tekent", () => {
  const t = tekstVan(inhoud);
  for (const deel of ["Bakkerij Jansen", "jan@bakkerij.nl", "16 december 2026", "€ 1.750,00", "exclusief btw", "Studio Levant V.O.F.", "7 kalenderdagen", "NAMENS OPDRACHTGEVER"]) assert.ok(t.includes(deel), deel);
  assert.ok(!/namens studio levant/i.test(t) && !t.includes("beide partijen"));
  assert.equal([...D.alleKnopen(oplevering.doc)].filter((k) => k.type === "heading" && k.attrs.nummer).length, 8);
  assert.equal(D.openPlekken(oplevering.doc), 0);
  assert.ok(D.heeftOndertekening(oplevering.doc) && !D.heeftOndertekening(analyse.doc));
});
test("sjablonen: unieke id's, komen ongewijzigd door de controle, kennen alleen bestaande velden", () => {
  assert.equal(new Set(S.SJABLONEN.map((x) => x.id)).size, S.SJABLONEN.length);
  for (const x of S.SJABLONEN) {
    const schoon = D.leesDoc(x.doc);
    assert.ok(schoon, x.id);
    assert.deepEqual(D.leesDoc(JSON.parse(JSON.stringify(schoon))), schoon, x.id);
    assert.equal(tekstVan({ ...bouw(x, VOL), doc: schoon }), tekstVan({ ...bouw(x, VOL), doc: x.doc }), x.id);
    for (const k of D.alleKnopen(x.doc)) if (k.type === "veld") assert.ok(V.isVeldId(k.attrs.id), k.attrs.id);
    const ids = V.invulvelden(x.doc, x.koptekst).map((v) => v.id);
    for (const vast of ["bedrijfsnaam", "contactpersoon", "email"]) assert.ok(ids.includes(vast), `${x.id}.${vast}`);
  }
  for (const id of ["__proto__", "constructor", undefined, 5]) assert.equal(S.origineel(id), null);
});
const P1 = (...content) => ({ type: "doc", content });
const alinea = (text, marks) => ({ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });
test("tekst uit de browser: alleen wat is toegestaan blijft over", () => {
  const naam = "a".repeat(64) + ".png";
  const doc = D.leesDoc(
    P1(
      { ...alinea("hoi", [{ type: "bold" }, { type: "script" }, { type: "kleur", attrs: { kleur: "red;background:url(x)" } }]), attrs: { onclick: "x", stijl: '"><b>', textAlign: "url(x)" }, vreemd: 1 },
      alinea("link", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]),
      alinea("goed", [{ type: "link", attrs: { href: "https://x.nl/", onclick: "y" } }]),
      { type: "beeld", attrs: { naam: "../../geheim.png", breedte: 1e9 } },
      { type: "beeld", attrs: { naam, breedte: 60, markeringen: [{ x: 1, y: 2, w: 3, h: 4, z: 5 }, { x: "1;", y: 0, w: 0, h: 0 }] } },
      { type: "iframe", attrs: { src: "https://x.nl" } },
      alinea("eind"),
    ),
  );
  const ruw = JSON.stringify(doc);
  for (const fout of ["script", "onclick", "url(", "javascript", "geheim", "iframe", "vreemd", "1;", '"z"']) assert.ok(!ruw.includes(fout), fout);
  assert.ok(ruw.includes("https://x.nl/") && ruw.includes(naam));
  assert.deepEqual(D.beeldenIn(doc), [naam]);
  for (const weg of [null, undefined, "x", 5, [], {}, { type: "paragraph" }]) assert.equal(D.leesDoc(weg), null);
});
test("tekst uit de browser: te diep genest of te veel knopen wordt geweigerd", () => {
  let diep = alinea("x");
  for (let i = 0; i < 5000; i++) diep = { type: "blockquote", content: [diep] };
  const uit = D.leesDoc(P1(diep, alinea("y")));
  assert.ok(uit === null || JSON.stringify(uit).length < 20_000);
  assert.equal(D.leesDoc(P1(...Array.from({ length: 60_000 }, () => alinea("x")))), null);
});
test("links: alleen https, http, mailto en tel", () => {
  for (const ja of ["https://x.nl/a?b=1", "mailto:a@b.nl", "tel:+31612345678"]) assert.ok(D.veiligeUrl(ja), ja);
  for (const nee of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "//x.nl", "", null, 5]) assert.equal(D.veiligeUrl(nee), null, String(nee));
});
test("lege screenshotvakken verdwijnen bij versturen, kolommen houden altijd inhoud", () => {
  const zonder = I.zonderLegeBeelden(D.leesDoc(analyse.doc), null).doc;
  assert.equal(teller(zonder, "beeld"), 0);
  for (const k of D.alleKnopen(zonder)) if (["kolom", "tableCell", "listItem"].includes(k.type)) assert.ok(k.content?.length, k.type);
  assert.ok(D.leesDoc(zonder));
});
const tekstUit = (k) => (k.type === "text" ? k.text : (k.content ?? []).map(tekstUit).join(""));
const lijstDoc = D.leesDoc(
  P1(
    alinea("een twee drie vier"),
    { type: "orderedList", content: ["a", "b", "c", "d"].map((x) => ({ type: "listItem", content: [alinea(x + x + x + x)] })) },
    { type: "pagina" },
    { type: "heading", attrs: { level: 1, nummer: true }, content: [{ type: "text", text: "Kop" }] },
    { type: "beeld", attrs: {} },
    alinea("slot"),
  ),
);
test("indeling: breuken in alinea, lijst en lijstpunt; niets verdwijnt en alles staat op het juiste vel", () => {
  const ruw = { breuken: [{ p: [0], o: 9 }, { p: [1, 1] }, { p: [1, 2, 0], o: 2 }, { p: [5] }] };
  const ind = I.leesIndeling(ruw, lijstDoc);
  assert.deepEqual(ind, ruw);
  const { vellen } = I.inVellen(lijstDoc, ind);
  assert.deepEqual(vellen.map((v) => v.knopen.map(tekstUit).join("|")), ["een twee ", "drie vier|aaaa", "bbbbcc", "ccdddd", "Kop|", "slot"]);
  assert.deepEqual(vellen.map((v) => v.auto), [false, true, true, true, false, true]);
  // De lijst telt door, en het punt dat doorloopt krijgt geen tweede nummer.
  const html = W.documentHtml({ versie: 2, titel: "x", koptekst: "", waarden: {}, doc: lijstDoc, indeling: ind }, { beeld: () => "", concept: true, vel: { koptekst: "<k>", voet: "v", beeldmerk: "b" } });
  assert.equal(html.match(/<section/g).length, 6);
  assert.ok(html.includes("counter-reset:punt 1") && html.includes("counter-reset:punt 3") && html.includes('<li class="ok-vervolg">') && !html.includes("<k>"));
});
test("indeling: past hij niet bij de tekst, dan geldt hij niet", () => {
  for (const b of [[{ p: [9] }], [{ p: [0] }], [{ p: [0], o: 0 }], [{ p: [0], o: 18 }], [{ p: [2] }], [{ p: [1, 0] }], [{ p: [5] }, { p: [1, 1] }], [{ p: [5] }, { p: [5] }], [{ p: [-1] }], [{ p: ["1"] }], [{ p: [] }], [null], "x"]) assert.equal(I.leesIndeling({ breuken: b }, lijstDoc), null, JSON.stringify(b));
  for (const x of [null, undefined, 5, [], {}]) assert.equal(I.leesIndeling(x, lijstDoc), null);
  assert.deepEqual(I.leesIndeling({ breuken: [], lang: [1, 1, "x", -3] }, lijstDoc), { breuken: [], lang: [1] });
});
test("indeling: lege screenshotvakken weg verschuift geen enkele pagina", () => {
  const na = I.zonderLegeBeelden(lijstDoc, { breuken: [{ p: [1, 2, 0], o: 2 }, { p: [5] }] });
  assert.deepEqual(na.indeling, { breuken: [{ p: [1, 2, 0], o: 2 }, { p: [4] }] });
  assert.ok(I.leesIndeling(na.indeling, na.doc));
  assert.deepEqual(I.zonderLegeBeelden(lijstDoc, { breuken: [{ p: [4] }] }).indeling, { breuken: [{ p: [4] }] });
});
test("canoniek: volgorde van sleutels maakt niet uit (jsonb), inhoud wel", () => {
  const husselen = (v) => (Array.isArray(v) ? v.map(husselen) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, husselen(x)])) : v);
  assert.equal(R.canoniek(husselen(inhoud)), R.canoniek(inhoud));
  assert.equal(R.canoniek(JSON.parse(JSON.stringify(inhoud))), R.canoniek(inhoud));
  assert.notEqual(R.canoniek(bouw(oplevering, { ...VOL, vergoeding: "1.750,01" })), R.canoniek(inhoud));
});
test("paginanummers voor de inhoudsopgave komen uit de PDF", () => {
  assert.equal(PP.paginasUitPdf(Buffer.from("%PDF-1.7 niets")).size, 0);
});

// ---------- handtekening ----------
const lijn = Array.from({ length: 80 }, (_, i) => (i % 2 ? 50 + (i % 7) * 5 : 20 + i * 2));
const getekend = { soort: "getekend", breedte: 400, hoogte: 180, lijnen: [lijn] };
test("handtekening: geldig, begrensd tot het vak, extra velden vervallen", () => {
  const h = R.leesHandtekening({ ...getekend, svg: "<script>", lijnen: [[-50, 20, 9999, 9999]] }, "Jan");
  assert.deepEqual(h, { soort: "getekend", breedte: 400, hoogte: 180, lijnen: [[0, 20, 400, 180]] });
  assert.deepEqual(R.leesHandtekening({ soort: "getypt", tekst: "Iemand anders" }, "Jan"), { soort: "getypt", tekst: "Jan" });
});
test("handtekening: leeg, te klein of ongeldig wordt geweigerd", () => {
  const met = (o) => R.leesHandtekening({ ...getekend, ...o }, "Jan");
  for (const o of [{ lijnen: [] }, { lijnen: [[10, 10]] }, { lijnen: [[10, 10, 12, 12]] }, { lijnen: [[10, 10, 10, 170]] }, { lijnen: ["x"] }, { lijnen: [[1, 2, 3]] }, { lijnen: [["1", 2, 300, 4]] }, { lijnen: [[NaN, 2, 300, 4]] }, { lijnen: [[null, 2, 300, 4]] }, { breedte: 1e9 }, { hoogte: "180" }, { breedte: 10 }, { soort: "afbeelding" }, { lijnen: Array(201).fill(lijn) }, { lijnen: Array(100).fill(Array(400).fill(5)) }]) assert.equal(met(o), null, JSON.stringify(o).slice(0, 80));
  for (const x of [null, undefined, "x", 5, []]) assert.equal(R.leesHandtekening(x, "Jan"), null);
  assert.equal(R.leesHandtekening({ soort: "getypt" }, ""), null);
});
test("handtekening-SVG: alleen getallen in pad en viewBox", () => {
  const svg = R.handtekeningSvg(R.leesHandtekening({ ...getekend, lijnen: [lijn, [5, 5], [1, 1, 2, 2]] }, "Jan"));
  for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) assert.match(d, /^[MLQl0-9. -]+$/);
  assert.match(svg, /viewBox="[0-9. -]+"/);
});
test("apparaat: korte omschrijving, nooit de ruwe user-agent", () => {
  assert.equal(R.apparaatTekst("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile/15E148 Safari/604.1"), "Safari op iPhone");
  assert.equal(R.apparaatTekst("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0"), "Edge op Windows");
  assert.equal(R.apparaatTekst("<script>alert(1)</script>"), "Onbekend");
  assert.equal(R.apparaatTekst(null), "Onbekend");
});

// ---------- weergave en PDF ----------
const bewijs = { naam: "Jan <b>Jansen</b>", bedrijfsnaam: 'X" onload="y', email: "jan@x.nl", ip: "<i>1</i>", apparaat: "Chrome", codeBevestigdOp: null, bekekenOp: null, verzondenOp: "2026-12-16T09:00:00Z", ondertekendOp: "2026-12-16T23:30:00Z", akkoord: R.akkoordTekst(inhoud.titel, "X") };
test("weergave: invoer wordt nooit opmaak", () => {
  const raar = "<img src=x onerror=alert(1)>\"'&";
  const html = W.documentHtml({ ...bouw(oplevering, { ...VOL, bedrijfsnaam: raar, website: "</style><script>1</script>" }), koptekst: raar }, weergave);
  assert.ok(!/<img src=x|<script|<\/style/.test(html));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;"));
});
test("PDF: handtekening, datum in Nederlandse tijd, bewijspagina, alles geescapet", () => {
  for (const handtekening of [R.leesHandtekening(getekend, "Jan"), { soort: "getypt", tekst: "Jan <b>" }]) {
    const html = P.pdfHtml({ inhoud: { ...inhoud, koptekst: '"</style><script>\\' }, getekend: { documentId: "3f0d9a52-7a51-4a1e-9b0b-2f6f7f1f0c11", inhoudSha256: "ab".repeat(32), handtekening, bewijs }, beelden: new Map(), letters: "" });
    assert.ok(!/<b>Jansen|onload="y|<i>1|<script|https?:\/\//.test(html));
    for (const deel of ["Ondertekeningsbewijs", "ab".repeat(32), "17 december 2026 om 00:30:00", "3f0d9a52-7a51-4a1e-9b0b-2f6f7f1f0c11", "Geen code gevraagd"]) assert.ok(html.includes(deel), deel);
    assert.equal(html.includes("<svg"), handtekening.soort === "getekend");
  }
});
test("status: bekeken en verlopen volgen uit de datums", () => {
  const nu = Date.parse("2026-12-16T12:00:00Z");
  const st = (status, verlooptOp, bekekenOp = null) => M.weergavestatus({ status, verlooptOp, bekekenOp }, nu);
  assert.equal(st("verzonden", "2026-12-17T00:00:00Z"), "verzonden");
  assert.equal(st("verzonden", "2026-12-17T00:00:00Z", "2026-12-16T00:00:00Z"), "bekeken");
  assert.equal(st("verzonden", "2026-12-16T11:59:59Z", "2026-12-16T00:00:00Z"), "verlopen");
  assert.equal(st("ondertekend", "2026-12-01T00:00:00Z"), "ondertekend");
});

// ---------- broncode ----------
const routes = (map) => fs.readdirSync(path.join(ROOT, map), { recursive: true }).filter((f) => /(^|\/)route\.ts$/.test(f)).map((f) => `${map}/${f}`);
test("teamroutes via de teamcheck, openbare routes via ontvangerRoute", () => {
  const team = routes("app/api/documenten");
  const open = routes("app/api/ondertekenen");
  assert.equal(team.length, 11);
  assert.equal(open.length, 6);
  for (const r of team) for (const [, fn] of lees(r).matchAll(/export const (?:GET|POST|PATCH|PUT|DELETE) = (\w+)/g)) assert.ok(["teamlidRoute", "documentRoute", "sjabloonRoute"].includes(fn), r);
  for (const r of open) for (const [, fn] of lees(r).matchAll(/export const (?:GET|POST|PATCH|PUT|DELETE) = (\w+)/g)) assert.equal(fn, "ontvangerRoute", r);
  for (const r of [...team, ...open]) assert.ok(!/export (async )?function (GET|POST|PATCH|PUT|DELETE)/.test(lees(r)), r);
});
test("proxy: alleen exacte tokenpaden zonder sessie", () => {
  const p = lees("proxy.ts");
  const res = [...p.matchAll(/\/(\^\\\/(?:api\\\/)?ondertekenen.*?\$)\/\.test\(pad\)/g)].map((m) => new RegExp(m[1]));
  assert.equal(res.length, 2);
  const vrij = (pad) => res.some((r) => r.test(pad));
  const t = "A".repeat(43);
  for (const ja of [`/ondertekenen/${t}`, ...["code", "verifieer", "bekeken", "ondertekenen", "pdf", `beeld/${"0a".repeat(32)}.png`].map((a) => `/api/ondertekenen/${t}/${a}`)]) assert.ok(vrij(ja), ja);
  for (const nee of ["/ondertekenen", "/ondertekenen/", `/ondertekenen/${t}/x`, `/ondertekenen/${t}x`, `/api/ondertekenen/${t}`, `/api/ondertekenen/${t}/anders`, `/api/ondertekenen/${t}/beeld/x.png`, `/api/ondertekenen/${t}/beeld/${"0a".repeat(32)}.svg`, `/api/documenten/beelden/${"0a".repeat(32)}.png`, "/api/documenten", "/documenten", `/x/ondertekenen/${t}`]) assert.ok(!vrij(nee), nee);
});
test("vellen op het scherm: zelfde maten als de PDF", () => {
  const v = lees("lib/ondertekenen/indeling.ts");
  const pdf = lees("lib/ondertekenen/pdf-html.ts");
  assert.ok(pdf.includes("{ size: A4; margin: 27mm 22mm 21mm;"), "marges van de PDF gewijzigd: pas VEL en PAST in indeling.ts mee aan");
  for (const m of ["breed: 210 * MM", "hoog: 297 * MM", "boven: 27 * MM"]) assert.ok(v.includes(m), m);
  // 166 x 249 mm, plus de halve pixel die Chrome bij het afdrukken overhoudt.
  const [, b, h] = /PAST = \{ breed: ([\d.]+), hoog: ([\d.]+) \}/.exec(v).map(Number);
  assert.ok(b - (166 * 96) / 25.4 > 0 && b - (166 * 96) / 25.4 < 1 && h - (249 * 96) / 25.4 > 0 && h - (249 * 96) / 25.4 < 1);
});
test("documenten in Bestanden: migratie 0054 is alleen toevoegend en alleen voor de server", () => {
  const m = lees("supabase/migrations/0054_documenten_in_bestanden.sql");
  assert.equal(m, lees("supabase/UITVOEREN_0054.sql"));
  assert.ok(!/\b(drop|alter table (?!public\.document_bestanden)|delete from|update public|create policy)\b/i.test(m.replace(/--.*$/gm, "")));
  assert.ok(m.includes("enable row level security") && m.includes("revoke all on public.document_bestanden from anon, authenticated"));
  // Alleen binnen de map Studio Levant, en geen document zonder geldige map.
  const s = lees("lib/ondertekenen/in-bestanden.ts");
  assert.ok(s.includes("doelMap(await verbind(lid.bewijs), plek, true, isUuid)") && s.includes("await binnen(v, rij.map_id)"));
  const r = lees("app/api/documenten/route.ts");
  assert.ok(r.indexOf("mapVoor(") < r.indexOf("maakConcept(lid"));
});
test("browsercode krijgt geen sleutels of servermodules", () => {
  for (const f of fs.readdirSync(path.join(ROOT, "components", "ondertekenen"), { recursive: true }).filter((x) => /\.tsx?$/.test(x))) {
    assert.ok(!/ondertekenen\/(kluis|kluis-kern|repo|sjabloon-repo|beelden|beeldmerk|publiek|gegevens|post|pdf|lettertypen)'/.test(lees("components", "ondertekenen", f)), f);
  }
});

console.log(mis ? `${mis} van ${n} tests mislukt` : `E-sign: ${n} tests ok`);
process.exit(mis ? 1 : 0);

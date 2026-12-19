// Tests voor Wachtwoorden delen: de versleuteling in de browser (lib/delen/sleutel.ts), het
// formaat van de inhoud en de controle van wat de browser naar de server stuurt
// (lib/delen/kern.ts), en een paar vaste controles op de code (proxy, systeemclient, back-up).
// Het eenmalig openen in de database test scripts/test-rls.mjs (migratie 0051).
// Geen netwerk, geen database, geen .env.
//
// Gebruik:  node scripts/test-delen.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const laad = (...p) => import(pathToFileURL(path.join(ROOT, ...p)).href);
const lees = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");

let S, K;
try {
  S = await laad("lib", "delen", "sleutel.ts");
  K = await laad("lib", "delen", "kern.ts");
} catch (e) {
  if (process.execArgv.includes("--experimental-strip-types")) throw e;
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}

let goed = 0;
async function test(naam, fn) {
  try {
    await fn();
    goed++;
  } catch (e) {
    console.log(`  FOUT  ${naam}\n        ${String(e.message).split("\n")[0]}`);
    process.exitCode = 1;
  }
}

const INHOUD = { v: 1, bericht: "Welkom!", items: [{ label: "WordPress", url: "voorbeeld.nl/wp-admin", gebruiker: "beheer", wachtwoord: " geheim€✓ 123 ", notitie: "regel 1\nregel 2" }] };
const sha = (s) => createHash("sha256").update(s).digest("hex");

// ---------- versleuteling ----------
const { server, maker } = await S.versleutel(INHOUD);

await test("versleutelen → openen met link + code geeft precies de inhoud terug", async () => {
  const { toegang, sleutel } = await S.bereidOpenen({ linkSleutel: maker.linkSleutel, code: maker.code, salt: server.salt, iteraties: server.iteraties });
  assert.equal(sha(toegang), server.toegangHash, "de server herkent de toegang (SHA-256)");
  assert.deepEqual(await S.ontsleutel(sleutel, maker.token, server.iv, server.data), INHOUD);
});
await test("de server krijgt geen token, sleutel, code of leesbare inhoud", () => {
  const naarServer = JSON.stringify(server);
  for (const geheim of [maker.token, maker.linkSleutel, maker.code, "beheer", "geheim", "WordPress", "Welkom"]) assert.ok(!naarServer.includes(geheim), geheim);
  assert.equal(server.tokenHash, sha(maker.token));
  assert.deepEqual(Object.keys(server).sort(), ["data", "iteraties", "iv", "salt", "toegangHash", "tokenHash", "versie"]);
  assert.equal(server.iteraties, S.ITERATIES);
  assert.ok(S.ITERATIES >= 300_000);
});
await test("een andere code of een andere linksleutel geeft een andere toegang (en geen inhoud)", async () => {
  const anders = S.nieuweCode();
  const a = await S.bereidOpenen({ linkSleutel: maker.linkSleutel, code: anders === maker.code ? S.nieuweCode() : anders, salt: server.salt, iteraties: server.iteraties });
  assert.notEqual(sha(a.toegang), server.toegangHash);
  await assert.rejects(S.ontsleutel(a.sleutel, maker.token, server.iv, server.data));
  const andereSleutel = S.naarB64u(crypto.getRandomValues(new Uint8Array(32)));
  const b = await S.bereidOpenen({ linkSleutel: andereSleutel, code: maker.code, salt: server.salt, iteraties: server.iteraties });
  assert.notEqual(sha(b.toegang), server.toegangHash);
  await assert.rejects(S.ontsleutel(b.sleutel, maker.token, server.iv, server.data));
});
await test("gewijzigde of verwisselde inhoud wordt geweigerd (AES-GCM, gebonden aan het token)", async () => {
  const { sleutel } = await S.bereidOpenen({ linkSleutel: maker.linkSleutel, code: maker.code, salt: server.salt, iteraties: server.iteraties });
  const bytes = S.vanB64u(server.data);
  bytes[3] ^= 1;
  await assert.rejects(S.ontsleutel(sleutel, maker.token, server.iv, S.naarB64u(bytes)));
  await assert.rejects(S.ontsleutel(sleutel, S.naarB64u(crypto.getRandomValues(new Uint8Array(32))), server.iv, server.data));
});
await test("elke deellink is uniek (token, sleutel, code, salt, iv)", async () => {
  const twee = await S.versleutel(INHOUD);
  for (const k of ["token", "linkSleutel"]) assert.notEqual(twee.maker[k], maker[k], k);
  for (const k of ["salt", "iv", "data", "toegangHash", "tokenHash"]) assert.notEqual(twee.server[k], server[k], k);
  assert.match(maker.token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(maker.linkSleutel, /^[A-Za-z0-9_-]{43}$/);
});
await test("een onvolledige linksleutel wordt geweigerd", async () => {
  await assert.rejects(S.bereidOpenen({ linkSleutel: maker.linkSleutel.slice(0, 40), code: maker.code, salt: server.salt, iteraties: server.iteraties }), /niet compleet/);
});
await test("base64url heen en terug, ook groot", () => {
  const b = crypto.getRandomValues(new Uint8Array(60_000));
  assert.deepEqual(S.vanB64u(S.naarB64u(b)), b);
  assert.throws(() => S.vanB64u("a+b/"));
});

// ---------- de code ----------
await test("code: 8 tekens zonder verwarrende tekens, als XXXX-XXXX getoond", () => {
  const gezien = new Set();
  for (let i = 0; i < 2000; i++) {
    const c = S.nieuweCode();
    assert.match(c, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    for (const t of c) gezien.add(t);
  }
  assert.equal(gezien.size, S.CODE_TEKENS.length, "alle tekens komen voor");
  assert.equal(S.toonCode("ABCDEFGH"), "ABCD-EFGH");
});
await test("schoneCode: hoofdletters, spaties en streepjes maken niet uit", () => {
  assert.equal(S.schoneCode("abcd-efgh"), "ABCDEFGH");
  assert.equal(S.schoneCode(" ab cd ef gh "), "ABCDEFGH");
  for (const v of ["ABCD-EFG", "ABCDEFGHJ", "ABCD-EFG1", "ABCD-EFGO", "ABCDEFG!", ""]) assert.equal(S.schoneCode(v), null, v);
});

// ---------- inhoud ----------
await test("schoneInhoud: lege logins weg, velden ingekort, wachtwoord exact (één regel)", () => {
  const i = K.schoneInhoud({
    bericht: "  hoi  ",
    items: [
      { label: "  WP\u0007 ", url: " x.nl ", gebruiker: " a ", wachtwoord: "  met spaties\n", notitie: "n" },
      { label: "leeg" },
      ...Array.from({ length: 20 }, (_, n) => ({ gebruiker: `u${n}` }))
    ]
  });
  assert.equal(i.bericht, "hoi");
  assert.deepEqual(i.items[0], { label: "WP", url: "x.nl", gebruiker: "a", wachtwoord: "  met spaties", notitie: "n" });
  assert.ok(i.items.length <= K.MAX_ITEMS);
  assert.ok(!i.items.some((x) => x.label === "leeg"));
  assert.ok(K.schoneInhoud({ items: [{ wachtwoord: "x".repeat(9999) }] }).items[0].wachtwoord.length === K.VELD_MAX.wachtwoord);
  assert.deepEqual(K.schoneInhoud(null), { v: 1, bericht: "", items: [] });
});
await test("veiligeUrl: alleen http(s) wordt een link", () => {
  assert.equal(K.veiligeUrl("voorbeeld.nl/wp-admin"), "https://voorbeeld.nl/wp-admin");
  assert.equal(K.veiligeUrl("http://a.nl"), "http://a.nl/");
  for (const v of ["javascript:alert(1)", "data:text/html,x", "vbscript:x", "localhost", "", "file:///etc/passwd"]) assert.equal(K.veiligeUrl(v), null, v);
});

// ---------- wat de server aanneemt ----------
const geldig = () => ({ naam: "WordPress Jansen", uren: 168, ...server });
await test("leesNieuweDeling: een echte versleutelde deling wordt aangenomen", () => {
  const n = K.leesNieuweDeling(geldig());
  assert.equal(n.naam, "WordPress Jansen");
  assert.equal(n.uren, 168);
  assert.equal(n.data, server.data);
});
await test("leesNieuweDeling: weigert alles wat niet klopt", () => {
  const fout = (over, code) => assert.throws(() => K.leesNieuweDeling({ ...geldig(), ...over }), (e) => e instanceof K.DeelFout && (!code || e.code === code), JSON.stringify(over).slice(0, 60));
  fout({ naam: "  " }, "naam");
  for (const uren of [0, 2, 721, "168", null]) fout({ uren }, "uren");
  fout({ versie: 2 }, "ongeldig");
  fout({ tokenHash: "x" }, "ongeldig");
  fout({ toegangHash: server.tokenHash }, "ongeldig");
  fout({ salt: "kort" }, "ongeldig");
  fout({ iv: "a".repeat(17) }, "ongeldig");
  fout({ iteraties: 1000 }, "ongeldig");
  fout({ data: "<script>" }, "ongeldig");
  fout({ data: "a".repeat(K.MAX_DATA + 1) }, "te_groot");
});
await test("weergaveStatus: een open link waarvan de tijd om is, telt als verlopen", () => {
  assert.equal(K.weergaveStatus({ status: "open", verloopt_op: new Date(Date.now() - 1000).toISOString() }), "verlopen");
  assert.equal(K.weergaveStatus({ status: "open", verloopt_op: new Date(Date.now() + 60_000).toISOString() }), "open");
  assert.equal(K.weergaveStatus({ status: "geopend", verloopt_op: new Date(Date.now() + 60_000).toISOString() }), "geopend");
});

// ---------- vaste controles op de code ----------
await test("proxy: alleen exact /veilig/<token> en /api/veilig/<token>/openen zonder sessie", () => {
  const p = lees("proxy.ts");
  assert.ok(p.includes("/^\\/veilig\\/[A-Za-z0-9_-]{43}$/.test(pad)"));
  assert.ok(p.includes("/^\\/api\\/veilig\\/[A-Za-z0-9_-]{43}\\/openen$/.test(pad)"));
  assert.ok(!/['"]\/api\/delen/.test(p), "teamroutes niet openbaar");
});
await test("teamroutes via teamlidRoute; klantroute alleen via lib/delen/publiek.ts", () => {
  for (const f of ["app/api/delen/route.ts", "app/api/delen/[id]/route.ts"]) assert.match(lees(f), /teamDeelRoute|deelLinkRoute/, f);
  assert.match(lees("lib/delen/api.ts"), /teamlidRoute</);
  const r = lees("app/api/veilig/[token]/openen/route.ts");
  assert.match(r, /klantRoute/);
  assert.match(r, /from '@\/lib\/delen\/publiek'/);
  for (const f of ["app/(app)/delen/page.tsx", "app/(app)/delen/nieuw/page.tsx"]) assert.match(lees(f), /vereisTeamlidPagina\(/, f);
});
await test("de klantkant leest alleen op de hash van het token en opent alleen via deel_openen()", () => {
  const p = lees("lib/delen/publiek.ts");
  assert.ok(p.includes("systeemClient('delen')"));
  assert.ok(p.includes(".eq('token_hash', sha256(token))"));
  assert.ok(p.includes("rpc('deel_openen'"));
  assert.ok(!/from\('deel_[a-z]+'\)[\s\S]{0,80}\.(update|delete|insert|upsert)\(/.test(p), "geen schrijfacties buiten deel_openen()");
  assert.ok(!/select\([^)]*data/.test(p), "de pagina leest nooit de versleutelde inhoud");
});
await test("versleutelen gebeurt in de browser: sleutel.ts zonder server-imports", () => {
  const s = lees("lib/delen/sleutel.ts");
  assert.ok(!/^import /m.test(s), "geen imports");
  assert.ok(!s.includes("server-only"));
  assert.match(lees("components/delen/NieuweDeling.tsx"), /^'use client';/);
  assert.match(lees("components/delen/VeiligOpenen.tsx"), /^'use client';/);
});
await test("back-up: deellinks gaan bewust niet mee", () => {
  assert.match(lees("lib/backup/formaat-kern.ts"), /NIET_EXPORTEREN = new Set\(\[[^\]]*'deel_links', 'deel_geheimen'/);
});
await test("pagina's: geen index, geen referrer", () => {
  const p = lees("app/veilig/[token]/page.tsx");
  assert.ok(p.includes("robots: { index: false, follow: false, nocache: true }") && p.includes("referrer: 'no-referrer'"));
});

console.log(`\n${goed} geslaagd${process.exitCode ? ", met fouten" : ", 0 mislukt"}`);

// Tests voor de domeincheck (migratie 0047):
//   - lib/domeinen/kern.ts: invoer normaliseren en "in opheffing" herkennen (zonder netwerk);
//   - lib/domeinen/check.ts tegen de echte registers (RDAP via IANA, DNS-terugval) met --live;
//   - bron: routes via teamcheck/CRON_SECRET, proxy laat de cron door, migratie veilig.
//   node --experimental-strip-types scripts/test-domeinen.mjs [--live]
import fs from "node:fs";
import assert from "node:assert/strict";
import { register } from "node:module";
register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
  if (spec.startsWith('@/')) return next(new URL('../' + spec.slice(2) + (/\\.[cm]?[jt]s$/.test(spec) ? '' : '.ts'), ${JSON.stringify(import.meta.url)}).href, ctx);
  if (/^\\.\\.?\\//.test(spec) && !/\\.[cm]?[jt]s$/.test(spec) && ctx.parentURL?.endsWith('.ts')) return next(spec + '.ts', ctx);
  return next(spec, ctx);
}`),
  import.meta.url
);
const K = await import("../lib/domeinen/kern.ts");
const lees = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

let geslaagd = 0;
let mislukt = 0;
async function test(naam, fn) {
  try {
    await fn();
    geslaagd++;
  } catch (e) {
    mislukt++;
    console.error(`✗ ${naam}\n  ${e.message}`);
  }
}

await test("normaliseren", () => {
  assert.equal(K.normaliseerDomein("https://www.Voorbeeld.NL/pagina?x=1"), "voorbeeld.nl");
  assert.equal(K.normaliseerDomein("  studio-levant.nl  "), "studio-levant.nl");
  assert.equal(K.normaliseerDomein("shop.voorbeeld.co.uk"), "shop.voorbeeld.co.uk");
  assert.equal(K.normaliseerDomein("voorbeeld.nl:8080"), "voorbeeld.nl");
  assert.equal(K.normaliseerDomein("café.nl"), "xn--caf-dma.nl");
  for (const fout of ["", "localhost", "geen domein", "-a.nl", "a..nl", "x.n", 42, null]) assert.equal(K.normaliseerDomein(fout), null, String(fout));
});

await test("in opheffing", () => {
  assert.ok(K.inOpheffing(["pending delete"]));
  assert.ok(K.inOpheffing(["redemption period"]));
  assert.ok(!K.inOpheffing(["active"]));
  assert.ok(!K.inOpheffing(undefined));
});

await test("bron: routes, proxy, cron en migratie", () => {
  const api = lees("app/api/domeinen/route.ts");
  for (const m of ["GET", "POST", "DELETE"]) assert.ok(api.includes(`export const ${m} = teamlidRoute(`), m);
  assert.ok(lees("app/api/cron/domeinen/route.ts").includes("cronRoute('domeinen'"));
  assert.ok(lees("proxy.ts").includes("pad === '/api/cron/domeinen'"));
  assert.ok(lees("app/api/cron/dagelijks/route.ts").includes("controleerEnBewaar(service)"));
  const sql = lees("supabase/migrations/0047_domeincheck.sql");
  assert.ok(sql.includes("create table if not exists public.domeinen"));
  assert.ok(!/for update/.test(sql), "geen update-policy: alleen de server schrijft de status");
  const uit = lees("supabase/UITVOEREN_0047.sql");
  assert.ok(uit.startsWith(sql.slice(0, 200)) && uit.includes("'sl-domeinen'"));
});

if (process.argv.includes("--live")) {
  const C = await import("../lib/domeinen/check.ts");
  const verwacht = [
    ["studio-levant.nl", "bezet"],
    ["google.com", "bezet"],
    ["zzqqxx-bestaat-niet-8213.com", "vrij"],
    ["github.io", "bezet"]
  ];
  for (const [d, s] of verwacht) {
    await test(`live: ${d}`, async () => {
      const u = await C.controleerDomein(d);
      assert.equal(u.status, s, `${d}: ${JSON.stringify(u)}`);
    });
    await new Promise((r) => setTimeout(r, 1500));
  }
  await test("live: vrij .io via DNS", async () => {
    const u = await C.controleerDomein("zzqqxx-bestaat-niet-8213.io");
    assert.equal(u.status, "vrij", JSON.stringify(u));
  });
}

console.log(`${geslaagd} geslaagd, ${mislukt} mislukt`);
process.exit(mislukt ? 1 : 0);

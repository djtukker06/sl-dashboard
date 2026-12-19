// Tests voor "bonnetje fotograferen met de telefoon" (lib/uitgaven/scan-kern.ts, migratie 0050)
// en de proxy-uitzondering voor de telefoonpagina. Zonder database of netwerk.
//
// Gebruik:  node --experimental-strip-types scripts/test-bon-scan.mjs
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const k = await import(pathToFileURL(path.join(ROOT, "lib/uitgaven/scan-kern.ts")).href);

let fouten = 0;
async function test(naam, fn) {
  try {
    await fn();
    console.log(`  ✓ ${naam}`);
  } catch (e) {
    fouten++;
    console.error(`  ✗ ${naam}\n    ${e?.message ?? e}`);
  }
}

console.log("bon-scan");

await test("token: 43 tekens base64url, niets anders", () => {
  const goed = Buffer.alloc(32, 7).toString("base64url");
  assert.equal(goed.length, 43);
  assert.ok(k.SCAN_TOKEN.test(goed));
  assert.ok(!k.SCAN_TOKEN.test(goed.slice(1)));
  assert.ok(!k.SCAN_TOKEN.test(goed + "a"));
  assert.ok(!k.SCAN_TOKEN.test(goed.slice(1) + "/"));
  assert.ok(!k.SCAN_TOKEN.test(goed.slice(1) + "="));
});

await test("status: wacht tot de vervaltijd, daarna verlopen; klaar en geannuleerd blijven", () => {
  const nu = Date.parse("2026-12-19T12:00:00Z");
  assert.equal(k.scanStatus("wacht", "2026-12-19T12:10:00Z", nu), "wacht");
  assert.equal(k.scanStatus("wacht", "2026-12-19T11:59:59Z", nu), "verlopen");
  assert.equal(k.scanStatus("klaar", "2026-12-19T11:00:00Z", nu), "klaar");
  assert.equal(k.scanStatus("geannuleerd", "2026-12-19T13:00:00Z", nu), "geannuleerd");
});

await test("basis-URL: live de vaste URL, lokaal het IP in het eigen netwerk", () => {
  assert.equal(k.scanBasis("https://crm.studio-levant.nl/", "https://x.vercel.app/api/uitgaven/scan", null), "https://crm.studio-levant.nl");
  assert.equal(k.scanBasis(null, "https://preview-abc.vercel.app/api/uitgaven/scan", null), "https://preview-abc.vercel.app");
  assert.equal(k.scanBasis(null, "http://localhost:3123/api/uitgaven/scan", "192.168.1.20"), "http://192.168.1.20:3123");
  assert.equal(k.scanBasis(null, "http://localhost:3123/api/uitgaven/scan", null), "http://localhost:3123");
  // Lokaal gaat het LAN-adres voor (een NEXT_PUBLIC_SITE_URL in .env.local wijst naar live).
  assert.equal(k.scanBasis("https://crm.studio-levant.nl", "http://localhost:3123/x", "10.0.0.5"), "http://10.0.0.5:3123");
});

await test("LAN-IPv4: privé-adres eerst, anders een ander niet-intern adres; nooit intern of link-local", () => {
  const a = (address, internal = false, family = "IPv4") => ({ address, internal, family });
  assert.equal(k.lanIpv4([a("127.0.0.1", true), a("fe80::1", false, "IPv6"), a("192.168.2.14")]), "192.168.2.14");
  assert.equal(k.lanIpv4([a("11.3.1.181"), a("172.20.1.3")]), "172.20.1.3");
  assert.equal(k.lanIpv4([a("11.3.1.181")]), "11.3.1.181");
  assert.equal(k.lanIpv4([a("169.254.3.3"), a("127.0.0.1", true)]), null);
  assert.equal(k.lanIpv4([a("10.1.2.3", false, 4)]), "10.1.2.3");
});

await test("limieten: max. foto's per bon en pogingen per link passen in de database-check (≤ 10)", () => {
  assert.ok(k.MAX_SCAN_FOTOS >= 1 && k.MAX_SCAN_FOTOS <= k.MAX_SCAN_POGINGEN);
  assert.ok(k.MAX_SCAN_POGINGEN <= 10);
  const sql = fs.readFileSync(path.join(ROOT, "supabase/migrations/0050_bon_scan.sql"), "utf8");
  assert.match(sql, /file_count integer not null default 0 check \(file_count between 0 and 10\)/);
  assert.equal(sql, fs.readFileSync(path.join(ROOT, "supabase/UITVOEREN_0050.sql"), "utf8"));
});

await test("proxy: alleen de exacte telefoonpaden zijn zonder sessie bereikbaar", () => {
  const p = fs.readFileSync(path.join(ROOT, "proxy.ts"), "utf8");
  const bon = new RegExp(p.match(/\/\^\\\/bon\\\/(.+?)\$\//)[0].slice(1, -1));
  const api = new RegExp(p.match(/\/\^\\\/api\\\/bon-scan\\\/(.+?)\$\//)[0].slice(1, -1));
  const t = Buffer.alloc(32, 1).toString("base64url");
  assert.ok(bon.test(`/bon/${t}`));
  assert.ok(!bon.test(`/bon/${t}/x`));
  assert.ok(!bon.test(`/bon/kort`));
  assert.ok(api.test(`/api/bon-scan/${t}/upload-url`));
  assert.ok(api.test(`/api/bon-scan/${t}/klaar`));
  assert.ok(!api.test(`/api/bon-scan/${t}/status`));
  assert.ok(!api.test(`/api/bon-scan/${t}`));
});

await test("telefoonkant: elke functie begint met het token; RLS aan op expense_scans", () => {
  const s = fs.readFileSync(path.join(ROOT, "lib/uitgaven/scan-publiek.ts"), "utf8");
  assert.match(s, /systeemClient\('bonscan'\)/);
  for (const fn of ["scanStand", "scanUploadDoel", "scanAfronden"]) {
    const body = s.slice(s.indexOf(`export async function ${fn}`));
    assert.match(body.slice(0, 400), /await (zoek|moetOpen)\(token\)/, fn);
  }
  const sql = fs.readFileSync(path.join(ROOT, "supabase/migrations/0050_bon_scan.sql"), "utf8");
  assert.match(sql, /alter table public\.expense_scans enable row level security/);
});

if (fouten) {
  console.error(`\n${fouten} test(s) mislukt`);
  process.exit(1);
}
console.log("\nAlle tests geslaagd");

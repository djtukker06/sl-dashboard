import { TekenApiFout } from '../client';

const MAX_ZIJDE = 2000;
const KLEIN_GENOEG = 1_200_000;

/** Verkleint een screenshot tot wat op papier scherp is, zodat de PDF te mailen blijft. */
async function verklein(bestand: File): Promise<Blob> {
  const beeld = await createImageBitmap(bestand).catch(() => null);
  if (!beeld) throw new TekenApiFout('Deze afbeelding kan niet worden gelezen. Gebruik JPG, PNG of WebP.', 'beeld');
  const schaal = Math.min(1, MAX_ZIJDE / Math.max(beeld.width, beeld.height));
  // Al klein en van een goed soort: ongewijzigd laten (een PNG van een site blijft dan haarscherp).
  if (schaal === 1 && bestand.size < KLEIN_GENOEG && /^image\/(png|jpeg|webp)$/.test(bestand.type)) return bestand;
  const doek = document.createElement('canvas');
  doek.width = Math.max(1, Math.round(beeld.width * schaal));
  doek.height = Math.max(1, Math.round(beeld.height * schaal));
  const ctx = doek.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, doek.width, doek.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(beeld, 0, 0, doek.width, doek.height);
  beeld.close();
  const blob = await new Promise<Blob | null>((ok) => doek.toBlob(ok, 'image/jpeg', 0.88));
  if (!blob) throw new TekenApiFout('Deze afbeelding kan niet worden verwerkt.', 'beeld');
  return blob;
}

/** Uploadt een screenshot; geeft de naam die in het document komt. */
export async function uploadBeeld(bestand: File): Promise<string> {
  const blob = await verklein(bestand);
  let res: Response;
  try {
    res = await fetch('/api/documenten/beelden', { method: 'POST', headers: { 'Content-Type': blob.type || 'application/octet-stream' }, body: blob });
  } catch {
    throw new TekenApiFout('Geen verbinding. Controleer je internet en probeer het opnieuw.', 'verbinding');
  }
  const data = (await res.json().catch(() => null)) as { naam?: string; error?: string } | null;
  if (!res.ok || !data?.naam) throw new TekenApiFout(data?.error || 'De afbeelding kon niet worden opgeslagen.', 'beeld');
  return data.naam;
}

export const beeldUrl = (naam: string): string => `/api/documenten/beelden/${naam}`;

import { logAudit } from '@/lib/audit';
import { pdfHeaders } from '@/lib/invoice/bestandsnaam';
import { documentRoute, pdfAntwoord } from '@/lib/ondertekenen/api';
import { documentPdf } from '@/lib/ondertekenen/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// GET: de PDF. Ondertekend: de bewaarde overeenkomst; die staat versleuteld in Storage en wordt
// hier ontsleuteld en tegen de sha256 gecontroleerd. Nog niet ondertekend: een PDF van hoe het
// document er nu uitziet. ?download=1 = direct opslaan.
export const GET = documentRoute(async (request, id, lid) => {
  const { pdf, naam, titel } = await documentPdf(lid, id);
  await logAudit('document_gedownload', { lid, doel: titel, details: { id } }, request);
  return pdfAntwoord(pdf, pdfHeaders(naam, new URL(request.url).searchParams.get('download') === '1'));
});

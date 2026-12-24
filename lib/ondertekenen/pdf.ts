import 'server-only';
import { getBrowser } from '@/lib/invoice/pdf';
import { veiligeBestandsnaam } from '@/lib/invoice/bestandsnaam';
import { alleKnopen } from './doc';
import { LETTERS_PDF } from './lettertypen';
import { pdfHtml, type PdfInvoer } from './pdf-html';
import { paginasUitPdf } from './pdf-paginas';

/** Rendert de PDF. JavaScript uit en geen netwerk: alles zit in de HTML. */
export async function maakPdf(invoer: Omit<PdfInvoer, 'letters' | 'paginas'>): Promise<Buffer> {
  const metOpgave = [...alleKnopen(invoer.inhoud.doc)].some((k) => k.type === 'inhoudsopgave');
  const browser = await getBrowser();
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (r) => void (r.url().startsWith('data:') || r.url() === 'about:blank' ? r.continue() : r.abort()).catch(() => {}));
    const render = async (paginas: ReadonlyMap<string, number> | null) => {
      await page.setContent(pdfHtml({ ...invoer, paginas, letters: LETTERS_PDF }), { waitUntil: 'load' });
      return Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true }));
    };
    const pdf = await render(null);
    // Met een indeling staan de paginanummers al vast.
    if (!metOpgave || invoer.inhoud.indeling) return pdf;
    // Paginanummers in de inhoudsopgave: pas bekend na de eerste keer. Ze staan op een eigen
    // plek in de regel, dus de tweede keer verschuift er niets.
    const paginas = paginasUitPdf(pdf);
    return paginas.size ? await render(paginas) : pdf;
  } finally {
    await browser.close();
  }
}

export function pdfNaam(titel: string, bedrijfsnaam: string, getekend = true): string {
  const naam = [titel, bedrijfsnaam].filter(Boolean).join(' - ');
  return veiligeBestandsnaam(getekend ? `${naam} (ondertekend)` : naam, getekend ? 'document-ondertekend' : 'document');
}

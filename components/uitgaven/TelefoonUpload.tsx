'use client';

import { useEffect, useRef, useState } from 'react';
import { bereidVoor } from '@/lib/uitgaven/client';

// De telefoonkant van "bonnetje fotograferen met de telefoon" (/bon/<token>): foto maken (of
// kiezen), eventueel nog een pagina erbij, en versturen. Elke foto gaat rechtstreeks naar
// Storage via een signed URL (zoals een gewone upload, verkleind in de browser); "klaar" maakt
// er een bonnetje van. De laptop ziet dat vanzelf en gaat verder met uitlezen en boeken.

type Foto = { sleutel: number; file: File; url: string };

async function post<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  } catch {
    throw new Error('Geen verbinding. Controleer je internet en probeer het opnieuw.');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `Er ging iets mis (${res.status}).`);
  return data as T;
}

export function TelefoonUpload({ token, max }: { token: string; max: number }) {
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [fase, setFase] = useState<'kiezen' | 'versturen' | 'klaar'>('kiezen');
  const [voortgang, setVoortgang] = useState('');
  const [fout, setFout] = useState('');
  const camera = useRef<HTMLInputElement>(null);
  const kiezer = useRef<HTMLInputElement>(null);
  const teller = useRef(0);
  const urls = useRef<string[]>([]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  function gekozen(e: React.ChangeEvent<HTMLInputElement>) {
    const lijst = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    e.target.value = '';
    if (!lijst.length) return;
    setFout('');
    const nieuw = lijst.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { sleutel: ++teller.current, file, url };
    });
    setFotos((l) => [...l, ...nieuw].slice(0, max));
  }

  async function versturen() {
    if (!fotos.length) return;
    setFase('versturen');
    setFout('');
    try {
      const bestanden: { pad: string; naam: string }[] = [];
      for (const [i, f] of fotos.entries()) {
        setVoortgang(fotos.length > 1 ? `Foto ${i + 1} van ${fotos.length} versturen…` : 'Foto versturen…');
        const { blob, type, naam } = await bereidVoor(f.file);
        const doel = await post<{ pad: string; signedUrl: string }>(`/api/bon-scan/${token}/upload-url`, { naam, type, grootte: blob.size });
        let put: Response;
        try {
          put = await fetch(doel.signedUrl, { method: 'PUT', headers: { 'Content-Type': type }, body: blob });
        } catch {
          throw new Error('Versturen mislukt: geen verbinding.');
        }
        if (!put.ok) throw new Error(put.status === 413 ? 'Deze foto is te groot.' : `Versturen mislukt (${put.status}).`);
        bestanden.push({ pad: doel.pad, naam });
      }
      setVoortgang('Afronden…');
      await post(`/api/bon-scan/${token}/klaar`, { bestanden });
      setFase('klaar');
    } catch (e) {
      setFout(e instanceof Error ? e.message : 'Versturen mislukt.');
      setFase('kiezen');
    } finally {
      setVoortgang('');
    }
  }

  if (fase === 'klaar') {
    return (
      <div className="bs-kaart" role="status">
        <svg className="bs-vink" viewBox="0 0 56 56" aria-hidden="true">
          <circle cx="28" cy="28" r="27" />
          <path d="M17 29l8 8 15-17" />
        </svg>
        <h1>Verstuurd</h1>
        <p>De foto staat op je laptop. Ga daar verder met boeken; deze pagina kun je sluiten.</p>
      </div>
    );
  }

  const bezig = fase === 'versturen';
  return (
    <div className="bs-kaart">
      <h1>Bonnetje fotograferen</h1>
      {fotos.length === 0 ? (
        <p>Leg de bon plat in goed licht en maak een foto. Een lange bon? Maak er meerdere (max. {max}).</p>
      ) : (
        <div className="bs-fotos">
          {fotos.map((f, i) => (
            <div key={f.sleutel} className="bs-foto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt={`Foto ${i + 1}`} />
              {!bezig && (
                <button type="button" aria-label={`Foto ${i + 1} weghalen`} onClick={() => setFotos((l) => l.filter((x) => x.sleutel !== f.sleutel))}>
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {fotos.length > 0 && (
        <button type="button" className="bs-knop is-primair" disabled={bezig} onClick={versturen}>
          {bezig ? voortgang || 'Versturen…' : 'Versturen naar laptop'}
        </button>
      )}
      {fotos.length < max && (
        <button type="button" className={`bs-knop${fotos.length ? '' : ' is-primair'}`} disabled={bezig} onClick={() => camera.current?.click()}>
          {fotos.length ? '+ Nog een foto' : 'Foto maken'}
        </button>
      )}
      {fotos.length === 0 && (
        <button type="button" className="bs-knop" disabled={bezig} onClick={() => kiezer.current?.click()}>
          Kies uit je foto’s
        </button>
      )}
      {fout && (
        <p className="bs-fout" role="alert">
          {fout}
        </p>
      )}
      <p className="bs-klein">Deze link werkt één keer en verloopt na 15 minuten.</p>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={gekozen} />
      <input ref={kiezer} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={gekozen} />
    </div>
  );
}

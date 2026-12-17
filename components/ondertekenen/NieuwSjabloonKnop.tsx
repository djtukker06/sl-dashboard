'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { tekenApi } from './client';

/** Maakt een kopie van het standaardsjabloon en opent die in de editor. */
export function NieuwSjabloonKnop() {
  const router = useRouter();
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  return (
    <>
      {fout && (
        <span className="de-stand" data-stand="fout" role="alert">
          {fout}
        </span>
      )}
      <button
        type="button"
        className="db-knop db-knop-primair"
        disabled={bezig}
        onClick={async () => {
          setBezig(true);
          setFout('');
          try {
            const { id } = await tekenApi<{ id: string }>('/api/documenten/sjablonen', 'POST', {});
            router.push(`/documenten/sjablonen/${id}`);
          } catch (e) {
            setFout(e instanceof Error ? e.message : 'Er ging iets mis.');
            setBezig(false);
          }
        }}
      >
        {bezig ? 'Maken…' : 'Nieuw sjabloon'}
      </button>
    </>
  );
}

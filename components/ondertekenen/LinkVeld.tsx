'use client';

import { useRef, useState } from 'react';

export function LinkVeld({ url }: { url: string }) {
  const veld = useRef<HTMLInputElement>(null);
  const [gekopieerd, setGekopieerd] = useState(false);
  async function kopieer() {
    try {
      await navigator.clipboard.writeText(url);
      setGekopieerd(true);
      setTimeout(() => setGekopieerd(false), 2500);
    } catch {
      // Geen toegang tot het klembord: selecteren, dan werkt Ctrl/Cmd+C.
      veld.current?.select();
    }
  }
  return (
    <div className="dc-link">
      <input ref={veld} className="ag-veld" readOnly value={url} aria-label="Ondertekenlink" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="db-knop" onClick={() => void kopieer()}>
        <span aria-live="polite">{gekopieerd ? 'Gekopieerd' : 'Kopiëren'}</span>
      </button>
    </div>
  );
}

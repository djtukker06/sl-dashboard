'use client';

import { Children, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';

// De keuzelijst van het dashboard, in plaats van <select>. Je gebruikt hem precies zo: met
// <option> en <optgroup> erin, en e.target.value in onChange. De lijst staat in de top layer
// (popover), dus geen paneel of dialoog knipt hem af.
//
// Toetsenbord: Enter, spatie of een pijl opent; pijlen, Home en End lopen; Enter kiest; Escape
// sluit; typen springt naar de eerste optie die zo begint (of waar het in staat).

export interface Gekozen {
  target: { value: string };
  currentTarget: { value: string };
}

interface Optie {
  waarde: string;
  label: string;
  groep: string;
  uit: boolean;
}

function tekst(n: ReactNode): string {
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(tekst).join('');
  return isValidElement<{ children?: ReactNode }>(n) ? tekst(n.props.children) : '';
}

function leesOpties(kinderen: ReactNode, groep = ''): Optie[] {
  return Children.toArray(kinderen).flatMap((k) => {
    if (!isValidElement<{ children?: ReactNode; value?: string | number; label?: string; disabled?: boolean }>(k)) return [];
    const p = k.props;
    if (k.type === 'optgroup') return leesOpties(p.children, p.label ?? '');
    if (k.type !== 'option') return leesOpties(p.children, groep);
    const label = tekst(p.children);
    return [{ waarde: String(p.value ?? label), label, groep, uit: Boolean(p.disabled) }];
  });
}

/** Zet een popover bij zijn veld: eronder, of erboven als daar meer plek is. */
export function usePopover(open: boolean, veld: RefObject<HTMLElement | null>, sluit: () => void) {
  const doos = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = doos.current;
    if (!open || !el) return;
    el.showPopover();
    const zet = () => {
      const v = veld.current?.getBoundingClientRect();
      if (!v) return;
      if (v.bottom < 0 || v.top > window.innerHeight) return sluit();
      // In een verkleind vel (zoom) telt een pixel hierbinnen niet voor een hele.
      const zoom = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom ?? 1;
      el.style.minWidth = `${v.width / zoom}px`;
      el.style.maxWidth = `${Math.min(Math.max(v.width, 420), window.innerWidth - 16) / zoom}px`;
      el.style.maxHeight = '';
      const onder = window.innerHeight - v.bottom - 12;
      const boven = v.top - 12;
      const nodig = Math.min(el.scrollHeight * zoom + 2, 340);
      const omhoog = onder < nodig && boven > onder;
      el.style.maxHeight = `${Math.min(340, omhoog ? boven : onder) / zoom}px`;
      const b = el.getBoundingClientRect();
      el.style.left = `${Math.max(8, Math.min(v.left, window.innerWidth - 8 - b.width)) / zoom}px`;
      el.style.top = `${(omhoog ? v.top - 4 - b.height : v.bottom + 4) / zoom}px`;
    };
    zet();
    const scroll = (e: Event) => !(e.target instanceof Node && el.contains(e.target)) && zet();
    const buiten = (e: PointerEvent) => {
      const doel = e.target as Node;
      const labels = [...((veld.current as HTMLButtonElement | null)?.labels ?? [])];
      if (![el, veld.current, ...labels].some((x) => x?.contains(doel))) sluit();
    };
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', zet);
    window.addEventListener('pointerdown', buiten, true);
    return () => {
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', zet);
      window.removeEventListener('pointerdown', buiten, true);
    };
  }, [open, veld, sluit]);
  return doos;
}

type KnopProps = Omit<React.ComponentPropsWithoutRef<'button'>, 'value' | 'defaultValue' | 'onChange' | 'type' | 'children' | 'name'>;

export function Kies({
  value,
  defaultValue,
  onChange,
  name,
  children,
  className = '',
  houdFocus = false,
  ...rest
}: KnopProps & {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: Gekozen) => void;
  /** Voor een gewoon formulier. */
  name?: string;
  children: ReactNode;
  /** Een klik laat de cursor waar hij is (werkbalk van een editor). */
  houdFocus?: boolean;
}) {
  const [eigen, setEigen] = useState(String(defaultValue ?? ''));
  const waarde = value === undefined ? eigen : String(value);
  const opties = useMemo(() => leesOpties(children), [children]);
  const [open, setOpen] = useState(false);
  const [actief, setActief] = useState(-1);
  const knop = useRef<HTMLButtonElement>(null);
  const sluit = useCallback(() => setOpen(false), []);
  const doos = usePopover(open, knop, sluit);
  const id = useId();
  const nu = opties.findIndex((o) => o.waarde === waarde);
  const langste = useMemo(() => opties.reduce((l, o) => (o.label.length > l.length ? o.label : l), ''), [opties]);

  function openen() {
    setActief(nu);
    setOpen(true);
  }
  function kies(i: number) {
    const o = opties[i];
    setOpen(false);
    if (!o || o.uit || o.waarde === waarde) return;
    if (value === undefined) setEigen(o.waarde);
    onChange?.({ target: { value: o.waarde }, currentTarget: { value: o.waarde } });
  }

  // De toetsen komen op het venster binnen, vóór dialogen en sneltoetsen: Escape sluit dan
  // alleen deze lijst. Zo werkt het ook als de cursor in de editor is gebleven.
  const slik = useRef(false);
  const typen = useRef({ tekst: '', op: 0 });
  const toets = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    toets.current = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Tab') return setOpen(false);
      const stap = (van: number, kant: 1 | -1) => {
        for (let i = van + kant; i >= 0 && i < opties.length; i += kant) if (!opties[i].uit) return i;
        return van;
      };
      if (e.key === 'ArrowDown') setActief((a) => stap(a, 1));
      else if (e.key === 'ArrowUp') setActief((a) => (a < 0 ? stap(opties.length, -1) : stap(a, -1)));
      else if (e.key === 'Home') setActief(stap(-1, 1));
      else if (e.key === 'End') setActief(stap(opties.length, -1));
      else if (e.key === 'Escape') setOpen(false);
      else if (e.key === 'Enter' || (e.key === ' ' && Date.now() - typen.current.op > 700)) kies(actief);
      else if (e.key.length === 1) {
        const t = typen.current;
        t.tekst = (Date.now() - t.op > 700 ? '' : t.tekst) + e.key.toLowerCase();
        t.op = Date.now();
        const zoek = (f: (l: string) => boolean) => opties.findIndex((o) => !o.uit && f(o.label.toLowerCase()));
        const begin = zoek((l) => l.startsWith(t.tekst));
        const i = begin >= 0 ? begin : zoek((l) => l.includes(t.tekst));
        if (i >= 0) setActief(i);
      } else return;
      slik.current = e.key === ' ';
      e.preventDefault();
      e.stopImmediatePropagation();
    };
  });
  useEffect(() => {
    if (!open) return;
    const neer = (e: KeyboardEvent) => toets.current(e);
    window.addEventListener('keydown', neer, true);
    return () => window.removeEventListener('keydown', neer, true);
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(`${id}-${actief}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, actief, id]);

  return (
    <>
      <button
        {...rest}
        ref={knop}
        type="button"
        role="combobox"
        className={`kies ${className}${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-lijst`}
        aria-activedescendant={open && actief >= 0 ? `${id}-${actief}` : undefined}
        onMouseDown={houdFocus ? (e) => e.preventDefault() : undefined}
        onClick={() => (open ? setOpen(false) : openen())}
        onKeyDown={(e) => {
          if (open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
          e.preventDefault();
          openen();
        }}
        onKeyUp={(e) => {
          // De spatie waarmee je koos, telt niet ook nog als klik op de knop.
          if (slik.current && e.key === ' ') e.preventDefault();
          slik.current = false;
        }}
      >
        <span className="kies-waarde" data-breed={langste}>
          {(opties[nu] ?? (value === undefined ? opties[0] : undefined))?.label || ' '}
        </span>
        <svg className="kies-pijl" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {name && <input type="hidden" name={name} value={waarde} />}
      {open && (
        // In een <label> zou een klik in de lijst ook als klik op de knop tellen.
        <div ref={doos} popover="manual" className="kies-lijst" role="listbox" id={`${id}-lijst`} aria-label={rest['aria-label']} onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.preventDefault()}>
          {opties.map((o, i) => (
            <KiesRegel key={`${i}-${o.waarde}`} optie={o} kop={o.groep !== (opties[i - 1]?.groep ?? '') ? o.groep : ''} id={`${id}-${i}`} gekozen={i === nu} actief={i === actief} wijs={() => setActief(i)} kies={() => kies(i)} />
          ))}
        </div>
      )}
    </>
  );
}

function KiesRegel({ optie: o, kop, id, gekozen, actief, wijs, kies }: { optie: Optie; kop: string; id: string; gekozen: boolean; actief: boolean; wijs: () => void; kies: () => void }) {
  return (
    <>
      {kop && (
        <div className="kies-kop" role="presentation">
          {kop}
        </div>
      )}
      <div id={id} role="option" aria-selected={gekozen} aria-disabled={o.uit || undefined} className={`kies-optie${actief ? ' is-actief' : ''}`} onMouseMove={actief || o.uit ? undefined : wijs} onClick={o.uit ? undefined : kies}>
        <span>{o.label || ' '}</span>
        {gekozen && (
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </div>
    </>
  );
}

/** Een tekstveld met suggesties eronder, in plaats van <input list> met <datalist>. Je mag ook
 *  iets anders typen. */
export function SuggestieVeld({
  suggesties,
  value,
  onChange,
  ref,
  ...rest
}: Omit<React.ComponentPropsWithoutRef<'input'>, 'value' | 'onChange' | 'list'> & {
  suggesties: readonly string[];
  value: string;
  onChange: (e: Gekozen) => void;
  ref?: RefObject<HTMLInputElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const [actief, setActief] = useState(-1);
  const eigenRef = useRef<HTMLInputElement>(null);
  const veld = ref ?? eigenRef;
  const sluit = useCallback(() => setOpen(false), []);
  const id = useId();
  const z = value.trim().toLowerCase();
  const lijst = suggesties.filter((s) => s.toLowerCase().includes(z) && s.toLowerCase() !== z).slice(0, 8);
  const toon = open && lijst.length > 0;
  const doos = usePopover(toon, veld, sluit);
  // Op het venster, vóór panelen en dialogen: Escape sluit eerst alleen de suggesties.
  useEffect(() => {
    if (!toon) return;
    const neer = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setOpen(false);
    };
    window.addEventListener('keydown', neer, true);
    return () => window.removeEventListener('keydown', neer, true);
  }, [toon]);
  const geef = (v: string) => onChange({ target: { value: v }, currentTarget: { value: v } });
  return (
    <>
      <input
        {...rest}
        ref={veld}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={toon}
        aria-controls={`${id}-lijst`}
        aria-activedescendant={toon && actief >= 0 ? `${id}-${actief}` : undefined}
        onChange={(e) => {
          geef(e.target.value);
          setActief(-1);
          setOpen(true);
        }}
        onBlur={(e) => {
          setOpen(false);
          rest.onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || (toon && e.key === 'ArrowUp')) {
            e.preventDefault();
            setOpen(true);
            setActief((a) => Math.max(0, Math.min(lijst.length - 1, a + (e.key === 'ArrowDown' ? 1 : -1))));
          } else if (toon && e.key === 'Enter' && actief >= 0) {
            e.preventDefault();
            geef(lijst[actief]);
            setOpen(false);
          } else rest.onKeyDown?.(e);
        }}
      />
      {toon && (
        <div ref={doos} popover="manual" className="kies-lijst" role="listbox" id={`${id}-lijst`} onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.preventDefault()}>
          {lijst.map((s, i) => (
            <div
              key={s}
              id={`${id}-${i}`}
              role="option"
              aria-selected={false}
              className={`kies-optie${i === actief ? ' is-actief' : ''}`}
              onMouseMove={() => setActief(i)}
              onClick={() => {
                geef(s);
                setOpen(false);
              }}
            >
              <span>{s}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

import { VEL } from '@/lib/ondertekenen/indeling';
import type { Vel } from './vellen';

/** Over het papier heen: per vel de koptekst en het paginanummer zoals in de PDF, en de ruimte
 *  tussen twee vellen. */
export function VellenLaag({ vellen, koptekst, bewerken = false }: { vellen: Vel[] | null; koptekst: string; bewerken?: boolean }) {
  if (!vellen) return null;
  return (
    <div className="ok-vellen" aria-hidden="true">
      {vellen.map((v, i) => [
        !v.voorblad && (
          <div key={`k${i}`} className="ok-vel-kop" style={{ top: v.top }}>
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/document/beeldmerk.png" alt="" />
              <span>{koptekst}</span>
            </div>
          </div>
        ),
        !v.voorblad && (
          <div key={`v${i}`} className="ok-vel-voet" style={{ top: v.top + v.hoogte - VEL.onder }}>
            <span>Studio Levant</span>
            <span>{i + 1}</span>
          </div>
        ),
        i < vellen.length - 1 && (
          <div key={`t${i}`} className="ok-vel-tussen" style={{ top: v.top + v.hoogte }}>
            {bewerken && v.zelf && 'Nieuwe pagina'}
          </div>
        )
      ])}
    </div>
  );
}

import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { kolomOntbreekt } from '@/lib/db/ontbreekt';
import { logFout, logWaarschuwing } from '@/lib/log';
import { captionSamenstellen, controleerMedia } from './kern';
import { accountsMetIds, tokenVan } from './koppeling';
import { graph } from './meta/client';
import { ingericht } from './meta/config';
import {
  fbGeplandFeedParams,
  fbGeplandFotoParams,
  fbGeplandLosseFotoParams,
  fbPlanbaar,
  fbPlanInhoud,
  fbPostId,
  MetaFout,
  type FbPlanReden
} from './meta/kern';
import { mediaVoorMeta } from './plaatsen';
import type { SocialMediaRij, SocialPostKanaalRij, SocialPostRij } from './types';

// Facebook-posts bij Meta zelf inplannen (migratie 0045).
//
// Bij elke wijziging aan een post (aanmaken, bewerken, bestanden, annuleren, "Nu plaatsen")
// trekt `planBijMeta` de stand bij Facebook gelijk met het dashboard:
//   - hoort hij bij Facebook ingepland te staan (status 'ingepland', tekst/foto/meerdere
//     foto's, 10 minuten tot 74 dagen vooruit) en staat hij er nog niet, of is de inhoud
//     veranderd: (opnieuw) inplannen bij Facebook;
//   - hoort hij er niet (meer) te staan: intrekken bij Facebook.
// De planner (plaatsen.ts) slaat kanalen met een meta_gepland_id over en bevestigt na het
// tijdstip alleen dat ze er staan. Lukt inplannen bij Meta niet, dan blijft meta_gepland_id
// leeg en plaatst de planner hem gewoon zelf: er gaat nooit iets verloren.
//
// Wat "de inhoud" is, staat in `meta_gepland_sleutel` (een hash van caption, bestanden en
// tijdstip): alleen bij een echte verandering gaat er iets naar Meta.

const POST_KOLOMMEN =
  'id,status,soort,titel,verborgen,caption,eerste_reactie,hashtags,hashtags_plek,locatie_id,locatie_naam,gebruikers_tags,collaborators,gepland_op,geplaatst_op,notities,bron,aangemaakt_door,aangemaakt_op,gewijzigd_op';
const KANAAL_KOLOMMEN = 'id,post_id,account_id,status,caption_eigen,meta_gepland_id,meta_gepland_sleutel';
const MEDIA_KOLOMMEN = 'id,post_id,volgorde,pad,type,mime,breedte,hoogte,duur_sec,alt_tekst,grootte,aangemaakt_op';

type Kanaal = Pick<SocialPostKanaalRij, 'id' | 'post_id' | 'account_id' | 'status' | 'caption_eigen' | 'meta_gepland_id' | 'meta_gepland_sleutel'>;

const REDEN_MELDING: Partial<Record<FbPlanReden, string>> = {
  te_vroeg: 'Facebook: minder dan 10 minuten vooruit, dus de planner plaatst hem zelf (binnen een minuut na het tijdstip).',
  te_laat: 'Facebook: meer dan 74 dagen vooruit. Hij wordt pas bij Facebook ingepland als je hem later nog eens opslaat; anders plaatst de planner hem.',
  soort: 'Facebook-reels kan Facebook niet zelf inplannen; de planner plaatst hem op het tijdstip.'
};

const sleutelVan = (inhoud: string) => createHash('sha256').update(inhoud).digest('hex');

/** Intrekken bij Facebook. Al weg (verwijderd in Business Suite) telt als gelukt. */
async function trekIn(token: string | null, id: string): Promise<boolean> {
  if (!token) return false;
  try {
    await graph(token, `/${id}`, { methode: 'DELETE' });
    return true;
  } catch (e) {
    if (e instanceof MetaFout && e.blijvend && e.soort !== 'opnieuw_koppelen' && e.soort !== 'geen_rechten') return true;
    logWaarschuwing('[social] intrekken bij Facebook', e instanceof MetaFout ? e.detail : e);
    return false;
  }
}

async function leesKanalen(service: SupabaseClient, postId: string): Promise<Kanaal[] | null> {
  const { data, error } = await service.from('social_post_kanalen').select(KANAAL_KOLOMMEN).eq('post_id', postId);
  if (error) {
    if (kolomOntbreekt(error)) return null; // migratie 0045 nog niet uitgevoerd: alles via de planner
    throw error;
  }
  return (data ?? []) as Kanaal[];
}

/**
 * Alles wat van deze post bij Facebook is ingepland intrekken (of alleen die kanalen). Geeft
 * de namen van de kanalen waarbij dat niet lukte; de aanroeper stopt dan (anders zou Facebook
 * een geannuleerde post toch plaatsen).
 */
export async function trekInBijMeta(service: SupabaseClient, postId: string, kanaalIds?: string[]): Promise<string[]> {
  const alle = await leesKanalen(service, postId);
  if (!alle) return [];
  const kanalen = alle.filter((k) => k.meta_gepland_id && (!kanaalIds || kanaalIds.includes(k.id)));
  if (!kanalen.length) return [];
  const accounts = await accountsMetIds(service, kanalen.map((k) => k.account_id));
  const mislukt: string[] = [];
  for (const k of kanalen) {
    const a = accounts.get(k.account_id);
    if (await trekIn(a ? tokenVan(a) : null, k.meta_gepland_id!)) {
      await service.from('social_post_kanalen').update({ meta_gepland_id: null, meta_gepland_sleutel: null }).eq('id', k.id).eq('meta_gepland_id', k.meta_gepland_id!);
    } else mislukt.push(a?.naam ?? 'Facebook');
  }
  return mislukt;
}

/** De melding als intrekken niet lukte. */
export const INTREKKEN_MISLUKT = (namen: string[]) =>
  `De post staat bij Facebook ingepland (${namen.join(', ')}) en kon daar nu niet worden ingetrokken. Probeer het zo opnieuw, of verwijder hem in Meta Business Suite.`;

/**
 * De stand bij Facebook gelijktrekken met het dashboard (zie boven). Gooit nooit: wat niet
 * lukt, wordt een waarschuwing en de planner plaatst hem dan zelf.
 */
export async function planBijMeta(service: SupabaseClient, postId: string): Promise<string[]> {
  if (!ingericht()) return [];
  const waarschuwingen: string[] = [];
  try {
    const kanalen = await leesKanalen(service, postId);
    if (!kanalen?.length) return [];
    const accounts = await accountsMetIds(service, kanalen.map((k) => k.account_id));
    const fb = kanalen.filter((k) => accounts.get(k.account_id)?.platform === 'facebook');
    if (!fb.length) return [];

    const [p, m] = await Promise.all([
      service.from('social_posts').select(POST_KOLOMMEN).eq('id', postId).maybeSingle(),
      service.from('social_media').select(MEDIA_KOLOMMEN).eq('post_id', postId).order('volgorde')
    ]);
    if (p.error || m.error) throw p.error ?? m.error;
    const post = p.data as SocialPostRij | null;
    if (!post || post.bron === 'extern') return [];
    const media = (m.data ?? []) as SocialMediaRij[];
    const nu = new Date();

    for (const kanaal of fb) {
      const account = accounts.get(kanaal.account_id)!;
      const token = account.actief ? tokenVan(account) : null;
      const ingepland = post.status === 'ingepland' && kanaal.status === 'ingepland';
      const reden = fbPlanbaar(post.soort, post.gepland_op, nu);
      const { caption } = captionSamenstellen(post, kanaal.caption_eigen);
      const gewenst =
        ingepland && reden === 'ok' && !!token && !controleerMedia(post.soort, media, ['facebook']).fouten.length && (post.soort !== 'tekst' || !!caption);
      const sleutel = gewenst ? sleutelVan(fbPlanInhoud({ soort: post.soort, caption, geplandOp: post.gepland_op!, media })) : null;

      if (kanaal.meta_gepland_id && kanaal.meta_gepland_sleutel === sleutel) continue; // niets veranderd

      // De vorige versie eerst weg.
      if (kanaal.meta_gepland_id) {
        if (!(await trekIn(token, kanaal.meta_gepland_id))) {
          waarschuwingen.push(
            `${account.naam}: de vorige versie staat nog bij Facebook ingepland en kon niet worden aangepast. Sla de post zo nog eens op, of pas hem aan in Meta Business Suite.`
          );
          continue;
        }
        await service.from('social_post_kanalen').update({ meta_gepland_id: null, meta_gepland_sleutel: null }).eq('id', kanaal.id).eq('meta_gepland_id', kanaal.meta_gepland_id);
      }

      if (!gewenst) {
        if (ingepland && REDEN_MELDING[reden]) waarschuwingen.push(REDEN_MELDING[reden]!);
        continue;
      }

      try {
        const pageId = account.page_id || account.extern_id;
        const metaMedia = await mediaVoorMeta(service, media);
        let id: string | null;
        if (post.soort === 'tekst') {
          const r = await graph<{ id?: string }>(token!, `/${pageId}/feed`, { methode: 'POST', params: fbGeplandFeedParams(caption, [], post.gepland_op!) });
          id = fbPostId(pageId, r.id);
        } else if (post.soort === 'foto') {
          const r = await graph<{ id?: string; post_id?: string }>(token!, `/${pageId}/photos`, {
            methode: 'POST',
            params: fbGeplandFotoParams(metaMedia[0], caption, post.gepland_op!)
          });
          id = fbPostId(pageId, r.post_id ?? r.id);
        } else {
          const fotoIds: string[] = [];
          for (const x of metaMedia) {
            const r = await graph<{ id?: string }>(token!, `/${pageId}/photos`, { methode: 'POST', params: fbGeplandLosseFotoParams(x) });
            if (!r.id) throw new MetaFout({ soort: 'tijdelijk', melding: 'Facebook kon een foto niet uploaden.', blijvend: false });
            fotoIds.push(r.id);
          }
          const r = await graph<{ id?: string }>(token!, `/${pageId}/feed`, { methode: 'POST', params: fbGeplandFeedParams(caption, fotoIds, post.gepland_op!) });
          id = fbPostId(pageId, r.id);
        }
        if (!id) throw new MetaFout({ soort: 'tijdelijk', melding: 'Facebook gaf geen id terug.', blijvend: false });

        // Alleen opslaan als niemand anders intussen iets heeft ingepland of de post wijzigde.
        const u = await service
          .from('social_post_kanalen')
          .update({ meta_gepland_id: id.slice(0, 100), meta_gepland_sleutel: sleutel, fout: null })
          .eq('id', kanaal.id)
          .eq('status', 'ingepland')
          .is('meta_gepland_id', null)
          .select('id')
          .maybeSingle();
        if (u.error || !u.data) {
          await trekIn(token, id);
          if (u.error) throw u.error;
        }
      } catch (e) {
        if (e instanceof MetaFout) logWaarschuwing(`[social] inplannen bij Facebook ${e.soort}`, e.detail);
        else logFout('[social] inplannen bij Facebook', e);
        const reden = e instanceof MetaFout ? ` (${e.message.replace(/\s*Het wordt zo opnieuw geprobeerd\.?/, '').replace(/\.$/, '')})` : '';
        waarschuwingen.push(`${account.naam}: inplannen bij Facebook lukte niet${reden}. De planner plaatst hem op het tijdstip.`);
      }
    }
  } catch (e) {
    logFout('[social] inplannen bij Facebook', e);
    waarschuwingen.push('Facebook: inplannen bij Meta lukte niet. De planner plaatst hem op het tijdstip.');
  }
  return waarschuwingen;
}

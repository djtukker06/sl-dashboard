import { teamlidRoute } from '@/lib/auth/team';
import { json, teamFout } from '@/lib/ondertekenen/api';
import { BEELD_MAX } from '@/lib/ondertekenen/beelden';
import { TekenFout } from '@/lib/ondertekenen/fout';
import { bewaarTeamBeeld } from '@/lib/ondertekenen/sjabloon-repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST: een screenshot voor een document of sjabloon (de bytes zelf als body) → { naam }.
// De browser verkleint hem eerst; het soort bestand bepaalt de server uit de bytes.
export const POST = teamlidRoute(
  async (request, _ctx, lid) => {
    try {
      if (Number(request.headers.get('content-length') || 0) > BEELD_MAX) throw new TekenFout(413, 'Deze afbeelding is te groot (maximaal 3 MB).');
      return json({ naam: await bewaarTeamBeeld(lid, Buffer.from(await request.arrayBuffer())) }, 201);
    } catch (e) {
      return teamFout(e);
    }
  },
  { label: 'documentbeelden' }
);

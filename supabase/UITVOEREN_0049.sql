-- ============================================================================
-- Studio Levant-backoffice — Documenten en sjablonen bewerken (migratie 0049)
-- ============================================================================
--
-- Hoort bij E-sign (0048, eerst uitvoeren). Documenten en sjablonen zijn nu te bewerken als in
-- een tekstverwerker:
--
--   onderteken_sjablonen        de sjablonen die het team heeft aangepast of zelf gemaakt. De
--                               originelen staan in de code (lib/ondertekenen/sjablonen); een rij
--                               met hetzelfde id gaat voor. Rij weg = het origineel geldt weer.
--   bucket "documentbeelden"    de screenshots in documenten en sjablonen. Privé; een bestand
--                               heet naar de sha256 van zijn inhoud, dus het controlegetal van
--                               een verstuurd document dekt ook de afbeeldingen.
--
-- De tekst van een document zelf staat al in onderteken_documenten.inhoud; bij een concept is die
-- vrij te wijzigen, na versturen niet meer (trigger uit 0048).
--
-- Toegang: als 0048. RLS aan, geen policies, alleen de server. Veilig om opnieuw uit te voeren.

create table if not exists public.onderteken_sjablonen (
  id text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  naam text not null check (char_length(naam) between 1 and 120),
  omschrijving text not null default '' check (char_length(omschrijving) <= 300),
  inhoud jsonb not null check (jsonb_typeof(inhoud) = 'object' and octet_length(inhoud::text) <= 300000),
  aangepast_door uuid references auth.users (id) on delete set null,
  aangepast_naam text check (char_length(aangepast_naam) <= 200),
  aangemaakt_op timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists onderteken_sjablonen_set_updated_at on public.onderteken_sjablonen;
create trigger onderteken_sjablonen_set_updated_at
  before update on public.onderteken_sjablonen
  for each row execute function public.set_updated_at();

alter table public.onderteken_sjablonen enable row level security;
revoke all on public.onderteken_sjablonen from anon, authenticated;
revoke truncate on public.onderteken_sjablonen from service_role;
grant select, insert, update, delete on public.onderteken_sjablonen to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentbeelden', 'documentbeelden', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

notify pgrst, 'reload schema';

-- Controle: elke regel moet "ok" zijn.
select 'tabel onderteken_sjablonen' as onderdeel,
       case when to_regclass('public.onderteken_sjablonen') is not null then 'ok' else 'ontbreekt' end as status
union all
select 'E-sign (0048) aanwezig',
       case when to_regclass('public.onderteken_documenten') is not null then 'ok' else 'voer eerst UITVOEREN_0048.sql uit' end
union all
select 'alleen de server heeft toegang',
       case when (select relrowsecurity from pg_class where oid = to_regclass('public.onderteken_sjablonen'))
             and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'onderteken_sjablonen')
             and not exists (
               select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) p
               where has_table_privilege(r, 'public.onderteken_sjablonen', p)) then 'ok' else 'open' end
union all
select 'bucket documentbeelden (privé)',
       case when exists (select 1 from storage.buckets where id = 'documentbeelden' and not public) then 'ok' else 'ontbreekt' end;

-- ============================================================================
-- Studio Levant-backoffice — Documenten maken in Bestanden (migratie 0054)
-- ============================================================================
--
-- Hoort bij E-sign (0048) en Bestanden (0024). In elke map van Bestanden kun je een document
-- maken met dezelfde editor als in E-sign. De tekst staat gewoon in onderteken_documenten; deze
-- tabel zegt in welke map van Google Drive de PDF ervan staat:
--
--   map_id           de map in Drive waarin het document is gemaakt
--   drive_file_id    de PDF (leeg zolang die er nog niet is)
--   naam             de bestandsnaam die wij gaven; heet het bestand anders, dan heeft iemand het
--                    zelf hernoemd en blijft die naam staan
--   versie           updated_at van de tekst die in de PDF staat (anders dan die van het
--                    document = de PDF loopt achter)
--   bezig_op         er wordt nu een PDF gemaakt (voorkomt twee bestanden tegelijk)
--
-- Alleen één nieuwe tabel; bestaande documenten en bestanden veranderen niet. Toegang als 0048:
-- RLS aan, geen policies, alleen de server. Veilig om opnieuw uit te voeren.

create table if not exists public.document_bestanden (
  document_id uuid primary key references public.onderteken_documenten (id) on delete cascade,
  map_id text not null check (length(map_id) between 1 and 200),
  drive_file_id text unique check (length(drive_file_id) between 1 and 200),
  naam text not null default '' check (length(naam) <= 500),
  versie timestamptz,
  bezig_op timestamptz,
  aangemaakt_op timestamptz not null default now()
);

alter table public.document_bestanden enable row level security;
revoke all on public.document_bestanden from anon, authenticated;
revoke truncate on public.document_bestanden from service_role;
grant select, insert, update, delete on public.document_bestanden to service_role;

notify pgrst, 'reload schema';

-- Controle: elke regel moet "ok" zijn.
select 'tabel document_bestanden' as onderdeel,
       case when to_regclass('public.document_bestanden') is not null then 'ok' else 'ontbreekt' end as status
union all
select 'alleen de server heeft toegang',
       case when (select relrowsecurity from pg_class where oid = to_regclass('public.document_bestanden'))
             and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'document_bestanden')
             and not exists (
               select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) p
               where has_table_privilege(r, 'public.document_bestanden', p)) then 'ok' else 'open' end;

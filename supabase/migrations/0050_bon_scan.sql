-- ============================================================================
-- Studio Levant-backoffice — Bonnetje fotograferen met de telefoon (migratie 0050)
-- ============================================================================
--
-- Op de laptop klik je "Met telefoon": er verschijnt een QR-code met een eenmalige link
-- (/bon/<token>). Op de telefoon maak je de foto('s); die komen in Storage (bucket "uitgaven")
-- en worden een gewoon bonnetje (expenses + expense_files) van degene die de link maakte. De
-- laptop vraagt elke paar seconden of de scan klaar is en gaat dan verder met uitlezen en boeken.
--
--   expense_scans   één scanlink. Alleen de SHA-256 van het token staat hier; het token zelf
--                   zit alleen in de QR-code. 15 minuten geldig, één keer te gebruiken.
--                   expense_id is het id dat het bonnetje krijgt (bewust geen foreign key: het
--                   bonnetje ontstaat pas als de telefoon "Versturen" doet).
--
-- Toegang: RLS aan. Een teamlid ziet en maakt alleen zijn eigen scans (de laptopkant); de
-- telefoonkant (zonder account) loopt via de server, na controle van het token.
-- Veilig om opnieuw uit te voeren.

create table if not exists public.expense_scans (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  expense_id uuid,
  status text not null default 'wacht' check (status in ('wacht', 'klaar', 'geannuleerd')),
  file_count integer not null default 0 check (file_count between 0 and 10),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  constraint expense_scans_geldigheid check (expires_at <= created_at + interval '1 hour')
);

create index if not exists expense_scans_door_idx on public.expense_scans (created_by, created_at desc);

alter table public.expense_scans enable row level security;

drop policy if exists "eigen scans lezen" on public.expense_scans;
create policy "eigen scans lezen"
  on public.expense_scans for select
  using (created_by = (select auth.uid()));

drop policy if exists "eigen scans maken" on public.expense_scans;
create policy "eigen scans maken"
  on public.expense_scans for insert
  with check (created_by = (select auth.uid()) and status = 'wacht' and file_count = 0 and expense_id is null);

drop policy if exists "eigen scans annuleren" on public.expense_scans;
create policy "eigen scans annuleren"
  on public.expense_scans for update
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()) and status = 'geannuleerd');

-- Oude scans opruimen gebeurt bij het maken van een nieuwe (ouder dan een dag).
drop policy if exists "eigen scans opruimen" on public.expense_scans;
create policy "eigen scans opruimen"
  on public.expense_scans for delete
  using (created_by = (select auth.uid()));

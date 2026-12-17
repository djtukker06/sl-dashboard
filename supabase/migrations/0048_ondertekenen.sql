-- ============================================================================
-- Studio Levant-backoffice — Documenten digitaal laten ondertekenen (migratie 0048)
-- ============================================================================
--
-- Module E-sign (/documenten): het team maakt een document uit een sjabloon, stuurt een
-- persoonlijke link en de ontvanger ondertekent op /ondertekenen/<token>, zonder account.
--
--   onderteken_documenten       het document. Bij versturen wordt de volledige tekst vastgelegd
--                               (inhoud + sha256); daarna is die niet meer te wijzigen. Na het
--                               ondertekenen: de handtekening en het bewijs (naam, IP-adres,
--                               apparaat, tijdstippen) VERSLEUTELD (AES-256-GCM met
--                               ONDERTEKEN_ENCRYPTION_KEY, alleen in de server-env) en het pad en
--                               de sha256 van de ondertekende PDF (die staat ook versleuteld, in
--                               de privé-bucket "ondertekend").
--   onderteken_toegang          de ondertekenlink (alleen de SHA-256 van het token, plus het
--                               token versleuteld om de link opnieuw te kunnen sturen) en de
--                               e-mailcode (alleen een HMAC, met teller en vervaltijd).
--   onderteken_gebeurtenissen   het logboek per document (verstuurd, geopend, ondertekend,
--                               gedownload, ...). Alleen toevoegen.
--
-- Toegang: RLS aan, GEEN policies en geen rechten voor anon/authenticated. Alleen de server
-- leest en schrijft: voor het team na de teamlidcontrole, voor de ontvanger na controle van
-- het geheime token (en de e-mailcode). Zoals drive_koppeling (0024) en mailboxen (0026).
--
-- De database bewaakt zelf (triggers, ook tegen de service-role):
--   - een verstuurd document heeft een vaste tekst en ontvanger;
--   - een ondertekend document is niet te wijzigen of te verwijderen;
--   - het logboek is niet te wijzigen; regels gaan alleen mee weg met een verwijderd concept
--     of ingetrokken document.
-- Veilig om opnieuw uit te voeren.

create table if not exists public.onderteken_documenten (
  id uuid primary key default gen_random_uuid(),
  sjabloon text not null check (sjabloon ~ '^[a-z0-9-]{1,60}$'),
  titel text not null check (char_length(titel) between 1 and 200),
  status text not null default 'concept' check (status in ('concept', 'verzonden', 'ondertekend', 'ingetrokken')),
  client_id uuid references public.clients (id) on delete set null,
  ontvanger_naam text not null default '' check (char_length(ontvanger_naam) <= 200),
  ontvanger_email text not null default '' check (char_length(ontvanger_email) <= 320),
  velden jsonb not null default '{}'::jsonb check (jsonb_typeof(velden) = 'object' and octet_length(velden::text) <= 20000),
  inhoud jsonb check (inhoud is null or (jsonb_typeof(inhoud) = 'object' and octet_length(inhoud::text) <= 300000)),
  inhoud_sha256 text check (inhoud_sha256 ~ '^[0-9a-f]{64}$'),
  code_vereist boolean not null default true,
  verzonden_op timestamptz,
  verloopt_op timestamptz,
  bekeken_op timestamptz,
  ondertekend_op timestamptz,
  ingetrokken_op timestamptz,
  handtekening_enc text check (handtekening_enc ~ '^v1:'),
  bewijs_enc text check (bewijs_enc ~ '^v1:'),
  sleutel_id text check (sleutel_id ~ '^[0-9a-f]{16}$'),
  pdf_pad text unique check (char_length(pdf_pad) <= 300),
  pdf_sha256 text check (pdf_sha256 ~ '^[0-9a-f]{64}$'),
  pdf_bytes integer check (pdf_bytes > 0),
  aangemaakt_door uuid references auth.users (id) on delete set null,
  aangemaakt_op timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint onderteken_verzonden_compleet check (
    status in ('concept', 'ingetrokken')
    or (inhoud is not null and inhoud_sha256 is not null and verzonden_op is not null and verloopt_op is not null)
  ),
  constraint onderteken_ondertekend_compleet check (
    (status = 'ondertekend') = (
      ondertekend_op is not null and handtekening_enc is not null and bewijs_enc is not null and sleutel_id is not null
      and pdf_pad is not null and pdf_sha256 is not null and pdf_bytes is not null
    )
  )
);

create index if not exists onderteken_documenten_lijst_idx on public.onderteken_documenten (aangemaakt_op desc);
create index if not exists onderteken_documenten_klant_idx on public.onderteken_documenten (client_id) where client_id is not null;

create table if not exists public.onderteken_toegang (
  document_id uuid primary key references public.onderteken_documenten (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_enc text not null check (token_enc ~ '^v1:'),
  -- De inbox die de uitnodiging, de code en de bevestiging verstuurt (id uit mailboxen, of 'env').
  mailbox_id text check (char_length(mailbox_id) <= 60),
  code_hash text check (code_hash ~ '^[0-9a-f]{64}$'),
  code_verloopt_op timestamptz,
  code_verzonden_op timestamptz,
  code_pogingen smallint not null default 0 check (code_pogingen >= 0),
  -- Foute codes sinds de laatste keer dat het team de link stuurde; bij te veel op slot.
  code_fouten smallint not null default 0 check (code_fouten >= 0),
  aangemaakt_op timestamptz not null default now()
);

create table if not exists public.onderteken_gebeurtenissen (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.onderteken_documenten (id) on delete cascade,
  op timestamptz not null default now(),
  soort text not null check (soort in (
    'aangemaakt', 'verzonden', 'mail_mislukt', 'herinnerd', 'link_bekeken', 'code_verstuurd', 'code_goed', 'code_fout',
    'code_geblokkeerd', 'bekeken', 'ondertekend', 'kopie_gemaild', 'gedownload', 'gedownload_ontvanger', 'ingetrokken'
  )),
  -- Teamlid (zonder foreign key: het logboek blijft staan als een account verdwijnt); leeg = de ontvanger.
  door uuid,
  door_naam text check (char_length(door_naam) <= 200)
);

create index if not exists onderteken_gebeurtenissen_idx on public.onderteken_gebeurtenissen (document_id, op);

-- ---------- bewaking ----------
create or replace function public.onderteken_documenten_bewaken()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Wat ook na ondertekenen mag veranderen: een klant of account dat wordt verwijderd.
  los constant text[] := array['client_id', 'aangemaakt_door', 'updated_at'];
  -- Wat na versturen nog mag: de voortgang (en daarna eenmalig de ondertekening).
  voortgang constant text[] := array['status', 'verloopt_op', 'bekeken_op', 'ondertekend_op', 'ingetrokken_op',
    'handtekening_enc', 'bewijs_enc', 'sleutel_id', 'pdf_pad', 'pdf_sha256', 'pdf_bytes'];
begin
  if tg_op = 'DELETE' then
    if old.status not in ('concept', 'ingetrokken') then
      raise exception 'Een verstuurd of ondertekend document is niet te verwijderen.' using errcode = '42501';
    end if;
    return old;
  end if;

  if old.status in ('ondertekend', 'ingetrokken') then
    if (to_jsonb(new) - los) is distinct from (to_jsonb(old) - los) then
      raise exception 'Een ondertekend of ingetrokken document is niet te wijzigen.' using errcode = '42501';
    end if;
  elsif old.status = 'verzonden' then
    if new.status = 'concept' or (to_jsonb(new) - los - voortgang) is distinct from (to_jsonb(old) - los - voortgang) then
      raise exception 'De tekst en ontvanger van een verstuurd document staan vast.' using errcode = '42501';
    end if;
  elsif new.status not in ('concept', 'verzonden') then
    raise exception 'Een concept moet eerst verstuurd worden.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists onderteken_documenten_bewaken on public.onderteken_documenten;
create trigger onderteken_documenten_bewaken
  before update or delete on public.onderteken_documenten
  for each row execute function public.onderteken_documenten_bewaken();

drop trigger if exists onderteken_documenten_set_updated_at on public.onderteken_documenten;
create trigger onderteken_documenten_set_updated_at
  before update on public.onderteken_documenten
  for each row execute function public.set_updated_at();

create or replace function public.onderteken_gebeurtenissen_bewaken()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Alleen meegaan met het verwijderen van het document zelf (on delete cascade).
  if tg_op = 'DELETE' and not exists (select 1 from public.onderteken_documenten d where d.id = old.document_id) then
    return old;
  end if;
  raise exception 'Het logboek van een document is niet te wijzigen.' using errcode = '42501';
end;
$$;

drop trigger if exists onderteken_gebeurtenissen_bewaken on public.onderteken_gebeurtenissen;
create trigger onderteken_gebeurtenissen_bewaken
  before update or delete on public.onderteken_gebeurtenissen
  for each row execute function public.onderteken_gebeurtenissen_bewaken();

revoke execute on function public.onderteken_documenten_bewaken() from public, anon, authenticated;
revoke execute on function public.onderteken_gebeurtenissen_bewaken() from public, anon, authenticated;

-- ---------- toegang ----------
alter table public.onderteken_documenten enable row level security;
alter table public.onderteken_toegang enable row level security;
alter table public.onderteken_gebeurtenissen enable row level security;

revoke all on public.onderteken_documenten from anon, authenticated;
revoke all on public.onderteken_toegang from anon, authenticated;
revoke all on public.onderteken_gebeurtenissen from anon, authenticated;

revoke truncate on public.onderteken_documenten from service_role;
revoke update, delete, truncate on public.onderteken_gebeurtenissen from service_role;
grant select, insert, update, delete on public.onderteken_documenten to service_role;
grant select, insert, update, delete on public.onderteken_toegang to service_role;
grant select, insert on public.onderteken_gebeurtenissen to service_role;

-- ---------- de ondertekende PDF's (versleuteld opgeslagen, daarom octet-stream) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ondertekend', 'ondertekend', false, 15728640, array['application/octet-stream'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

notify pgrst, 'reload schema';

-- Controle: elke regel moet "ok" zijn.
select 'tabellen (3)' as onderdeel,
       case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
                  and relname in ('onderteken_documenten', 'onderteken_toegang', 'onderteken_gebeurtenissen')) = 3 then 'ok' else 'ontbreekt' end as status
union all
select 'RLS aan',
       case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
                  and relname in ('onderteken_documenten', 'onderteken_toegang', 'onderteken_gebeurtenissen')) = 3 then 'ok' else 'uit' end
union all
select 'alleen de server heeft toegang',
       case when not exists (select 1 from pg_policies where schemaname = 'public' and tablename like 'onderteken\_%')
             and not exists (
               select 1 from unnest(array['onderteken_documenten', 'onderteken_toegang', 'onderteken_gebeurtenissen']) t,
                             unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) p
               where has_table_privilege(r, 'public.' || t, p)) then 'ok' else 'open' end
union all
select 'ondertekend document en logboek vergrendeld',
       case when (select count(*) from pg_trigger where tgname in ('onderteken_documenten_bewaken', 'onderteken_gebeurtenissen_bewaken')) = 2 then 'ok' else 'ontbreekt' end
union all
select 'bucket ondertekend (privé)',
       case when exists (select 1 from storage.buckets where id = 'ondertekend' and not public) then 'ok' else 'ontbreekt' end;

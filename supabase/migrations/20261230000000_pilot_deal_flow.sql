create extension if not exists vector;

alter table public.profiles
  add column if not exists organization text,
  add column if not exists is_verified_investor boolean not null default false;

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', constraint_name);
  end loop;

  alter table public.profiles
    add constraint profiles_role_check
    check (role in (
      'admin','editor','viewer','researcher','investor','fabricator',
      'library_user','public_patron','corporate_researcher',
      'verified_investor','researcher_admin'
    ));
end $$;

alter table public.platform_profiles
  add column if not exists organization text,
  add column if not exists is_verified_investor boolean not null default false;

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.platform_profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.platform_profiles drop constraint %I', constraint_name);
  end loop;

  alter table public.platform_profiles
    add constraint platform_profiles_role_check
    check (role in (
      'researcher','investor','library_user','fabricator',
      'public_patron','corporate_researcher','verified_investor','researcher_admin'
    ));
end $$;

alter table public.technology_opportunities
  add column if not exists raw_material_source text,
  add column if not exists trl_level integer,
  add column if not exists ip_status text,
  add column if not exists short_teaser text check (short_teaser is null or char_length(short_teaser) <= 300),
  add column if not exists capital_required_ngn numeric,
  add column if not exists capital_required_usd numeric,
  add column if not exists pilot_capacity text,
  add column if not exists commercial_target_capacity text,
  add column if not exists payback_period_years numeric,
  add column if not exists projected_irr_percent numeric,
  add column if not exists deal_type text,
  add column if not exists media jsonb not null default '{}'::jsonb,
  add column if not exists charts_data jsonb not null default '{}'::jsonb,
  add column if not exists pitch_deck_slides jsonb not null default '[]'::jsonb,
  add column if not exists content_embedding vector(768),
  add column if not exists institution text,
  add column if not exists patent_no text;

alter table public.technologies
  add column if not exists source_catalog_id text,
  add column if not exists raw_material_source text,
  add column if not exists short_teaser text check (short_teaser is null or char_length(short_teaser) <= 300),
  add column if not exists capital_required_ngn numeric,
  add column if not exists capital_required_usd numeric,
  add column if not exists pilot_capacity text,
  add column if not exists commercial_target_capacity text,
  add column if not exists payback_period_years numeric,
  add column if not exists projected_irr_percent numeric,
  add column if not exists deal_type text,
  add column if not exists media jsonb not null default '{}'::jsonb,
  add column if not exists charts_data jsonb not null default '{}'::jsonb,
  add column if not exists pitch_deck_slides jsonb not null default '[]'::jsonb,
  add column if not exists content_embedding vector(768);

create unique index if not exists technologies_source_catalog_id_uidx
  on public.technologies(source_catalog_id)
  where source_catalog_id is not null;
create index if not exists technology_opportunities_sector_trl_idx
  on public.technology_opportunities(sector, trl);

create table if not exists public.investor_sdi_mandates (
  id uuid primary key default gen_random_uuid(),
  investor_id uuid not null references auth.users(id) on delete cascade,
  target_sectors text[] not null default '{}',
  min_trl integer check (min_trl between 1 and 9),
  max_trl integer check (max_trl between 1 and 9),
  min_ticket_usd numeric,
  max_ticket_usd numeric,
  preferred_ip_status text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (min_trl is null or max_trl is null or min_trl <= max_trl)
);

create table if not exists public.nda_agreements (
  id uuid primary key default gen_random_uuid(),
  investor_id uuid not null references auth.users(id) on delete cascade,
  investor_name text,
  organization text,
  research_output_id uuid not null,
  signed_at timestamptz not null default now(),
  ip_address inet,
  document_hash text not null,
  unique (investor_id, research_output_id)
);

create table if not exists public.data_room_files (
  id uuid primary key default gen_random_uuid(),
  research_output_id uuid not null,
  category text not null check (category in ('engineering_cad','lab_reports','patent_ip','financial_models')),
  file_name text not null,
  file_size bigint check (file_size is null or file_size >= 0),
  version integer not null default 1,
  storage_path text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  research_output_id uuid not null,
  title text not null,
  caption text,
  media_type text not null check (media_type in (
    'cover_photo','gallery_photo','output_sample_photo','teaser_video','nda_demo_video'
  )),
  provider text not null check (provider in ('youtube','cloudflare_stream','mux','supabase')),
  playback_id text,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  requires_nda boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.site_visits (
  id uuid primary key default gen_random_uuid(),
  investor_id uuid not null references auth.users(id) on delete cascade,
  research_output_id uuid not null,
  preferred_date date not null,
  status text not null default 'pending' check (status in ('pending','confirmed')),
  created_at timestamptz not null default now()
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'nda-data-rooms',
  'nda-data-rooms',
  false,
  52428800,
  array['application/pdf','application/zip','application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'image/jpeg','image/png','model/3mf','model/gltf-binary','model/gltf+json']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.is_platform_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin','editor','researcher_admin'))
    or exists (select 1 from public.platform_profiles pp where pp.user_id = auth.uid() and pp.role in ('researcher_admin','corporate_researcher'));
$$;

create or replace function public.sign_nda_agreement(
  p_research_output_id uuid,
  p_investor_name text,
  p_organization text,
  p_document_hash text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  agreement_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authenticated investor access required';
  end if;
  if coalesce(btrim(p_investor_name),'') = '' or coalesce(btrim(p_document_hash),'') = '' then
    raise exception 'Investor identity and document hash are required';
  end if;

  insert into public.nda_agreements (
    investor_id, investor_name, organization, research_output_id, ip_address, document_hash
  )
  values (
    auth.uid(), btrim(p_investor_name), nullif(btrim(p_organization),''),
    p_research_output_id, inet_client_addr(), p_document_hash
  )
  on conflict (investor_id, research_output_id) do update
  set investor_name = excluded.investor_name,
      organization = excluded.organization,
      signed_at = now(),
      ip_address = excluded.ip_address,
      document_hash = excluded.document_hash
  returning id into agreement_id;
  return agreement_id;
end;
$$;

revoke all on function public.sign_nda_agreement(uuid,text,text,text) from public, anon;
grant execute on function public.sign_nda_agreement(uuid,text,text,text) to authenticated, service_role;

alter table public.investor_sdi_mandates enable row level security;
alter table public.nda_agreements enable row level security;
alter table public.data_room_files enable row level security;
alter table public.media_assets enable row level security;
alter table public.site_visits enable row level security;

drop policy if exists "Investor manages own SDI mandate" on public.investor_sdi_mandates;
create policy "Investor manages own SDI mandate"
  on public.investor_sdi_mandates for all to authenticated
  using (auth.uid() = investor_id)
  with check (auth.uid() = investor_id);

drop policy if exists "Investor reads own NDA" on public.nda_agreements;
create policy "Investor reads own NDA"
  on public.nda_agreements for select to authenticated
  using (auth.uid() = investor_id);

drop policy if exists "Staff reads NDA records" on public.nda_agreements;
create policy "Staff reads NDA records"
  on public.nda_agreements for select to authenticated
  using (public.is_platform_staff());

drop policy if exists "Investor reads signed data room files" on public.data_room_files;
create policy "Investor reads signed data room files"
  on public.data_room_files for select to authenticated
  using (
    exists (
      select 1
      from public.nda_agreements nda
      where nda.investor_id = auth.uid()
        and nda.research_output_id = data_room_files.research_output_id
    )
    or public.is_platform_staff()
  );

drop policy if exists "Staff manages data room files" on public.data_room_files;
create policy "Staff manages data room files"
  on public.data_room_files for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

drop policy if exists "Public reads public media assets" on public.media_assets;
create policy "Public reads public media assets"
  on public.media_assets for select
  using (requires_nda = false);

drop policy if exists "Investor reads signed NDA media" on public.media_assets;
create policy "Investor reads signed NDA media"
  on public.media_assets for select to authenticated
  using (
    exists (
      select 1
      from public.nda_agreements nda
      where nda.investor_id = auth.uid()
        and nda.research_output_id = media_assets.research_output_id
    )
    or public.is_platform_staff()
  );

drop policy if exists "Staff manages media assets" on public.media_assets;
create policy "Staff manages media assets"
  on public.media_assets for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

drop policy if exists "Investor manages own site visits" on public.site_visits;
create policy "Investor manages own site visits"
  on public.site_visits for all to authenticated
  using (auth.uid() = investor_id)
  with check (auth.uid() = investor_id);

drop policy if exists "Staff reads all site visits" on public.site_visits;
create policy "Staff reads all site visits"
  on public.site_visits for select to authenticated
  using (public.is_platform_staff());

drop policy if exists "Private NDA room objects" on storage.objects;
create policy "Private NDA room objects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'nda-data-rooms'
    and (
      public.is_platform_staff()
      or exists (
        select 1
        from public.nda_agreements nda
        join public.data_room_files drf
          on drf.research_output_id = nda.research_output_id
        where nda.investor_id = auth.uid()
          and drf.storage_path = storage.objects.name
      )
    )
  );

drop policy if exists "Staff upload NDA room objects" on storage.objects;
create policy "Staff upload NDA room objects"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'nda-data-rooms' and public.is_platform_staff());

drop policy if exists "Staff update NDA room objects" on storage.objects;
create policy "Staff update NDA room objects"
  on storage.objects for update to authenticated
  using (bucket_id = 'nda-data-rooms' and public.is_platform_staff())
  with check (bucket_id = 'nda-data-rooms' and public.is_platform_staff());

drop policy if exists "Staff delete NDA room objects" on storage.objects;
create policy "Staff delete NDA room objects"
  on storage.objects for delete to authenticated
  using (bucket_id = 'nda-data-rooms' and public.is_platform_staff());

grant select on public.investor_sdi_mandates to authenticated;
grant insert, update, delete on public.investor_sdi_mandates to authenticated;
grant select on public.nda_agreements to authenticated;
grant select on public.data_room_files to authenticated;
grant select on public.media_assets to anon, authenticated;
grant insert, update, delete on public.data_room_files, public.media_assets to service_role;
grant select, insert, update, delete on public.site_visits to authenticated;

create or replace function public.queue_approved_pilot_notifications()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and new.verification_status in ('Verified','Published')
     and coalesce(old.verification_status,'') is distinct from new.verification_status
  then
    insert into public.notifications_feed (
      user_id, portal_role, technology_id, match_score, match_reason, channel_status
    )
    select
      prefs.user_id,
      prefs.portal_role,
      new.id,
      75,
      'New approved RMRDC pilot technology matches your active sector preferences.',
      '{"in_app":"created","email":"pending","whatsapp":"not_requested"}'::jsonb
    from public.user_preferences prefs
    where prefs.portal_role in ('investor','fabricator')
      and (
        coalesce(cardinality(prefs.sectors), 0) = 0
        or new.sector is null
        or new.sector = any(prefs.sectors)
      )
    on conflict (user_id, portal_role, technology_id) do update
    set match_reason = excluded.match_reason,
        channel_status = case
          when notifications_feed.channel_status->>'email' = 'sent'
            then notifications_feed.channel_status
          else excluded.channel_status
        end,
        created_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists queue_approved_pilot_notifications on public.technologies;
create trigger queue_approved_pilot_notifications
  after update of verification_status on public.technologies
  for each row execute function public.queue_approved_pilot_notifications();

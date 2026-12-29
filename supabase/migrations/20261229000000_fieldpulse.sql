-- FieldPulse AI: tables, access rules, audio storage and admin actions.
-- Meant for a NEW Supabase project. If a project already has these tables,
-- compare first (npx supabase db pull): older policies are not removed here.

-- People ---------------------------------------------------------------------
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role text not null default 'pending' check (role in ('pending', 'surveyor', 'admin')),
  created_at timestamptz not null default now()
);

-- Everyone who signs up starts as "pending" until an admin approves them.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_roles (user_id, full_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), new.email))
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.has_role(p_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles where user_id = (select auth.uid()) and role = p_role
  );
$$;

-- Interviews -----------------------------------------------------------------
create table if not exists public.interviews (
  id uuid primary key,
  surveyor_id uuid not null references auth.users (id) on delete restrict,
  district text not null check (length(trim(district)) between 1 and 120),
  mandal text not null check (length(trim(mandal)) between 1 and 120),
  village text not null check (length(trim(village)) between 1 and 120),
  duration_seconds integer not null check (duration_seconds >= 1),
  recorded_at timestamptz,
  created_at timestamptz not null default now(),
  consent_given boolean not null check (consent_given),
  ai_consent_given boolean not null default false,
  is_test_record boolean not null default false,
  audio_path text not null,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  gps_accuracy double precision check (gps_accuracy >= 0),
  audio_hash text,
  ai_processing_approved boolean not null default false,
  transcription_status text not null default 'pending'
    check (transcription_status in ('pending', 'processing', 'completed', 'failed')),
  transcription_started_at timestamptz,
  transcript text,
  verified_transcript text,
  transcript_verified boolean not null default false,
  transcript_verified_at timestamptz,
  transcript_verified_by uuid references auth.users (id) on delete set null
);

create index if not exists interviews_surveyor_idx on public.interviews (surveyor_id, created_at desc);
create index if not exists interviews_created_idx on public.interviews (created_at desc, id);
create index if not exists interviews_place_idx on public.interviews (district, mandal, village);
create index if not exists interviews_hash_idx on public.interviews (audio_hash) where audio_hash is not null;

-- Access rules ---------------------------------------------------------------
alter table public.user_roles enable row level security;
alter table public.interviews enable row level security;

revoke all on public.user_roles, public.interviews from anon, authenticated;
grant select on public.user_roles, public.interviews to authenticated;
-- Surveyors can only fill in these columns. Approval, transcripts and
-- fingerprints are set by the functions below or by the server.
grant insert (
  id, surveyor_id, district, mandal, village, duration_seconds, recorded_at,
  consent_given, ai_consent_given, is_test_record, audio_path,
  latitude, longitude, gps_accuracy
) on public.interviews to authenticated;
grant all on public.user_roles, public.interviews to service_role;

drop policy if exists "read own role or all as admin" on public.user_roles;
create policy "read own role or all as admin" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_role('admin')));

drop policy if exists "read own interviews or all as admin" on public.interviews;
create policy "read own interviews or all as admin" on public.interviews
  for select to authenticated
  using (surveyor_id = (select auth.uid()) or (select public.has_role('admin')));

drop policy if exists "surveyors add own interviews" on public.interviews;
create policy "surveyors add own interviews" on public.interviews
  for insert to authenticated
  with check (
    surveyor_id = (select auth.uid())
    and (select public.has_role('surveyor'))
    and audio_path like (select auth.uid())::text || '/' || id::text || '.%'
  );

-- Audio files (private bucket, one folder per surveyor) ------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('interview-audio', 'interview-audio', false, 52428800, array['audio/*'])
on conflict (id) do nothing;

drop policy if exists "surveyors upload own audio" on storage.objects;
create policy "surveyors upload own audio" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'interview-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.has_role('surveyor'))
  );

drop policy if exists "read own audio or all as admin" on storage.objects;
create policy "read own audio or all as admin" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'interview-audio'
    and ((storage.foldername(name))[1] = (select auth.uid())::text
         or (select public.has_role('admin')))
  );

-- Admin actions --------------------------------------------------------------
create or replace function public.approve_ai_interview(p_interview_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('admin') then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  update public.interviews set ai_processing_approved = true
   where id = p_interview_id and consent_given and ai_consent_given and is_test_record;
  if not found then
    raise exception 'Only test interviews with AI consent can be approved';
  end if;
  return true;
end $$;

create or replace function public.verify_interview_transcript(p_interview_id uuid, p_verified_transcript text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('admin') then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if coalesce(trim(p_verified_transcript), '') = '' then
    raise exception 'Transcript cannot be empty';
  end if;
  update public.interviews
     set verified_transcript = trim(p_verified_transcript),
         transcript_verified = true,
         transcript_verified_at = now(),
         transcript_verified_by = (select auth.uid())
   where id = p_interview_id and transcription_status = 'completed';
  if not found then
    raise exception 'This interview has no completed transcript';
  end if;
  return true;
end $$;

create or replace function public.set_user_role(p_user_id uuid, p_role text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('admin') then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'You cannot change your own role';
  end if;
  update public.user_roles set role = p_role where user_id = p_user_id;
  if not found then
    raise exception 'User not found';
  end if;
  return true;
end $$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.has_role(text),
  public.approve_ai_interview(uuid),
  public.verify_interview_transcript(uuid, text),
  public.set_user_role(uuid, text) from public, anon;
grant execute on function public.has_role(text),
  public.approve_ai_interview(uuid),
  public.verify_interview_transcript(uuid, text),
  public.set_user_role(uuid, text) to authenticated;

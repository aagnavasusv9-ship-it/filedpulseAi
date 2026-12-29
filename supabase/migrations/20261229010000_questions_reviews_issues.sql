-- Adds the question list, interview reviews and AI issue detection.
-- Only adds things: existing interviews and rules are left as they are.

create or replace function public.has_role(p_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles where user_id = (select auth.uid()) and role = p_role
  );
$$;

-- Questions surveyors see while recording --------------------------------------
create table if not exists public.questions (
  position integer primary key check (position between 1 and 50),
  text_en text not null check (length(trim(text_en)) between 1 and 300),
  text_te text check (length(text_te) <= 300)
);
alter table public.questions enable row level security;
revoke all on public.questions from anon, authenticated;
grant select on public.questions to authenticated;
grant all on public.questions to service_role;

drop policy if exists "approved people read questions" on public.questions;
create policy "approved people read questions" on public.questions
  for select to authenticated
  using ((select public.has_role('surveyor')) or (select public.has_role('admin')));

-- New interview fields -----------------------------------------------------------
alter table public.interviews
  add column if not exists transcription_started_at timestamptz,
  -- [{ "q": question text, "at": seconds into the recording }]
  add column if not exists question_marks jsonb not null default '[]'
    check (jsonb_typeof(question_marks) = 'array' and jsonb_array_length(question_marks) <= 100
           and length(question_marks::text) <= 50000),
  add column if not exists review_status text not null default 'new'
    check (review_status in ('new', 'accepted', 'rejected')),
  add column if not exists review_note text check (length(review_note) <= 500),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references auth.users (id) on delete set null,
  -- { "summary": text, "issues": [{ "topic", "detail", "urgent" }] }
  add column if not exists analysis jsonb;

grant insert (question_marks) on public.interviews to authenticated;

-- A corrected transcript makes the old analysis wrong, so drop it.
create or replace function public.clear_old_analysis()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.analysis := null;
  return new;
end $$;
drop trigger if exists clear_old_analysis on public.interviews;
create trigger clear_old_analysis before update on public.interviews
  for each row when (old.verified_transcript is distinct from new.verified_transcript)
  execute function public.clear_old_analysis();

-- Admin actions ------------------------------------------------------------------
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

create or replace function public.review_interview(p_interview_id uuid, p_status text, p_note text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('admin') then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_status = 'rejected' and coalesce(trim(p_note), '') = '' then
    raise exception 'Give a reason, so the surveyor knows what to fix';
  end if;
  update public.interviews
     set review_status = p_status,
         review_note = nullif(trim(p_note), ''),
         reviewed_at = now(),
         reviewed_by = (select auth.uid())
   where id = p_interview_id;
  if not found then
    raise exception 'Interview not found';
  end if;
  return true;
end $$;

-- Replaces the whole list in one step. Past interviews keep their own copy.
create or replace function public.save_questions(p_questions jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('admin') then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  delete from public.questions where true;
  insert into public.questions (position, text_en, text_te)
  select n, trim(q ->> 'text_en'), nullif(trim(q ->> 'text_te'), '')
    from jsonb_array_elements(p_questions) with ordinality as list (q, n);
  return true;
end $$;

revoke execute on function public.has_role(text), public.set_user_role(uuid, text),
  public.review_interview(uuid, text, text), public.save_questions(jsonb),
  public.clear_old_analysis() from public, anon;
grant execute on function public.has_role(text), public.set_user_role(uuid, text),
  public.review_interview(uuid, text, text), public.save_questions(jsonb) to authenticated;

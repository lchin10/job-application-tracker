-- Interview process tracking: hand-entered steps (interviews / assessments) per
-- job, plus an optional "on hold until" date. Existing RLS policies cover both.
-- Run once in the Supabase SQL Editor.

alter table public.jobs
  add column if not exists interview_steps jsonb not null default '[]'::jsonb,
  add column if not exists on_hold_until date;

alter table public.jobs drop constraint if exists jobs_interview_steps_array;
alter table public.jobs add constraint jobs_interview_steps_array
  check (jsonb_typeof(interview_steps) = 'array' and jsonb_array_length(interview_steps) <= 30);

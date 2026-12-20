-- Run this once inside your FREE Supabase project (SQL Editor -> New Query -> Run)
-- Gives you real Email/Password Auth, unlimited multi-map profiles, and public share links!

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null default 'نقشه جدید',
  data jsonb not null,
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.projects enable row level security;

-- Users can read, create, update, and delete their own projects
create policy "Users manage own projects"
  on public.projects
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Anyone with the share link can view projects marked is_public = true
create policy "Public shared projects are readable"
  on public.projects
  for select
  using (is_public = true);

-- Free Concierge Real Render Requests Queue
create table if not exists public.render_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  contact text not null,
  plan_name text,
  note text,
  share_url text not null,
  status text not null default 'pending',
  result_url text,
  created_at timestamptz not null default now()
);

alter table public.render_requests enable row level security;

create policy "Anyone can submit a free render request"
  on public.render_requests
  for insert
  with check (true);

create policy "Users can view their own render requests"
  on public.render_requests
  for select
  using (auth.uid() = user_id);

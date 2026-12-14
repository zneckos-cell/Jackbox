create table public.profiles (
  account_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nickname text check (
    char_length(nickname) between 1 and 32
    and nickname !~ '(^[[:space:]]|[[:space:]]$|[[:cntrl:]<>])'
  ),
  visibility text not null default 'private' check (visibility = 'private'),
  created_at timestamptz not null default now()
);

create table public.user_preferences (
  account_id uuid primary key default auth.uid() references public.profiles(account_id) on delete cascade,
  locale text not null default 'sv' check (locale in ('sv', 'en')),
  sound boolean not null default true,
  drawing_mode text not null default 'simple' check (drawing_mode in ('simple', 'advanced')),
  updated_at timestamptz not null default now()
);

create function public.touch_user_preferences()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;

revoke all on function public.touch_user_preferences() from public, anon, authenticated;
create trigger touch_user_preferences before update on public.user_preferences
  for each row execute function public.touch_user_preferences();

alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;

-- Remove inherited deployment defaults before adding narrow column grants.
revoke all on public.profiles, public.user_preferences from public, anon, authenticated;
grant select (account_id, nickname, visibility, created_at), insert (nickname), update (nickname)
  on public.profiles to authenticated;
grant select (account_id, locale, sound, drawing_mode, updated_at),
  insert (locale, sound, drawing_mode), update (locale, sound, drawing_mode)
  on public.user_preferences to authenticated;

-- An anonymous Supabase Auth user also has the authenticated role.
-- Only a boolean false claim permits permanent account access.
create policy profiles_read on public.profiles for select to authenticated
  using (account_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb);
create policy profiles_create on public.profiles for insert to authenticated
  with check (account_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb);
create policy profiles_edit on public.profiles for update to authenticated
  using (account_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb)
  with check (account_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb);

create policy user_preferences_read on public.user_preferences for select to authenticated
  using (account_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb);
create policy user_preferences_create on public.user_preferences for insert to authenticated
  with check (account_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb);
create policy user_preferences_edit on public.user_preferences for update to authenticated
  using (account_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb)
  with check (account_id = (select auth.uid()) and (select auth.jwt() -> 'is_anonymous') = 'false'::jsonb);

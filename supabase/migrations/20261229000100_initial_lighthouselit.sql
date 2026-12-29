create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 3 and 120),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','staff')),
  created_at timestamptz not null default now(),
  primary key (organization_id,user_id)
);

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  invited_by uuid not null references auth.users(id),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.pipeline_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  title text not null check (char_length(trim(title)) between 3 and 120),
  status text not null default 'watching' check (status in ('watching','preparing','submitted','closed')),
  deadline date,
  notes text not null default '' check (char_length(notes) <= 1600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pipeline_no_ssn check (notes !~ '\\m[0-9]{3}-[0-9]{2}-[0-9]{4}\\M')
);

create index if not exists memberships_user_idx on public.memberships(user_id,organization_id);
create index if not exists invitations_org_email_idx on public.invitations(organization_id,lower(email),expires_at);
create index if not exists pipeline_org_updated_idx on public.pipeline_items(organization_id,updated_at desc);

-- Authorization helpers live outside exposed schemas. SECURITY DEFINER avoids
-- recursive membership-table RLS evaluation; every helper binds access to auth.uid().
create or replace function private.is_org_member(target_org uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.memberships m
    where m.organization_id = target_org and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_org_admin(target_org uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.memberships m
    where m.organization_id = target_org
      and m.user_id = (select auth.uid())
      and m.role in ('owner','admin')
  );
$$;

create or replace function private.is_platform_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt())->'app_metadata'->>'platform_role' = 'platform_admin', false);
$$;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles(id,email,display_name)
  values(new.id,coalesce(new.email,''),coalesce(new.raw_user_meta_data->>'full_name',''))
  on conflict (id) do update
    set email = excluded.email, updated_at = now();
  return new;
end;
$$;

create or replace function public.add_organization_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.memberships(organization_id,user_id,role)
  values(new.id,new.created_by,'owner');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

drop trigger if exists organization_owner_membership on public.organizations;
create trigger organization_owner_membership after insert on public.organizations
for each row execute function public.add_organization_owner();

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
for each row execute function private.set_updated_at();

drop trigger if exists pipeline_items_updated_at on public.pipeline_items;
create trigger pipeline_items_updated_at before update on public.pipeline_items
for each row execute function private.set_updated_at();

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.pipeline_items enable row level security;

drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles
for select to authenticated using (id = (select auth.uid()));

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

drop policy if exists organizations_select_member on public.organizations;
create policy organizations_select_member on public.organizations
for select to authenticated using (private.is_org_member(id));

drop policy if exists organizations_insert_platform_admin on public.organizations;
create policy organizations_insert_platform_admin on public.organizations
for insert to authenticated
with check (created_by = (select auth.uid()) and private.is_platform_admin());

drop policy if exists memberships_select_self_or_admin on public.memberships;
create policy memberships_select_self_or_admin on public.memberships
for select to authenticated
using (user_id = (select auth.uid()) or private.is_org_admin(organization_id));

-- Invitation records and token hashes are server-only. Edge Functions use the
-- service role after validating the caller's JWT, role, email, expiry and token.
-- No authenticated/anon policy or table grant is intentionally created.

drop policy if exists pipeline_select_member on public.pipeline_items;
create policy pipeline_select_member on public.pipeline_items
for select to authenticated using (private.is_org_member(organization_id));

drop policy if exists pipeline_insert_member on public.pipeline_items;
create policy pipeline_insert_member on public.pipeline_items
for insert to authenticated
with check (private.is_org_member(organization_id) and created_by = (select auth.uid()));

drop policy if exists pipeline_update_member on public.pipeline_items;
create policy pipeline_update_member on public.pipeline_items
for update to authenticated
using (private.is_org_member(organization_id))
with check (private.is_org_member(organization_id));

drop policy if exists pipeline_delete_admin on public.pipeline_items;
create policy pipeline_delete_admin on public.pipeline_items
for delete to authenticated using (private.is_org_admin(organization_id));

grant select, update(display_name) on public.profiles to authenticated;
grant select, insert on public.organizations to authenticated;
grant select on public.memberships to authenticated;
grant select, insert, update(title,status,deadline,notes), delete on public.pipeline_items to authenticated;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.is_org_admin(uuid) to authenticated;
grant execute on function private.is_platform_admin() to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.add_organization_owner() from public, anon, authenticated;
revoke all on function private.set_updated_at() from public, anon, authenticated;
revoke all on table public.invitations from public, anon, authenticated;

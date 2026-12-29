create extension if not exists pgcrypto;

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
  constraint pipeline_no_ssn check (notes !~ '\m[0-9]{3}-[0-9]{2}-[0-9]{4}\M')
);

create index if not exists memberships_user_idx on public.memberships(user_id,organization_id);
create index if not exists invitations_org_email_idx on public.invitations(organization_id,lower(email),expires_at);
create index if not exists pipeline_org_updated_idx on public.pipeline_items(organization_id,updated_at desc);

create or replace function public.is_org_member(target_org uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = target_org and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_org_admin(target_org uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = target_org
      and m.user_id = (select auth.uid())
      and m.role in ('owner','admin')
  );
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles(id,email,display_name)
  values(new.id,coalesce(new.email,''),coalesce(new.raw_user_meta_data->>'full_name',''))
  on conflict (id) do update set email=excluded.email, updated_at=now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.add_organization_owner()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.memberships(organization_id,user_id,role)
  values(new.id,new.created_by,'owner');
  return new;
end;
$$;
drop trigger if exists organization_owner_membership on public.organizations;
create trigger organization_owner_membership after insert on public.organizations
for each row execute function public.add_organization_owner();

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.pipeline_items enable row level security;

drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles for select to authenticated using (id=(select auth.uid()));
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));

drop policy if exists organizations_select_member on public.organizations;
create policy organizations_select_member on public.organizations for select to authenticated using (public.is_org_member(id));
drop policy if exists organizations_insert_creator on public.organizations;
create policy organizations_insert_creator on public.organizations for insert to authenticated with check (created_by=(select auth.uid()));

drop policy if exists memberships_select_org on public.memberships;
create policy memberships_select_org on public.memberships for select to authenticated using (user_id=(select auth.uid()) or public.is_org_admin(organization_id));

drop policy if exists invitations_select_admin on public.invitations;
create policy invitations_select_admin on public.invitations for select to authenticated using (public.is_org_admin(organization_id));
drop policy if exists invitations_insert_admin on public.invitations;
create policy invitations_insert_admin on public.invitations for insert to authenticated with check (public.is_org_admin(organization_id) and invited_by=(select auth.uid()));
drop policy if exists invitations_update_admin on public.invitations;
create policy invitations_update_admin on public.invitations for update to authenticated using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));

drop policy if exists pipeline_select_member on public.pipeline_items;
create policy pipeline_select_member on public.pipeline_items for select to authenticated using (public.is_org_member(organization_id));
drop policy if exists pipeline_insert_member on public.pipeline_items;
create policy pipeline_insert_member on public.pipeline_items for insert to authenticated with check (public.is_org_member(organization_id) and created_by=(select auth.uid()));
drop policy if exists pipeline_update_member on public.pipeline_items;
create policy pipeline_update_member on public.pipeline_items for update to authenticated using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));
drop policy if exists pipeline_delete_admin on public.pipeline_items;
create policy pipeline_delete_admin on public.pipeline_items for delete to authenticated using (public.is_org_admin(organization_id));

grant select, update on public.profiles to authenticated;
grant select, insert on public.organizations to authenticated;
grant select on public.memberships to authenticated;
grant select, insert, update on public.invitations to authenticated;
grant select, insert, update, delete on public.pipeline_items to authenticated;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.is_org_admin(uuid) to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.add_organization_owner() from public, anon, authenticated;

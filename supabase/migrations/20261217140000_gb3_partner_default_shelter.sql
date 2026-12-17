-- GB-3 (#695): a Pawtner's default shelter or rescue, and the shelter link on an offer.
-- Owner decision (chat, 2026-12-17): replaces GB 4A "no default" for the picker only.
-- The default is a pre-selection the Pawtner confirms on each offer; it creates no
-- pledge by itself. Recipients must still be authorized in writing (4A rule kept,
-- private.giveback_recipient_is_authorized). Additive: one table, two RPC pairs,
-- and public_offer_giveback gains the recipient's public listing id.

-- 1. One default per Pawtner organization. No direct client writes.
create table public.partner_giving_preferences (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  default_donation_recipient_id uuid references public.donation_recipients(id) on delete set null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
create index partner_giving_preferences_recipient_idx
  on public.partner_giving_preferences(default_donation_recipient_id);
create index partner_giving_preferences_updated_by_idx
  on public.partner_giving_preferences(updated_by);
alter table public.partner_giving_preferences enable row level security;
revoke all on public.partner_giving_preferences from anon;
revoke insert,update,delete on public.partner_giving_preferences from authenticated;
grant select on public.partner_giving_preferences to authenticated;
create policy partner_giving_preferences_member_read on public.partner_giving_preferences
  for select to authenticated
  using (private.is_platform_admin()
    or private.can_manage_org(organization_id,array['owner','administrator','publisher','member']));

-- 2. Set or clear the default (owner or administrator of an active Pawtner).
create or replace function private.set_partner_default_recipient(p_organization_id uuid,p_recipient_id uuid)
returns uuid
language plpgsql security definer set search_path='' as $$
declare
  org public.organizations;
begin
  if not private.can_manage_org(p_organization_id,array['owner','administrator']) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  select * into org from public.organizations where id=p_organization_id;
  if org.id is null or org.status<>'active' or org.organization_type_code in ('shelter','rescue') then
    raise exception 'An active Pawtner organization is required';
  end if;
  if p_recipient_id is not null and not private.giveback_recipient_is_authorized(p_recipient_id) then
    raise exception 'Recipient has not authorized give-back gifts' using errcode='42501';
  end if;
  insert into public.partner_giving_preferences(organization_id,default_donation_recipient_id,updated_by,updated_at)
  values(p_organization_id,p_recipient_id,auth.uid(),now())
  on conflict(organization_id) do update
    set default_donation_recipient_id=excluded.default_donation_recipient_id,
        updated_by=excluded.updated_by,updated_at=excluded.updated_at;
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'partner_giving_preferences.set_default','organization',p_organization_id,'success',
    jsonb_build_object('donation_recipient_id',p_recipient_id));
  return p_recipient_id;
end $$;
revoke all on function private.set_partner_default_recipient(uuid,uuid) from public,anon;
grant execute on function private.set_partner_default_recipient(uuid,uuid) to authenticated;
create function public.set_partner_default_recipient(p_organization_id uuid,p_recipient_id uuid)
returns uuid
language sql security invoker set search_path='' as $$
  select private.set_partner_default_recipient(p_organization_id,p_recipient_id)
$$;
revoke all on function public.set_partner_default_recipient(uuid,uuid) from public,anon;
grant execute on function public.set_partner_default_recipient(uuid,uuid) to authenticated;

-- 3. Read the default for the builder. A default whose recipient is no longer
-- authorized comes back with is_authorized=false so the UI asks for a new choice.
create or replace function private.partner_default_recipient(p_organization_id uuid)
returns table(id uuid,public_name text,designation text,is_authorized boolean,listing_id uuid)
language sql stable security definer set search_path='' as $$
  select r.id,r.public_name,r.designation,private.giveback_recipient_is_authorized(r.id),l.id
  from public.partner_giving_preferences g
  join public.donation_recipients r on r.id=g.default_donation_recipient_id
  left join public.organization_directory_listings l
    on l.organization_id=r.organization_id and l.listing_status not in ('merged','suppressed')
  where g.organization_id=p_organization_id
    and (private.is_platform_admin()
      or private.can_manage_org(p_organization_id,array['owner','administrator','publisher','member']))
$$;
revoke all on function private.partner_default_recipient(uuid) from public,anon;
grant execute on function private.partner_default_recipient(uuid) to authenticated;
create function public.partner_default_recipient(p_organization_id uuid)
returns table(id uuid,public_name text,designation text,is_authorized boolean,listing_id uuid)
language sql stable security invoker set search_path='' as $$
  select * from private.partner_default_recipient(p_organization_id)
$$;
revoke all on function public.partner_default_recipient(uuid) from public,anon;
grant execute on function public.partner_default_recipient(uuid) to authenticated;

-- 4. The public offer give-back now names the shelter's public listing, so the
-- offer links to the organization that receives the gift. Return type changes,
-- so drop and recreate with the same grants.
drop function if exists public.public_offer_giveback(uuid);
create function public.public_offer_giveback(p_offer_id uuid)
returns table(
  partner_name text,amount_minor bigint,monthly_cap_minor bigint,currency_code text,
  starts_on date,ends_on date,recipient_name text,recipient_designation text,giving_partner_name text,
  recipient_listing_id uuid
)
language sql stable security definer set search_path='' as $$
  select o.public_name,c.amount_minor,c.monthly_cap_minor,c.currency_code::text,
    (c.starts_at at time zone 'America/Detroit')::date,
    ((c.ends_at at time zone 'America/Detroit')::date-1),
    r.public_name,r.designation,p.name,l.id
  from public.offers f
  join public.organizations o on o.id=f.organization_id and o.status='active' and o.is_demo=false
  join public.partner_contribution_commitments c
    on c.id=private.giveback_commitment_for(f.organization_id,f.id,now())
  join public.donation_recipients r on r.id=c.donation_recipient_id
  join public.giving_providers p on p.id=r.giving_provider_id
  left join public.organization_directory_listings l
    on l.organization_id=r.organization_id and l.listing_status not in ('merged','suppressed')
  where f.id=p_offer_id and f.status='active'
    and (f.expires_at is null or f.expires_at>now())
$$;
revoke all on function public.public_offer_giveback(uuid) from public;
grant execute on function public.public_offer_giveback(uuid) to anon,authenticated;

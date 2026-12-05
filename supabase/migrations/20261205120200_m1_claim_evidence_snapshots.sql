-- M1 EXPERIMENTAL CANDIDATE (#253). Local, disposable validation only.
-- Not approved for hosted apply, integration or activation.
--
-- O13 (B1 LC-10, structural part only): claim-time evidence snapshots.
--
-- * One immutable row per claim, recording what the claim was evaluated
--   against: the exact offer version, the benefit tier row, the scope, and the
--   catalog group and item revisions. Every reference is to an immutable record:
--   versions and benefits of bound offers freeze once the version leaves draft
--   (M1), and catalog revisions are append-only (K2). Labels are read from those
--   revisions, so published terms survive renames and retirements.
-- * Founder direction 3 (#253 comment 7403370843): keep claim-time item and
--   version evidence.
-- * Private: no anonymous or signed-in access; no client writes; append-only.
--   No pet, guardian, clinical or eligibility-decision data is stored here.
-- * Not built here (needs IF-05, B1-OD-05/06 and a separately approved claim
--   packet): any writer, eligibility evaluation, tier decision, redemption
--   re-check, multi-item claims, or the effect of group retirement on claims.
--   Existing claim and redemption behavior is unchanged.

-- Composite target so the snapshot's claim, offer and version agree by foreign key.
create unique index offer_claims_id_offer_version_uidx on public.offer_claims(id, offer_id, offer_version_id);
-- Composite targets on the K2 revision history (additive; the rows stay immutable).
create unique index catalog_item_revisions_tenant_uidx
  on public.catalog_item_revisions(item_id, revision, organization_id, market_side);
create unique index catalog_item_revisions_group_uidx
  on public.catalog_item_revisions(item_id, revision, item_group_id);

create table public.offer_claim_evidence_snapshots (
  claim_id uuid primary key,
  offer_id uuid not null,
  offer_version_id uuid not null,
  organization_id uuid not null,
  market_side text not null,
  tier_applied text not null check (tier_applied in ('standard','certified')),
  benefit_id uuid not null,
  scope_kind text not null check (scope_kind in ('all','group','items')),
  item_group_id uuid,
  item_group_revision integer,
  evaluated_item_id uuid,
  evaluated_item_revision integer,
  -- Derived keys so the item relationship that applies to each scope kind is a
  -- foreign key: an 'items' scope lists the item; a 'group' scope's item belonged
  -- to the group in the evaluated item revision.
  scope_item_id uuid generated always as (case when scope_kind = 'items' then evaluated_item_id end) stored,
  member_group_id uuid generated always as (case when scope_kind = 'group' then item_group_id end) stored,
  is_demo boolean not null default false,
  recorded_at timestamptz not null default now(),
  foreign key (claim_id, offer_id, offer_version_id)
    references public.offer_claims(id, offer_id, offer_version_id) on update restrict on delete restrict,
  foreign key (offer_version_id, offer_id)
    references public.offer_versions(id, offer_id) on update restrict on delete restrict,
  foreign key (offer_id, organization_id, market_side)
    references public.offer_market_sides(offer_id, organization_id, market_side) on update restrict on delete restrict,
  -- The benefit row is the version's row for the applied tier.
  foreign key (benefit_id, offer_version_id, tier_applied)
    references public.offer_version_benefits(id, offer_version_id, tier) on update restrict on delete restrict,
  foreign key (offer_version_id, scope_kind)
    references public.offer_version_scopes(offer_version_id, scope_kind) on update restrict on delete restrict,
  foreign key (offer_version_id, item_group_id)
    references public.offer_version_scopes(offer_version_id, item_group_id) on update restrict on delete restrict,
  foreign key (item_group_id, item_group_revision)
    references public.catalog_item_group_revisions(group_id, revision) on update restrict on delete restrict,
  foreign key (evaluated_item_id, evaluated_item_revision, organization_id, market_side)
    references public.catalog_item_revisions(item_id, revision, organization_id, market_side)
    on update restrict on delete restrict,
  foreign key (offer_version_id, scope_item_id)
    references public.offer_version_scope_items(offer_version_id, item_id) on update restrict on delete restrict,
  foreign key (evaluated_item_id, evaluated_item_revision, member_group_id)
    references public.catalog_item_revisions(item_id, revision, item_group_id) on update restrict on delete restrict,
  constraint offer_claim_evidence_snapshots_group_shape check ((scope_kind = 'group') = (item_group_id is not null)),
  constraint offer_claim_evidence_snapshots_group_revision_shape
    check ((item_group_id is null) = (item_group_revision is null)),
  constraint offer_claim_evidence_snapshots_item_shape
    check ((evaluated_item_id is null) = (evaluated_item_revision is null))
);
create index offer_claim_evidence_snapshots_version_idx on public.offer_claim_evidence_snapshots(offer_version_id);
create index offer_claim_evidence_snapshots_org_idx on public.offer_claim_evidence_snapshots(organization_id, market_side);

-- Insert-time integrity for every writer. Only what is clearly settled is
-- checked: evidence refers to a frozen version and to active revisions.
create function private.m1_guard_claim_evidence_snapshot() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_claim_demo boolean;
  v_binding_demo boolean;
  v_status text;
begin
  if private.m1_lock_offer_version_editable(new.offer_version_id) then
    raise exception 'Claim evidence refers only to a published, frozen offer version' using errcode = '23514';
  end if;
  if new.item_group_id is not null then
    select r.status into v_status from public.catalog_item_group_revisions r
    where r.group_id = new.item_group_id and r.revision = new.item_group_revision;
    if v_status is distinct from 'active' then
      raise exception 'Claim evidence refers to an active group revision' using errcode = '23514';
    end if;
  end if;
  if new.evaluated_item_id is not null then
    select r.status into v_status from public.catalog_item_revisions r
    where r.item_id = new.evaluated_item_id and r.revision = new.evaluated_item_revision;
    if v_status is distinct from 'active' then
      raise exception 'Claim evidence refers to an active item revision' using errcode = '23514';
    end if;
  end if;
  select c.is_demo into v_claim_demo from public.offer_claims c where c.id = new.claim_id;
  select b.is_demo into v_binding_demo from public.offer_market_sides b where b.offer_id = new.offer_id;
  new.is_demo := coalesce(v_claim_demo, false) or coalesce(v_binding_demo, false);
  new.recorded_at := now();
  return new;
end $$;
revoke all on function private.m1_guard_claim_evidence_snapshot() from public, anon, authenticated;

create trigger offer_claim_evidence_snapshots_guard before insert on public.offer_claim_evidence_snapshots
  for each row execute function private.m1_guard_claim_evidence_snapshot();
create trigger offer_claim_evidence_snapshots_append_only before update or delete on public.offer_claim_evidence_snapshots
  for each row execute function private.block_all_mutation();
create trigger offer_claim_evidence_snapshots_no_truncate before truncate on public.offer_claim_evidence_snapshots
  for each statement execute function private.block_all_mutation();

-- Private evidence: RLS on with no client policy, and no anon or signed-in
-- grant. Future reads go through separately approved, scoped RPCs.
alter table public.offer_claim_evidence_snapshots enable row level security;
revoke all on table public.offer_claim_evidence_snapshots from public, anon, authenticated, service_role;
grant select on table public.offer_claim_evidence_snapshots to service_role;

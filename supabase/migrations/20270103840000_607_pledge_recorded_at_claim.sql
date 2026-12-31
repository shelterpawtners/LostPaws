-- #607: a code keeps the pledge that ran when it was given out.
--
-- Before, that pledge was looked up again at the counter by comparing creation
-- times. After a pledge ended, the lookup could name one that had never run for
-- the code: a pledge that had already ended, or one saved but not yet started.
-- Now the code's pledge is written down when the code is given out.
--
-- Pledges have never been switched on, so no existing code needs a row.
-- Rollback: restore giveback_commitment_at_claim from 20270103700000, then drop
-- the trigger, its function and the table, and set the default back to now().

create table private.offer_claim_pledges(
  claim_id uuid primary key references public.offer_claims(id) on delete cascade,
  commitment_id uuid not null references public.partner_contribution_commitments(id),
  created_at timestamptz not null default now()
);
create index offer_claim_pledges_commitment_idx on private.offer_claim_pledges(commitment_id);
alter table private.offer_claim_pledges enable row level security;
revoke all on private.offer_claim_pledges from public,anon,authenticated;

create function private.record_claim_pledge() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not private.giveback_pledges_open() or private.m1_offer_demo_state(new.offer_id) then return null; end if;
  insert into private.offer_claim_pledges(claim_id,commitment_id)
  select new.id,p.id
  from public.offers o
  cross join lateral (select private.giveback_accrual_commitment(o.organization_id,o.id,new.claimed_at) as id) p
  where o.id=new.offer_id and p.id is not null;
  return null;
end $$;
revoke all on function private.record_claim_pledge() from public,anon,authenticated;
create trigger offer_claims_record_pledge
after insert on public.offer_claims
for each row execute function private.record_claim_pledge();

create or replace function private.giveback_commitment_at_claim(p_claim_id uuid) returns uuid
language sql stable security definer set search_path='' as $$
  select p.commitment_id from private.offer_claim_pledges p
  where p.claim_id=p_claim_id and private.giveback_pledges_open()
$$;
revoke all on function private.giveback_commitment_at_claim(uuid) from public,anon,authenticated;

-- Pledges for one offer are saved one after another under the offer's lock. The
-- time of saving, not the time the request began, says which came last.
alter table public.partner_contribution_commitments alter column created_at set default clock_timestamp();

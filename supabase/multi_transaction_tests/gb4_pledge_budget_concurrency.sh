#!/usr/bin/env bash
# GB-4 and #607 (D-055): two counters redeem codes of two different offers that
# share one pledge budget with room for a single pledge. pgTAP (one transaction) cannot test this.
# Run ONLY against a disposable local database after migrations and seed; it
# commits synthetic rows and turns the pledge switch on, then off.
# usage: PSQL="docker exec -i <db-container> psql -U postgres -X -q -At" ./gb4_pledge_budget_concurrency.sh
set -uo pipefail
PSQL=${PSQL:?set PSQL to a psql command for a disposable database}
OWNER=10000000-0000-0000-0000-000000000006
ADMIN=10000000-0000-0000-0000-000000000005
A=10000000-0000-0000-0000-000000000001
B=10000000-0000-0000-0000-000000000002
ORG=$($PSQL -c "select gen_random_uuid()")
fail=0
check() { if [ "$1" = "$2" ]; then echo "ok - $3"; else echo "not ok - $3 (got '$1', want '$2')"; fail=1; fi; }
q() { $PSQL -c "$1" 2>&1 | grep -v '^$' | tail -1; }
as() { echo "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false);"; }
trap 'q "insert into private.giveback_pledge_switch(pledges_open, reason) values (false, '"'concurrency test done'"')" >/dev/null' EXIT

$PSQL <<SQL >/dev/null
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
values ('$ORG', '$OWNER', 'pet_business', 'pet_business', 'GB4 Concurrency Biz', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values ('$ORG', '$OWNER', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
values ('$ORG', 'people', 'active', '$OWNER', '$OWNER');
SQL
publish() {
  local v
  v=$(q "$(as $OWNER) select offer_version_id from public.create_structured_offer('$ORG', 'people', '{\"title\":\"GB4\",\"summary\":\"S\",\"terms\":\"T\",
    \"redemption_instructions\":\"Ask\",\"open_ended\":true,\"standard_price_minor\":5000,\"scope\":{\"kind\":\"all\"},\"reward_form\":\"greater_value\",
    \"benefits\":{\"standard\":{\"kind\":\"percent_off\",\"percent_bps\":1000},\"certified\":{\"kind\":\"percent_off\",\"percent_bps\":2000}}}')")
  $PSQL -c "$(as $OWNER) select public.acknowledge_structured_offer_terms('$v', (select draft_revision from public.offer_versions where id = '$v'));" \
        -c "$(as $OWNER) select public.publish_structured_offer('$v', (select draft_revision from public.offer_versions where id = '$v'));" >/dev/null
  q "select offer_id from public.offer_versions where id = '$v'"
}
O1=$(publish); O2=$(publish)
# Offers go live first: with the switch on, each would need a pledge to publish.
q "insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'concurrency test')" >/dev/null
R=$(q "$(as $ADMIN) select public.record_giveback_recipient(null, '{\"public_name\":\"GB4 Fund\",\"ein\":\"38-0000000\",\"eligibility_status\":\"eligible\",\"authorization_reference\":\"QA\",\"ag_registration_checked_on\":\"2026-12-01\"}')")
C=$(q "$(as $OWNER) select public.create_partner_giveback_commitment('$ORG', jsonb_build_object('donation_recipient_id', '$R', 'amount_minor', '1000',
  'monthly_cap_minor', '1500', 'starts_on', (now() at time zone 'America/Detroit')::date, 'ends_on', (now() at time zone 'America/Detroit')::date + 30))")
check "$(q "$(as $OWNER) select public.set_partner_contribution_commitment_state('$C', 'active', 'QA')")" "active" "a \$15 budget for \$10 pledges is active on both offers"

C1=$(q "$(as $A) select redeem_code from public.claim_structured_offer('$O1')")
C2=$(q "$(as $B) select redeem_code from public.claim_structured_offer('$O2')")
check "${#C1} ${#C2}" "9 9" "both Guardians get a code: claims hold no budget"
$PSQL -c "$(as $OWNER) select 1 from public.validate_redemption_code('$C1'); select 1 from public.validate_redemption_code('$C2');" >/dev/null
$PSQL -c "begin; $(as $OWNER) select public.confirm_redemption('$C1'); select pg_sleep(2); commit;" >/dev/null 2>&1 &
first=$!
second=$($PSQL -c "select pg_sleep(0.7); $(as $OWNER) select public.confirm_redemption('$C2');" 2>&1 | grep -oE 'pledge budget for the month is used up|deadlock' | head -1)
wait $first
check "$second" "pledge budget for the month is used up" "the second redemption waits, then is refused"
check "$(q "select count(*) || ' ' || sum(amount_minor) from public.donation_intents where commitment_id = '$C'")" "1 1000" "exactly one full pledge is recorded"
check "$(q "select count(*) from public.redemptions where partner_organization_id = '$ORG'")" "1" "and one redemption, so none is without its pledge"
exit $fail

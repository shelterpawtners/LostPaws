#!/usr/bin/env bash
# N1 M1 successor (#253): checks that need separate committed transactions or
# concurrent sessions, which pgTAP (one transaction) cannot show:
#   A. merchant-terms acknowledgement freshness across transactions (R1), and
#   B. concurrent edits of the two benefit tiers (R2), under READ COMMITTED and
#      REPEATABLE READ.
# Run ONLY against a disposable local database after migrations; it commits
# synthetic rows. usage: PSQL="docker exec -i <db> psql -U postgres -X -q -At" ./n1_m1_multi_transaction.sh
set -uo pipefail
PSQL=${PSQL:?set PSQL to a psql command for a disposable database}
ORG=9a000000-0000-4000-8000-000000000001
OWNER=10000000-0000-0000-0000-000000000006
pass=0; fail=0
check() { if [ "$1" = "$2" ]; then echo "ok - $3"; pass=$((pass+1)); else echo "not ok - $3 (got '$1', want '$2')"; fail=$((fail+1)); fi; }
q() { $PSQL -c "$1" 2>&1 | grep -v '^$' | tail -1; }

# Shared fixtures (committed): one live business on the Pets side, offers and drafts.
$PSQL <<SQL >/dev/null
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
values ('$ORG', '$OWNER', 'pet_business', 'pet_business', 'N1 Multi-transaction Shop', 'active', false) on conflict do nothing;
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
values ('$ORG', 'pets', 'active', '$OWNER', '$OWNER') on conflict do nothing;
insert into public.offers(id, organization_id, created_by, channel, title, summary, category) values
  ('9a000000-0000-4000-8000-0000000000a1', '$ORG', '$OWNER', 'pet', 'Ack deal', 'Synthetic', 'General'),
  ('9a000000-0000-4000-8000-0000000000b1', '$ORG', '$OWNER', 'pet', 'Skew RC', 'Synthetic', 'General'),
  ('9a000000-0000-4000-8000-0000000000b2', '$ORG', '$OWNER', 'pet', 'Skew RR', 'Synthetic', 'General');
insert into public.offer_versions(id, offer_id, version_number, title, summary, created_by) values
  ('9a000000-0000-4000-8000-0000000000a2', '9a000000-0000-4000-8000-0000000000a1', 1, 'Ack deal', 'Synthetic', '$OWNER'),
  ('9a000000-0000-4000-8000-0000000000b3', '9a000000-0000-4000-8000-0000000000b1', 1, 'Skew RC', 'Synthetic', '$OWNER'),
  ('9a000000-0000-4000-8000-0000000000b4', '9a000000-0000-4000-8000-0000000000b2', 1, 'Skew RR', 'Synthetic', '$OWNER');
insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
select id, '$ORG', 'pets', 'pet', '$OWNER' from public.offers where organization_id = '$ORG';
insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
select v.id, v.offer_id, '$ORG', 'pets', 'all', '$OWNER', '$OWNER' from public.offer_versions v join public.offers o on o.id = v.offer_id where o.organization_id = '$ORG';
insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by) values
  ('9a000000-0000-4000-8000-0000000000a2', '9a000000-0000-4000-8000-0000000000a1', '$ORG', 'pets', 'doubled', '$OWNER', '$OWNER'),
  ('9a000000-0000-4000-8000-0000000000b3', '9a000000-0000-4000-8000-0000000000b1', '$ORG', 'pets', 'greater_value', '$OWNER', '$OWNER'),
  ('9a000000-0000-4000-8000-0000000000b4', '9a000000-0000-4000-8000-0000000000b2', '$ORG', 'pets', 'greater_value', '$OWNER', '$OWNER');
insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by) values
  ('9a000000-0000-4000-8000-0000000000a2', '$ORG', 'pets', 'standard', 'free_item', 1, 'Treat', '$OWNER', '$OWNER'),
  ('9a000000-0000-4000-8000-0000000000a2', '$ORG', 'pets', 'certified', 'free_item', 2, 'Treat', '$OWNER', '$OWNER');
insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
select v, '$ORG', 'pets', t, 'percent_off', p, '$OWNER', '$OWNER'
from (values ('9a000000-0000-4000-8000-0000000000b3'::uuid), ('9a000000-0000-4000-8000-0000000000b4'::uuid)) a(v)
cross join (values ('standard', 1000), ('certified', 2000)) b(t, p);
SQL

# A. Acknowledgement freshness across committed transactions (R1) ----------------
V=9a000000-0000-4000-8000-0000000000a2
issues() { q "select array_to_string(private.m1_offer_version_structure_issues('$V'), ',')"; }
ack() { $PSQL -c "update public.offer_version_benefit_policies set merchant_terms_acknowledged_at = now(), merchant_terms_acknowledged_by = '$OWNER' where offer_version_id = '$V';" >/dev/null; }
edit() { $PSQL -c "begin; update public.offer_version_benefits set reward_quantity = $1 where offer_version_id = '$V' and tier = 'standard'; update public.offer_version_benefits set reward_quantity = $(( $1 * 2 )) where offer_version_id = '$V' and tier = 'certified'; commit;" >/dev/null; }

ack
check "$(issues)" "" "A1: acknowledged after the last change (separate transaction): no issues"
edit 2
check "$(issues)" "merchant_terms_not_acknowledged" "A2: a benefit change committed after the acknowledgement makes it stale"
ack
check "$(issues)" "" "A3: acknowledging again in a later transaction clears the issue"
T_BEFORE=$(q "select merchant_terms_acknowledged_at from public.offer_version_benefit_policies where offer_version_id = '$V'")
$PSQL -c "update public.offer_version_benefit_policies set merchant_terms_acknowledged_at = now() + interval '1 day', merchant_terms_acknowledged_by = '$OWNER' where offer_version_id = '$V';" >/dev/null
check "$(q "select merchant_terms_acknowledged_at from public.offer_version_benefit_policies where offer_version_id = '$V'")" "$T_BEFORE" "A4: an existing acknowledgement cannot be moved to another time"
# A5: the review's scenario. Transaction X starts first and edits a benefit after
# transaction Y has acknowledged and committed. X's now() is older than Y's.
( $PSQL -c "begin; select pg_sleep(1.5); update public.offer_version_benefits set reward_quantity = 3 where offer_version_id = '$V' and tier = 'standard'; update public.offer_version_benefits set reward_quantity = 6 where offer_version_id = '$V' and tier = 'certified'; commit;" >/dev/null 2>&1 ) &
X=$!
$PSQL -c "select pg_sleep(0.5)" -c "begin; update public.offer_version_benefit_policies set merchant_terms_acknowledged_at = null, merchant_terms_acknowledged_by = null where offer_version_id = '$V'; update public.offer_version_benefit_policies set merchant_terms_acknowledged_at = now(), merchant_terms_acknowledged_by = '$OWNER' where offer_version_id = '$V'; commit;" >/dev/null 2>&1
wait $X
check "$(q "select reward_quantity from public.offer_version_benefits where offer_version_id = '$V' and tier = 'standard'")" "3" "A5: the earlier-started edit committed after the acknowledgement"
check "$(issues)" "merchant_terms_not_acknowledged" "A5: the acknowledgement given before that edit committed is stale"

# B. Concurrent tier edits (R2) ------------------------------------------------------
# Session 1 raises standard 10% -> 15%; session 2 lowers certified 20% -> 12%.
# Each change alone is valid; together certified (12%) < standard (15%) is not.
skew() {
  local v=$1 iso=$2 out
  ( $PSQL -c "begin isolation level $iso; update public.offer_version_benefits set percent_bps = 1500 where offer_version_id = '$v' and tier = 'standard'; select pg_sleep(1.5); commit;" > /dev/null 2>&1 ) &
  local s1=$!
  # Separate -c commands: the sleep must not share the transaction that sets the isolation level.
  out=$($PSQL -c "select pg_sleep(0.5)" -c "begin isolation level $iso; update public.offer_version_benefits set percent_bps = 1200 where offer_version_id = '$v' and tier = 'certified'; commit;" 2>&1)
  wait $s1
  echo "$out" | grep -oE 'could not serialize|certified percentage is greater' | head -1
}
R=$(skew 9a000000-0000-4000-8000-0000000000b3 "read committed")
check "$R" "certified percentage is greater" "B1: READ COMMITTED: the second writer waits, then its commit-time check sees the first change and fails"
check "$(q "select (select percent_bps from public.offer_version_benefits where offer_version_id = '9a000000-0000-4000-8000-0000000000b3' and tier = 'certified') > (select percent_bps from public.offer_version_benefits where offer_version_id = '9a000000-0000-4000-8000-0000000000b3' and tier = 'standard')")" "t" "B1: the stored pair stays consistent (certified > standard)"
R=$(skew 9a000000-0000-4000-8000-0000000000b4 "repeatable read")
check "$R" "could not serialize" "B2: REPEATABLE READ: the second writer gets a serialization failure instead of skewing"
check "$(q "select (select percent_bps from public.offer_version_benefits where offer_version_id = '9a000000-0000-4000-8000-0000000000b4' and tier = 'certified') > (select percent_bps from public.offer_version_benefits where offer_version_id = '9a000000-0000-4000-8000-0000000000b4' and tier = 'standard')")" "t" "B2: the stored pair stays consistent (certified > standard)"

echo "# M1 multi-transaction: $pass passed, $fail failed"
[ "$fail" -eq 0 ]

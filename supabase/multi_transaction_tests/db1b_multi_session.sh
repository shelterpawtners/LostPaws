#!/usr/bin/env bash
# DB-1 slice B (#253): checks that need concurrent sessions, which pgTAP (one
# transaction) cannot show. Every Guardian operation authorizes, then locks the
# pet row, then authorizes again; guardianship changes also move
# pets.guardianship_revision.
#   A. two people accept the same transfer invitation at once;
#   B. a co-Guardian invitation accepted while the inviter transfers the pet
#      (both orders);
#   C. shelter confirmation and administrator evidence review of the same
#      adoption at once (both orders, no deadlock, one canonical record);
#   D. a death report racing a transfer acceptance (both orders);
#   E. a REPEATABLE READ caller whose primary authority was transferred away
#      after its snapshot fails with 40001 instead of acting on it.
# Run ONLY against a disposable local database right after `db reset`; it
# commits synthetic rows. usage:
#   PSQL="docker exec -i <db container> psql -U postgres -X -q -At" ./db1b_multi_session.sh
set -uo pipefail
PSQL=${PSQL:?set PSQL to a psql command for a disposable database}
A=10000000-0000-0000-0000-000000000001
B=10000000-0000-0000-0000-000000000002
C=10000000-0000-0000-0000-000000000003
D=10000000-0000-0000-0000-000000000004
ADMIN=10000000-0000-0000-0000-000000000005
pass=0; fail=0
check() { if [ "$1" = "$2" ]; then echo "ok - $3"; pass=$((pass+1)); else echo "not ok - $3 (got '$1', want '$2')"; fail=$((fail+1)); fi; }
q() { $PSQL -c "$1" 2>&1 | grep -v '^$' | tail -1; }
# Keep the first ERROR line if there is one, otherwise the last output line.
last() { local out; out=$(grep -v '^$'); if grep -q 'ERROR' <<< "$out"; then grep 'ERROR' <<< "$out" | head -1; else tail -1 <<< "$out"; fi; }
# run SETUP USER SQL HOLD: one committed transaction as a signed-in user (or anon
# when USER is "anon"); HOLD seconds of sleep before commit keep its locks.
run() {
  { echo "\set ON_ERROR_STOP 1"
    echo "$1"
    if [ "$2" = "anon" ]; then echo "set local role anon;"; else
      echo "set local role authenticated;"
      echo "\o /dev/null"; echo "select set_config('request.jwt.claim.sub', '$2', true);"; echo "\o"; fi
    echo "$3"
    if [ "$4" != "0" ]; then echo "\o /dev/null"; echo "select pg_sleep($4);"; echo "\o"; fi
    echo "commit;"
  } | $PSQL 2>&1 | last
}
as() { run "begin;" "$1" "$2" 0; }
hold() { run "begin;" "$1" "$2" 1.5; }
pet() { echo "9d000000-0000-4000-8000-0000000000$1"; }
invite() { as "$1" "select invitation_token from public.create_guardianship_invitation('$2', '$3');"; }

# Fixtures (committed): one pet per scenario.
$PSQL >/dev/null <<SQL
insert into public.pets(id, created_by, name, species) values
  ('$(pet a1)', '$A', 'MS A', 'dog'), ('$(pet b1)', '$A', 'MS B1', 'dog'), ('$(pet b2)', '$A', 'MS B2', 'dog'),
  ('$(pet c1)', '$B', 'MS C1', 'cat'), ('$(pet c2)', '$B', 'MS C2', 'cat'),
  ('$(pet d1)', '$A', 'MS D1', 'dog'), ('$(pet d2)', '$A', 'MS D2', 'dog'), ('$(pet e1)', '$A', 'MS E', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status) values
  ('$(pet a1)', '$A', 'primary', 'active'), ('$(pet b1)', '$A', 'primary', 'active'), ('$(pet b2)', '$A', 'primary', 'active'),
  ('$(pet c1)', '$B', 'primary', 'active'), ('$(pet c2)', '$B', 'primary', 'active'),
  ('$(pet d1)', '$A', 'primary', 'active'), ('$(pet d2)', '$A', 'primary', 'active'), ('$(pet e1)', '$A', 'primary', 'active');
insert into storage.objects(bucket_id, name) values ('adoption-evidence', '$B/multi.pdf');
insert into public.approved_shelter_contacts(match_kind, match_value, shelter_name) values ('email', 'm@example.invalid', 'Multi Rescue');
SQL
open_primary() { q "select guardian_id from public.guardianships where pet_id = '$1' and relationship = 'primary' and ended_at is null"; }

# A. Same transfer token accepted twice at once ------------------------------------------------
T=$(invite $A "$(pet a1)" primary_transfer)
( hold $C "select result from public.accept_guardianship_invitation('$T');" > /tmp/db1b_a1 ) &
P1=$!
sleep 0.5
R2=$(as $D "select result from public.accept_guardianship_invitation('$T');")
wait $P1
check "$(cat /tmp/db1b_a1)" "accepted" "A1: the first acceptance wins"
check "$R2" "unavailable" "A2: the concurrent second acceptance waits, then finds the invitation used"
check "$(q "select count(*) from public.guardianships where pet_id = '$(pet a1)' and relationship = 'primary' and ended_at is null")" "1" "A3: exactly one open primary"
check "$(open_primary "$(pet a1)")" "$C" "A4: the winner is the primary"

# B. Co-Guardian acceptance racing a transfer -----------------------------------------------------
CO=$(invite $A "$(pet b1)" co_guardian); TR=$(invite $A "$(pet b1)" primary_transfer)
( hold $D "select result from public.accept_guardianship_invitation('$TR');" > /tmp/db1b_b1 ) &
P1=$!
sleep 0.5
R2=$(as $C "select result from public.accept_guardianship_invitation('$CO');")
wait $P1
check "$(cat /tmp/db1b_b1)" "accepted" "B1: transfer first: the transfer is accepted"
check "$R2" "unavailable" "B2: transfer first: the former primary's co-Guardian invitation is no longer valid"
check "$(q "select count(*) from public.guardianships where pet_id = '$(pet b1)' and guardian_id = '$C' and ended_at is null")" "0" "B3: no co-Guardian was added under lost authority"
check "$(q "select status from public.guardianship_invitations where pet_id = '$(pet b1)' and invitation_kind = 'co_guardian'")" "superseded" "B4: the invitation is marked superseded"
CO=$(invite $A "$(pet b2)" co_guardian); TR=$(invite $A "$(pet b2)" primary_transfer)
( hold $C "select result from public.accept_guardianship_invitation('$CO');" > /tmp/db1b_b2 ) &
P1=$!
sleep 0.5
R2=$(as $D "select result from public.accept_guardianship_invitation('$TR');")
wait $P1
check "$(cat /tmp/db1b_b2)/$R2" "accepted/accepted" "B5: co-Guardian first: both acceptances succeed in order"
check "$(open_primary "$(pet b2)")" "$D" "B6: the transfer completes after the co-Guardian joined"
check "$(q "select count(*) from public.guardianships where pet_id = '$(pet b2)' and guardian_id = '$C' and relationship = 'co_guardian' and ended_at is null")" "1" "B7: the co-Guardian stays under the new primary"

# C. Shelter confirmation and administrator review at once ---------------------------------------------
prep_c() { # pet -> prints "evidence_id request_token"
  local EV REQ TOK
  EV=$(as $B "select evidence_review_id from public.submit_adoption_evidence('$1', 'Multi Rescue', 'adoption_contract', '2022-02-02', '$B/multi.pdf');")
  as $ADMIN "select changed from public.platform_record_shelter_confirmation('$EV', 'phone', 'Morgan', now(), 'Called');" >/dev/null
  REQ=$(as $B "select public.request_adoption_verification('$1', 'Multi Rescue', null, 'm@example.invalid', null, null, null, '2022-02-03');")
  TOK=$(q "select responder_token from public.issue_adoption_verification_token('$REQ')")
  q "select public.record_adoption_verification_delivery('$REQ', true)" >/dev/null
  echo "$EV $TOK"
}
respond() { run "begin;" anon "select public.respond_to_adoption_verification('$1', true, '2022-02-03', 'Morgan', null, null);" "$2"; }
read -r EV TOK <<< "$(prep_c "$(pet c1)")"
( hold $ADMIN "select review_status from public.review_adoption_evidence('$EV', 'verify');" > /tmp/db1b_c1 ) &
P1=$!
sleep 0.5
R2=$(respond "$TOK" 0)
wait $P1
check "$(cat /tmp/db1b_c1)/$R2" "verified/confirmed" "C1: administrator first: both verifications succeed (no deadlock)"
check "$(q "select count(*) || '/' || bool_and(record_status = 'verified') from public.pet_adoption_records where pet_id = '$(pet c1)'")" "1/true" "C2: one canonical record"
check "$(q "select count(*) from public.pet_adoption_record_sources where pet_id = '$(pet c1)'")" "3" "C3: with the paperwork, the recorded confirmation and the reply"
check "$(q "select adoption_date || '/' || date_provenance_code || '/' || date_conflict from public.pet_adoption_records where pet_id = '$(pet c1)'")" "2022-02-02/platform_admin/true" "C4: the administrator date stays and the disagreement is flagged"
read -r EV TOK <<< "$(prep_c "$(pet c2)")"
( respond "$TOK" 1.5 > /tmp/db1b_c2 ) &
P1=$!
sleep 0.5
R2=$(as $ADMIN "select review_status from public.review_adoption_evidence('$EV', 'verify');")
wait $P1
check "$(cat /tmp/db1b_c2)/$R2" "confirmed/verified" "C5: shelter first: both verifications succeed (no deadlock)"
check "$(q "select count(*) from public.pet_adoption_records where pet_id = '$(pet c2)'")/$(q "select count(*) from public.pet_adoption_record_sources where pet_id = '$(pet c2)'")" "1/2" "C6: one canonical record with two sources"
check "$(q "select adoption_date || '/' || date_provenance_code || '/' || first_verification_path from public.pet_adoption_records where pet_id = '$(pet c2)'")" "2022-02-02/platform_admin/administrator_evidence_review" "C7: the higher-trust date is used"

# D. Death report racing a transfer ----------------------------------------------------------------------
TR=$(invite $A "$(pet d1)" primary_transfer)
( hold $A "select review_status from public.report_pet_death('$(pet d1)', current_date - 1);" > /tmp/db1b_d1 ) &
P1=$!
sleep 0.5
R2=$(as $D "select result from public.accept_guardianship_invitation('$TR');")
wait $P1
check "$(cat /tmp/db1b_d1)" "pending" "D1: report first: the death is reported"
check "$(echo "$R2" | grep -o 'not available for a pet reported as deceased')" "not available for a pet reported as deceased" "D2: report first: the transfer is then refused"
check "$(open_primary "$(pet d1)")" "$A" "D3: the reporting Guardian stays primary"
TR=$(invite $A "$(pet d2)" primary_transfer)
( hold $D "select result from public.accept_guardianship_invitation('$TR');" > /tmp/db1b_d2 ) &
P1=$!
sleep 0.5
R2=$(as $A "select review_status from public.report_pet_death('$(pet d2)', current_date - 1);")
wait $P1
check "$(cat /tmp/db1b_d2)" "accepted" "D4: transfer first: the transfer is accepted"
check "$(echo "$R2" | grep -o 'Primary Guardian authority is required')" "Primary Guardian authority is required" "D5: transfer first: the former primary can no longer report"
check "$(q "select life_status from public.pets where id = '$(pet d2)'")" "living" "D6: the pet's life status is unchanged"

# E. REPEATABLE READ caller with a stale view -------------------------------------------------------------
TR=$(invite $A "$(pet e1)" primary_transfer)
( run "begin isolation level repeatable read;" $A "select count(*) from public.pets where id = '$(pet e1)';
select pg_sleep(1.5);
select invitation_id from public.create_guardianship_invitation('$(pet e1)', 'co_guardian');" 0 > /tmp/db1b_e1 ) &
P1=$!
sleep 0.5
R2=$(as $C "select result from public.accept_guardianship_invitation('$TR');")
wait $P1
check "$R2" "accepted" "E1: the transfer commits while the stale transaction sleeps"
check "$(grep -o 'could not serialize access due to concurrent update' /tmp/db1b_e1 | head -1)" "could not serialize access due to concurrent update" "E2: the stale primary's invitation fails with a serialization error (40001)"
check "$(q "select count(*) from public.guardianship_invitations where pet_id = '$(pet e1)' and invitation_kind = 'co_guardian'")" "0" "E3: no invitation was created under lost authority"

rm -f /tmp/db1b_*
echo "# db1b multi-session: $pass passed, $fail failed"
[ "$fail" -eq 0 ]

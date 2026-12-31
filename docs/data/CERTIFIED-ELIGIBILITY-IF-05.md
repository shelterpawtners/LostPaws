# Certified eligibility at claim time (IF-05): design proposal

Status: **design decided (D-045, founder, 2026-12-06); database contract built on `integration` (migration `20261206120000_if05_certified_eligibility`, founder approval #325 comment 7455497681; contract in [INTERFACES](../engineering/INTERFACES.md#if-05-certified-eligibility)). Not in production.** Proposal approved on #325: "certified eligibility (IF-05) design proposal, as a document with options for the founder and no database changes". The founder's answers are in section 5. Building it needs a separate approval. The structured claim (#366) applies the standard tier only until the founder approves this design and a separate build.

## 1. The question

A structured offer can have two benefits: a **standard** one for any Guardian and a **certified** one for a **Certified Shelter Pet** (product requirement: certified status "refers to verified adoption status"). This document decides how the claim operation knows, at the moment of a claim, that a pet counts as certified, and what happens when that changes later.

Worked example. Paws Grooming publishes "10% off, 20% for adopted shelter pets" (`greater_value`). Guardian A claims for Bella. If Bella has a verified shelter adoption, Guardian A gets 20%. Otherwise Guardian A gets 10%. Paws Grooming sees only "Certified Shelter Pet: yes" and the 20%, never the shelter, the date or the evidence.

## 2. What exists today

| Piece                                            | State                                                                                                                                                                                                                    | Source                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| Canonical adoption record `pet_adoption_records` | One `verified` record per pet at most; `revoked` keeps history. Not in production until R2                                                                                                                               | `20261205160300`                   |
| Path 1: shelter confirmation                     | A shelter answers a one-time emailed link; the trigger records it with provenance `shelter_verified`                                                                                                                     | `20260910105500`, `20261205160300` |
| Path 2: administrator evidence review            | The primary Guardian uploads adoption papers; a platform administrator verifies them; provenance `platform_admin`                                                                                                        | `20261205160300`                   |
| Revocation                                       | `revoke_pet_adoption_record` (administrator, with reason)                                                                                                                                                                | `20261205160300`                   |
| Legacy flag `pets.shelter_confirmed_at`          | Set only by the shelter path; superseded by the canonical record                                                                                                                                                         | Phase 3 migration                  |
| Guardians                                        | One primary, optional co-Guardians, transfer by invitation (D-042 3)                                                                                                                                                     | DB-1 B                             |
| Death and compassionate transition               | A Guardian report sets the pet to `deceased` at once and records a one-year transition row for each active guardianship. A rejected or withdrawn report cancels them. **Data only: no eligibility effect yet** (D-042 5) | `20261205160200`                   |
| Pet record status                                | `active`, `archived` (by the primary Guardian), `withdrawn` (administrator)                                                                                                                                              | DB-1 B                             |
| Offer tiers                                      | `greater_value` and `doubled` have standard plus certified; `certified_only` has certified alone                                                                                                                         | M1                                 |
| Claim evidence                                   | Each structured claim stores `tier_applied` and the benefit row; nothing yet about **why** a tier applied                                                                                                                | M1, #366                           |
| Legacy claims                                    | `eligibility_kind = 'shelter_pet_enhanced'` was a label; `claim_offer` never checked it                                                                                                                                  | Phase 2                            |

Production today (read-only count, non-demo): 133 pets, **0 shelter-confirmed**, 2 shelter requests still `submitted`. At launch nobody is certified, so the administrator evidence path is how the first Guardians qualify.

## 3. Decisions and options

Each decision lists the options, then a **recommended default**. The founder's answers become D-045.

### E1. Which verification counts

- **A. Shelter confirmation only.** Strongest source, but slow, and it depends on shelters answering.
- **B. The canonical record, from either path (shelter confirmation or administrator-reviewed evidence).** Both are reviewed by someone other than the Guardian, and the record keeps its provenance.
- **C. B plus Guardian self-report.** Rejected by the product requirement ("Guardian self-report and shelter confirmation remain visibly distinct"; pending, declined and disputed requests "do not unlock confirmed-adoption benefits").

**Recommended: B.** The claim reads only `pet_adoption_records` with `record_status = 'verified'`. It never reads the legacy `shelter_confirmed_at`, which goes away in a later cleanup (long-term rule: one source).

### E2. Shelter confirmations from unknown contacts

The shelter path emails whatever address the Guardian typed in. A Guardian could type their own address and confirm their own adoption.

- **A. Trust every shelter confirmation.**
- **B. Trust a confirmation only when the responding shelter is a known organization (linked `shelter_organization_id`, or an email domain an administrator has approved); otherwise the confirmation goes to the administrator review queue before it certifies.**
- **C. Administrator review of every confirmation.**

**Recommended: B.** Known shelters certify immediately. Unknown contacts cost one administrator review, which the evidence queue already provides. This needs a small "approved shelter contact" list (build item, not a decision about data already held).

**Updated by the founder, 2026-12-31 (#607).** E1 and E2 now work together: every route needs both the adoption paperwork and the shelter's or rescue's confirmation, and an administrator approves the Guardian route. See [INTERFACES](../engineering/INTERFACES.md#607-adoption-paperwork-and-shelter-confirmation). Adoptions verified earlier keep their status.

### E3. Freshness

- **A. No expiry.** An adoption is a historical fact; errors are handled by revocation (E6).
- **B. Re-verify every N years.**

**Recommended: A.** What changes over time is **who** may claim and **whether the pet is alive**, and both are checked live at every claim (E4, E7).

### E4. Who may claim the certified tier

Certification belongs to the **pet**, not to a person.

- **A. Any active Guardian of the pet (primary or co-Guardian), at the time of the claim.**
- **B. Primary Guardian only.**
- **C. Only the Guardian who adopted.** This would block rehomed shelter pets, which works against the mission.

**Recommended: A**, with abuse limits from E8. After a transfer, the new primary qualifies, because the pet is still an adopted shelter pet.

### E5. The pet must be named

**Recommended: a certified claim must name the pet** (`p_pet_id` required for the certified tier). A standard claim may still omit it. Without a pet, a `greater_value` or `doubled` offer applies the standard tier, and a `certified_only` offer is refused with "Choose your adopted pet to claim this offer".

The best tier applies automatically. The Guardian never picks a lower one by mistake, and the app shows which tier applies before the claim.

### E6. Revocation

- **A. Only new claims are affected; open claims stay valid.**
- **B. Revocation cancels the pet's open (unredeemed) certified claims in the same transaction, with the reason recorded. Redeemed claims stay as history.**
- **C. Re-check at redemption.** This puts the decision in front of a business at the counter.

**Recommended: B.** The Guardian is notified, and may claim again at the standard tier. Redeemed history is never rewritten.

**Founder decision: A.** Open certified claims stay valid; only new claims are affected.

### E7. Death and the compassionate transition

The one-year transition exists to avoid cutting off a grieving family overnight (D-042 5).

- **A. Certified eligibility stops when the pet is reported deceased.**
- **B. During the transition year, the Guardians named in the transition keep certified access to People-side offers (offers for the household), recorded against that pet. Pets-side offers (for the pet itself) stop.**
- **C. Both sides continue for the year.**

**Recommended: B.** A rejected or withdrawn death report cancels the transition and restores normal eligibility (already modelled). A pending report already sets `deceased` and starts the transition, so the Guardian is never in limbo.

Note: if the Guardian later adopts another shelter pet, that pet earns its own certification. The transition is not needed for that.

### E8. Abuse cases and limits

| Case                                                   | Mitigation in the recommended design                                                                                                                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fake adoption papers                                   | Administrator review, evidence kept privately, revocation (E6), audit trail                                                                                                                                             |
| Guardian confirms their own adoption by email          | E2 B: unknown contacts need administrator review                                                                                                                                                                        |
| The same animal entered twice to double per-pet limits | One verified record per pet. The administrator review shows other pets with the same shelter, adoption date and name. Microchip uniqueness later                                                                        |
| Many co-Guardians sharing one certified pet            | Certified claims count **per pet across all its Guardians** for `per_pet_limit`. **Recommended:** a platform cap of 4 active co-Guardians per pet (DB-1 B limits open invitations to five, but not active co-Guardians) |
| Transfers to pass certification around                 | Transfers are audited. **Recommended:** a pet's certified tier pauses for 30 days after a transfer to a new primary (standard tier still works)                                                                         |
| Business abuse (fake certified claims)                 | The business never sees evidence; claims and redemptions are audited; reports are aggregate                                                                                                                             |
| Demo data                                              | A demo pet or demo record never certifies a real claim, and the reverse also holds (existing isolation rule)                                                                                                            |

### E9. Privacy

**Recommended:** the business sees only `tier_applied` and "Certified Shelter Pet: yes". Shelter names, dates, provenance and evidence stay with the Guardian and platform administrators. No marketing use of adoption or health data (product rule).

## 4. What the claim operation would check (specification for the build)

Inside `claim_structured_offer`, after the existing offer checks (lock order: offer, version, pet, then claim rows):

1. If the offer has a certified benefit and `p_pet_id` is given: lock the pet row, then compute the pet's **certification basis** with a private, definer helper:
   - `adoption_record`: the pet is `active`, `living`, not demo; the caller is an active Guardian (E4); a `verified` record exists (E1); no transfer to a new primary in the last 30 days (E8).
   - `compassionate_transition`: the pet is `deceased`; a `recorded` transition for the caller covers today; the record was `verified` at the date of death; the offer side is `people` (E7).
   - Otherwise none.
2. Choose the tier: certified when the basis is not none, else standard (`certified_only` with no basis: `23514` "This offer is for adopted shelter pets").
3. Limits: `per_pet_limit` counts the pet's claims across all Guardians (E8).
4. Write the claim and its evidence, adding `eligibility_basis`, `adoption_record_id` and `transition_id` to `offer_claim_evidence_snapshots` (new columns, set only by the claim operation and guarded like the rest of M1).
5. The tests force deferred constraints as the signed-in caller and include one real local API claim (#369 lesson).

A read-only tier preview for the signed-in Guardian (offer and pet in; tier, benefit and a plain reason such as `certified`, `not_verified`, `transfer_pause` or `pet_required` out) uses the same helper, so the app shows exactly what a claim would apply.

Revocation (E6, founder decision A) does not touch open claims: from then on, new claims for that pet apply the standard tier.

## 5. Recommended defaults and founder decisions (D-045)

| #   | Decision                 | Recommended                                                                              | Founder (2026-12-06)        |
| --- | ------------------------ | ---------------------------------------------------------------------------------------- | --------------------------- |
| E1  | Sources                  | Canonical record, shelter or administrator path                                          | Accepted                    |
| E2  | Unknown shelter contacts | Administrator review before they certify                                                 | Accepted                    |
| E3  | Expiry                   | None; revocation handles errors                                                          | Accepted                    |
| E4  | Who claims               | Any active Guardian of the pet                                                           | Accepted                    |
| E5  | Naming the pet           | Required for the certified tier; best tier applies automatically                         | Accepted                    |
| E6  | Revocation               | Cancel open certified claims; keep redeemed history                                      | **Leave open claims valid** |
| E7  | Compassionate transition | People-side certified access for one year                                                | Accepted                    |
| E8  | Limits                   | Per-pet counting across Guardians; at most 4 co-Guardians; 30-day pause after a transfer | Accepted                    |
| E9  | Privacy                  | Business sees only "certified: yes" and the tier                                         | Accepted                    |

## 6. For Codex: screen and claim-flow questions

This document is the database half of the IF-05 design pass. Codex adds the screen and claim-flow half, here or in a linked document, before the build is approved. The database answers the app can rely on are fixed by D-045 and section 4.

1. **Tier preview before a claim.** Where does a Guardian see "you get the certified price for Bella" versus the standard price? The database will offer a read-only preview (offer, pet → tier and reason) so the app never decides the tier itself.
2. **Choosing the pet.** For Guardians with several pets, how is the pet picked on claim? Certified-only offers need a pet. Should pets without certification be shown but disabled, with a "Get Bella verified" link to the adoption evidence flow?
3. **Not certified yet.** What does a `certified_only` offer show to a Guardian with no certified pet, or to a signed-out visitor? How do we invite them to verify without implying a promise?
4. **Certified badge.** Where the "Certified Shelter Pet" badge appears (Passport, pet card, offer card), and its wording. It must not imply verification of other Passport fields (product requirement).
5. **Transfer pause (E8).** How to explain the 30-day pause to a new primary Guardian, with the date it ends.
6. **Compassionate transition (E7).** Tone and placement for a family in the transition year: People-side offers stay available at the certified price, Pets-side offers do not. Nothing should feel like a sales prompt.
7. **Revocation (E6).** What the Guardian sees after a revocation (open claims stay valid; new claims get the standard price), and where they can contest it.
8. **Business view (E9).** At redemption the business sees only "Certified Shelter Pet: yes" and the tier. Confirm that the redemption screen shows the applied tier and value clearly enough to honour it at the counter.
9. **Administrator queue (E2).** The review screen for shelter confirmations from unknown contacts, next to the existing adoption-evidence queue, including "approve this shelter contact for the future".
10. **Accessibility.** Tier and certification states must be conveyed in text, not colour alone, at phone, tablet and desktop widths.

## 7. App design for the screen and claim-flow questions

These screens use the [D-045 decisions](../DECISIONS.md#d-045--certified-eligibility-at-claim-time-if-05-design). The public offer defines its benefits and terms. Only an authenticated server preview evaluates the selected pet for this offer, and the claim operation applies the tier and writes claim evidence.

### 1. Preview the tier on the offer detail

Place the signed-in claim panel after the offer's dates and terms. Show the selected pet, applied tier, and concrete benefit together immediately above the claim button. For example: **Bella · Certified benefit · 20% off** or **Standard benefit · 10% off**. Keep the offer's two published benefits labeled for comparison. Use the same benefit formatter for published, previewed, and claimed values.

Reload the preview when the offer version, selected pet, or session changes. While it loads, clear the previous result and disable claiming. On error, keep the choice and show a retry. A business change to the offer or a change in eligibility can occur after preview. The build needs a server contract to refuse a claim when the applied tier, benefit, or offer terms differ from the accepted preview. On that refusal, refresh the preview and ask the Guardian to review the new result before submitting again. The receipt always shows the tier and value recorded on the successful claim.

### 2. Let the Guardian pick the pet

Use one labeled, keyboard-accessible radio group in the claim panel. Start with no pet selected. On offers with a standard tier, include **Claim without a pet** when the offer's other rules allow it, and let a Guardian pick an eligible active pet even if the preview applies the standard tier. On certified-only offers, require a pet and show available pets first. List unavailable pets with the plain reason and any relevant action in a separate text list within the picker so the explanation and link remain reachable. A deceased pet appears only on People-side offers during a server-confirmed transition for this Guardian. Other pet choices come from the signed-in Guardian's active relationships. The app uses the server result for each choice's availability on this offer.

For unverified adoption, link the primary Guardian to **Adoption evidence** in that pet's private Passport. For pending evidence, show **Review pending** and link to its status. For co-Guardians, explain that the primary Guardian can submit evidence. Transfer pauses and other reasons have their own copy and do not point to evidence submission.

### 3. Explain certified-only eligibility before sign-in

Public cards and detail show **Certified shelter pets only**, the value, and the offer terms. Signed-out detail offers **Sign in to check eligibility**, returning to the same public offer after sign-in without putting a pet ID or eligibility information in the return URL. When none of the Guardian's pets can claim, explain why and show the applicable Passport action. When the Guardian has no pet, link to the existing Passport start flow. Use copy such as **Adoption verification can make your pet eligible for certified offers. Each offer has its own terms and availability.** Keep the offer view usable when no claim action is available.

### 4. Label adoption verification on the pet

Use **Certified Shelter Pet** next to the pet's identity on the private Passport and private Guardian pet card when the server confirms canonical adoption verification. Pair the badge with **Shelter adoption verified** in the Passport, near Adoption evidence, so the scope is clear. A separate claim message explains any offer-specific restrictions, including the transfer pause. Public offer cards label the **Certified benefit** or **Certified shelter pets only** and contain no pet verification status.

### 5. Give a date for the transfer pause

In the new primary Guardian's private claim preview, show **Bella’s certified benefit is on hold until {{date}} after a guardianship transfer.** Display the server-supplied end date in the Guardian's locale. Show and permit the standard benefit when that offer has one and the server allows it. A certified-only offer remains unavailable until the preview confirms eligibility. The Passport can still show that the adoption was verified.

### 6. Keep the transition message quiet

Show a short note in the Guardian's private Passport lifecycle section and inline in the claim panel after they choose the pet. Use **Household access continues through {{date}}. You can still use Bella’s certified benefit on eligible People offers.** On Pets offers, explain the scope in the unavailable state only when it helps the Guardian understand an existing selection or deep link. Use the server's transition dates and eligibility decision for the current Guardian. Omit promotional treatment, automatic Marketplace navigation, and countdowns.

### 7. Explain revocation and keep existing claims visible

In the private Passport adoption section, replace the badge with **Adoption verification removed** once the server reports revocation. Explain that open claims still apply under their original terms. The current offer preview shows the standard tier when available or the certified-only refusal. Existing claim details continue to show the tier, value, and expiry captured when the claim was made. Provide **Contact Adoption Support** through the existing Support page for a private review request. The primary Guardian can submit new evidence through the existing Passport flow when allowed. The support link carries no adoption data or document attachments.

### 8. Show the recorded value at the counter

In the authorized redemption screen, place the recorded benefit value and its item or scope next to the redemption status, before the confirmation control. Show **Certified Shelter Pet: yes** and **Applied tier: Certified** for a certified claim, or **Applied tier: Standard** for a standard claim. Use the claim snapshot so a later change to the offer or pet does not change what the business honors. Keep pet and adoption identity, the verification source, dates, documents, and transition or transfer information out of the business eligibility payload and screen.

### 9. Review unknown shelter contacts in Administration

Add a **Shelter confirmations needing review** queue next to **Pending adoption evidence**, using the same administrator access and review patterns. Show the submitted shelter/contact and the confirmation needed for the review. Allow the administrator to verify this adoption or decline it with a reason. When verifying, show a separate, unchecked **Approve this shelter contact for future confirmations** control with the exact organization or contact scope to be trusted. Explain its effect and require explicit confirmation before that approval. The server authorizes and audits both decisions, and the screen acknowledges each saved outcome. The build requires an approved contact-management contract before that option can be enabled.

### 10. Verify accessibility and responsive behavior

Keep the pet choice, preview, and action in that order at 390, 768, and 1280 px. Stack benefit tiles on narrow screens when needed and preserve their labels and reading order. Use text for tiers, verification, unavailability, and the difference between preview and recorded claim. Announce preview changes politely, put refusal text beside the affected control, and keep focus on the selection for background updates. Move focus to the result heading after a final claim and offer keyboard access to retry, verify, and return actions. Verify keyboard operation, visible focus, wrapping and zoom, scoped axe, and reduced motion at all three widths. Exercise signed-out return, multi-pet selection, stale or refused preview, claim refusal, and completed redemption with intercepted tests. Verify signed-in preview-to-claim and admin authorization against a disposable local replay before a future release.

## 8. Build plan after approval (not authorized by this document)

1. **Database (Claude):** the certification helper, the evidence columns, the claim update, the approved-contact list (E2), the co-Guardian cap and the transfer pause, with pgTAP. On a held branch after R3's claim packet.
2. **App (Codex):** a certified badge and tier preview on the offer, pet choice on claim, and the administrator review queue for E2.
3. **Release:** after R3. Supabase Pro (backups) before real Guardian adoption evidence is collected at scale.

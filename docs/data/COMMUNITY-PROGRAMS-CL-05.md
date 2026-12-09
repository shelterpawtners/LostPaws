# CL-05: Connected Communities and the Royal Oak pilot

**Built on `integration` by CB13 ([#442](https://github.com/shelterpawtners/LostPaws/issues/442)), following the founder decisions of 2026-12-08 on [#400](https://github.com/shelterpawtners/LostPaws/issues/400):** migrations `20261208170000` and `20261208170100`, pgTAP `cb13_cl05_royal_oak_locals.sql`, read and write contract in [INTERFACES](../engineering/INTERFACES.md#cl-05-community-programs-and-royal-oak-locals). Differences from the design below, all additive: a platform-controlled `community_programs` registry holds the slug, public name, summary and service area (the migration seeds Royal Oak Locals there; a platform administrator provisions the program organization once with `provision_community_program('royal-oak')`, because an organization needs an accountable creator); geography lives on that row instead of `organization_locations`; a `community_program_stewardships` history records stewards; `organization_relationships.initiated_by_side` records who started a participation.

**Status: APPROVED by the founder 2026-12-06 ([#400](https://github.com/shelterpawtners/LostPaws/issues/400#issuecomment-7463433538)), with the proposed defaults below.** Authority to design: [#325 approval](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7462453479), [#400 activation](https://github.com/shelterpawtners/LostPaws/issues/400#issuecomment-7462461452). Architecture and contract preparation only; no implementation is authorized by this document. Not part of the R4 release candidate.

## Goal

Run a local program such as **Royal Oak Locals** inside the existing platform: one set of accounts, organizations, offers and marketplace. A second community later is configuration (a new program row and its participants), not a new app, database or deployment.

## Decision: a community program is an organization (recommended)

| Option                                                                                                                                             | For                                                                                                                                                                                                                                  | Against                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| **A. The program is an `organizations` row of a new type `community_program`; participation is an `organization_relationships` row (recommended)** | Reuses memberships (program administrators), partner profile (the landing page), `organization_locations` (`service_area`, `regional`) for geography, relationships with status and dates, audit. Two reference rows and one RPC set | Marketplace and partner lists must exclude this type (one filter, tested)               |
| B. New `community_programs`, `community_program_areas`, `community_program_participants` tables                                                    | Explicit names                                                                                                                                                                                                                       | Duplicates membership, profile, location and relationship machinery that already exists |

## Minimal delta

- Reference row: `organization_types` `community_program` ("Community program").
- Reference row: `organization_relationship_types` `community_participant` (directional: participant → program).
- Geography: the program's `organization_locations` rows with `location_type` `service_area` (city, state, postal codes) or `regional`. Geography **suggests** nearby organizations and listings; it never makes an organization a participant.
- Participation: `organization_relationships(source = participant organization, target = program, relationship_type_code = 'community_participant', status pending → active → inactive, starts_at, ends_at)`. Participant role in `notes` is replaced by a constrained `participant_role` column only if the founder needs roles (P-CL05-2); otherwise none.
- A restrictive RLS policy refuses direct client writes of `community_participant` rows (today `relationships_manage` lets a source organization write any relationship). Participation changes only through the RPCs below, so a business cannot declare itself part of a program.
- Directory listings (CL-04) relate to a program by geography only. Unclaimed listings are never shown as participants.

## Interfaces

| RPC                                                                                                 | Who                                                                                                                   | Behaviour                                                                                                                                  |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `public_community_programs()`                                                                       | anon, authenticated                                                                                                   | Active programs: `program_id, slug, name, summary, service_areas` (city/state/postal)                                                      |
| `public_community_participants(p_program_id uuid, p_market_side text = null)`                       | anon, authenticated                                                                                                   | Active participants that are themselves `active` organizations: `organization_id, business_name, organization_type, city, has_live_offers` |
| `public_structured_offers(..., p_community_id uuid = null)`                                         | anon, authenticated                                                                                                   | Existing marketplace RPC gains one optional filter: only offers of active participants of that program. No separate marketplace            |
| `request_community_participation(p_program_id uuid, p_organization_id uuid, p_message text = null)` | owner/administrator of the organization                                                                               | Pending row; idempotent                                                                                                                    |
| `invite_community_participant(p_program_id uuid, p_organization_id uuid)`                           | program administrator                                                                                                 | Pending row the organization must accept                                                                                                   |
| `decide_community_participation(p_relationship_id uuid, p_decision text, p_reason text = null)`     | the side that did not start it (program administrator for requests, organization owner/administrator for invitations) | `accept` → `active`; `decline`; `end` (either side) → `inactive` with `ends_at`. Audited                                                   |

## Access matrix

| Actor                                                          | Programs                                                                      | Participants                                | Participation changes                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------- |
| Anonymous                                                      | Read active                                                                   | Read active participants of active programs | None                                                 |
| Organization owner/administrator                               | Read                                                                          | Read; read own pending                      | Request, accept an invitation, end own participation |
| Program administrator (membership in the program organization) | Read, edit own program profile and areas                                      | Read all states for own program             | Invite, accept requests, end                         |
| Platform administrator                                         | Create programs (create the program organization and its first administrator) | All                                         | All                                                  |

## Acceptance criteria

1. Migration-only change: two reference rows, one restrictive policy, RPCs; clean replay; full pgTAP suite passes.
2. Tests: a business cannot make itself a participant by direct write or by RPC without the program's acceptance; a program cannot add a business without the business's acceptance; ended participation removes it from public lists and the community marketplace filter; `community_program` organizations never appear as businesses in the marketplace, partner lists or offer publishing.
3. A second synthetic program in tests proves programs are isolated from each other.
4. `INTERFACES.md` and types in the same PR. Royal Oak public pages (CX-07) do not depend on this; they can launch as static pages first.

## Founder decisions (2026-12-08, #400)

- **P-CL05-1:** ShelterPawtners starts and runs Royal Oak Locals. A local resident or business can later "adopt" it as **steward**: an administrator membership on the program, granted by ShelterPawtners, with a public "Run by" credit. Either side can end stewardship; ShelterPawtners stays an administrator. For now the program is (a) the Royal Oak landing page for everything pet-related in the city and (b) a page listing the Royal Oak businesses that support the mission (active `community_participant` relationships). Existing Royal Oak partners are invited to join.
- **P-CL05-2:** no participant roles in the pilot.
- **P-CL05-3:** no wording implying city or civic endorsement without written permission.

# Pet data: permitted sources, permission requests and records

Checked 2026-12-29 by reading the linked pages. This is product research, not legal advice; legal review confirms it before launch.

## Rule

Show a pet's name or photo only when we can point to the permission for it. Crediting a source is not permission.

## Source register

| Source                                                                 | What we may do today                                                                          | Conditions                                                                                                                                                                                                                                                                         | Status                             |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Shelter gives it to us (form, export, its software key)                | Names, photos, intake dates, needs                                                            | Written yes; remove on request. Confirm they hold the photo rights                                                                                                                                                                                                                 | **Permitted once they agree**      |
| [RescueGroups.org API](https://rescuegroups.org/api-terms-of-service/) | Show animals and pictures of organizations that share with our key                            | Organization named and linked on each; refresh at least weekly; remove within 1 business day; key stays on the server; privacy policy; disclose any AI use; organization opt-in (kept in writing) before we offer anything beyond listing on its behalf                            | **Permitted with an approved key** |
| Shelter's own website                                                  | Facts (name, count, date we first saw it) with a link, where its terms and robots rules allow | Photos only with their yes: no terms page is not permission                                                                                                                                                                                                                        | Facts: per site. Photos: ask       |
| Petfinder                                                              | Link to their pages                                                                           | Its [API terms](https://www.petfinder.com/public-graphql-api-terms-of-service/), which also cover its pet list widget, require "Powered by Petfinder", forbid commercial purpose and forbid featuring competing listing services on those pages                                    | **Ask first**                      |
| Adopt-a-Pet                                                            | Link; its [search box widgets](https://www.adoptapet.com/public/searchtools)                  | Its [pet list widget](https://adoptapetcom.zendesk.com/hc/en-us/articles/23520776884891-Embed-your-pet-list-widget-iFrame-or-Javascript) is made from the shelter's account for the shelter's site; [terms](https://www.adoptapet.com/terms-of-service) forbid copying and framing | **Ask first**                      |
| Shelter's Facebook or Instagram                                        | Not checked. Meta's official embeds are a candidate                                           | Check Meta's terms and visitor privacy                                                                                                                                                                                                                                             | Not checked                        |

**Correction:** earlier drafts said Petfinder's public API was retired. An older API was; Petfinder publishes terms for a newer GraphQL API. How to get access is not known.

## What the page can show

| Group            | With shelter or RescueGroups data                                   | With facts from their website only                        |
| ---------------- | ------------------------------------------------------------------- | --------------------------------------------------------- |
| New this week    | Intake date within 7 days (RescueGroups date fields to be verified) | "New to their list this week": first seen by us           |
| Waiting longest  | Days since intake                                                   | "On their list at least N weeks". Never "days in shelter" |
| Needs extra love | Only what the shelter flags: senior, medical, bonded pair           | Not shown                                                 |

The first four weeks of weekly reads cannot show long stays, because our history starts then.

## Permission requests

| To                          | Draft                                                                                   | Sender and timing                                                                               |
| --------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| RescueGroups.org            | [Key application](https://rescuegroups.org/services/request-an-api-key/), answers below | Owner. Can apply before registration ("Not incorporated or Self"); answers must then be updated |
| A shelter (Royal Oak first) | Below                                                                                   | Owner, when ready                                                                               |
| Petfinder, Adopt-a-Pet      | [Outreach draft](INTEGRATION-PARTNER-OUTREACH.md)                                       | Owner, after MVP, legal review and registration                                                 |

### RescueGroups application answers

- **Usage:** public. **Features:** lists animals for adoption; provides event calendars; sells or promotes non-animal and animal products and services (the site has a business marketplace, so declare it).
- **AI usage:** answer for what the live service does with their data. Planned: none.
- **Project details:** "Free public pages for Michigan shelters and rescues showing their adoptable pets, needs, drop-off and events. Each pet names and links its organization. We do not charge shelters or adopters for inquiries."
- **Website:** the address where the pets will appear. It is verified.

### Message to a shelter

**Subject:** May we show your pets and needs on a free community page?

Hello [name],

I'm [name] with ShelterPawtners. We are building a free page for [shelter] that shows what you need, where to drop it off, how to foster and which pets are waiting, especially the newest and the longest waiting.

May we show the following? Please reply "yes" to any that apply:

1. Your logo
2. Your pets' names, ages, photos and intake dates, from [your software, export or a 2-minute weekly form]
3. Your wish list, hours and events

You confirm you may share those photos. You can change or withdraw this at any time by writing to [email], and we remove the material within one business day. There is no charge.

[link to sample]

Thank you,
[name] · [email]

## Permission records

One record per organization and source: who said yes, their role, date, exactly what is covered, how it arrived, conditions, review date, and withdrawal date. Keep the records and the original messages in private storage: this repository is public. The database holds only the permission type, date, scope and record reference, and a page shows nothing outside that scope.

Wider research, 2026-12-29, with recommended changes to this document: [PET-DATA-RESEARCH.md](PET-DATA-RESEARCH.md). It recommends replacing the drafted notice wording; the owner has not decided.

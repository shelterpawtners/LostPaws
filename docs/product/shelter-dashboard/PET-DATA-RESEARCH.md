# Get permission first, publish facts now

**Do not plan the shelter pages around Petfinder or Adopt-a-Pet. Build them on three things: facts and links you can publish now, a RescueGroups.org API key, and each shelter's own written yes.** RescueGroups is the only national listing source found whose current terms plainly let a fee-charging outside service show pets, and its Michigan coverage is unknown. No route was found that lets ShelterPawtners copy pet photos or shelter logos without permission, and a disclaimer, credit or takedown link does not change that. The fastest path to full pet cards in the pilot city is asking the shelter. This is product research checked on 29 December 2026, not legal advice.

> Owner direction after this report (2026-12-29): shelters provide or approve their own content; see [the spec](SHELTER-DASHBOARD-SPEC.md). Its "current drafts" notes describe the earlier versions.

## Only one national source is open today

The older Petfinder API [ended on 2 December 2025](https://help.petfinder.com/s/article/Custom-Pet-List-Widget-Transition-Guide). Petfinder publishes [terms for a newer GraphQL API](https://www.petfinder.com/public-graphql-api-terms-of-service/) that **forbid any commercial purpose**, require "Powered by Petfinder" and bar featuring competing pet listing services on those pages. No sign-up route for it was found. Adopt-a-Pet gives its [partner APIs only to select partners under a signed agreement](https://adoptapetcom.zendesk.com/hc/en-us/articles/41654139166107-Adopt-a-Pet-Partner-APIs). Both offer pet list widgets for a shelter's own use ([Petfinder](https://www.petfinder.com/tools-widgets/custom-pet-list/getting-started/), [Adopt-a-Pet](https://adoptapetcom.zendesk.com/hc/en-us/articles/201629944-Pet-list-API-code-for-your-website)), and nothing found offers them to an outside site.

| Source                                                                                                                                                                                                                                             | What it offers                                  | Can ShelterPawtners use it? | What it takes                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------- | ------------------------------------------------- |
| [RescueGroups.org](https://rescuegroups.org/api-terms-of-service/)                                                                                                                                                                                 | API with pets and photos                        | **Yes, with conditions**    | API key; cost and approval criteria not published |
| Petfinder                                                                                                                                                                                                                                          | GraphQL terms; shelter widget                   | Link only                   | Written permission; help@petfinder.com            |
| Adopt-a-Pet                                                                                                                                                                                                                                        | Partner API; shelter widget                     | Link only                   | Signed partner agreement                          |
| [24Petconnect / Petango](https://24petconnect.com/Content/24PetconnectTermsofUseNorthAmerica.pdf)                                                                                                                                                  | Public listings                                 | No commercial reuse         | Written consent; legalcounsel@pethealthinc.com    |
| [Petco Love Lost](https://petcolove.org/lost/partner-application/)                                                                                                                                                                                 | Partner API                                     | No outside feed found       | Application is aimed at shelters                  |
| [Chewy](https://www.chewy.com/app/content/terms), [PetSmart Charities](https://petsmartcharities.org/terms-of-use), [Best Friends](https://bestfriends.org/who-we-are/terms-conditions), [ASPCA](https://www.aspca.org/about-us/legal-information) | Websites                                        | No copying                  | Written consent                                   |
| [Animal Shelter Manager](https://sheltermanager.com/repo/asm3_help/service.html)                                                                                                                                                                   | Documented feed with photos and days in shelter | With the shelter            | Shelter issues access                             |
| [Shelterluv](https://form.jotform.com/243268533362054)                                                                                                                                                                                             | API key the shelter creates                     | With the shelter            | Animals-only key; API terms still unread          |
| [PetPoint](https://hub.werescue.pet/data-access/), [Petstablished](https://wordpress.org/plugins/shelterkit-pets/)                                                                                                                                 | Keys reported by third parties                  | Probably, unverified        | Shelter key; confirm with vendor                  |

Petfinder and Adopt-a-Pet matter most for reach, with RescueGroups a clear third. That ranking is a judgment: the available counts are dated or undated ([Petfinder, more than 11,000 organizations, about 2021](https://www.prnewswire.com/news-releases/with-pet-shelters-reaching-capacity-purina-and-petfinder-urging-families-to-open-their-hearts-and-homes-to-a-new-furry-friend-301380373.html); [RescueGroups, more than 6,200](https://rescuegroups.org/)), and none is Michigan-specific.

RescueGroups lets you [charge for your services but not sell its data](https://rescuegroups.org/api-terms-of-service/). Each pet must name and link its organization. Data must be refreshed at least weekly and removed within one business day on its request. **Organizations must opt in before you offer anything beyond listing their animals**, which likely covers rewards, marketplace tie-ins and report cards. You also may not make an organization register or pay to receive inquiries gathered with its data, which limits the claim-page design. Its [general terms limit use to animal welfare business](https://rescuegroups.org/terms-of-service/), so declare the marketplace in the application. Its [API has an "available date"](https://api.rescuegroups.org/v5/public/docs), not a confirmed intake date.

## Facts, links and official embeds need no one's yes

Copyright [does not protect facts](https://www.law.cornell.edu/supremecourt/text/499/340), so you can state them in your own words. Website terms can still restrict how you collect them.

| Item                                                    | Without permission?                         |
| ------------------------------------------------------- | ------------------------------------------- |
| Shelter name, address, hours, holding period            | Yes; check the source site's terms          |
| Plain link to a shelter's page or listing               | Yes; imply no endorsement                   |
| Annual intake and outcome totals from state reports     | Yes, cited by year; reuse conditions unread |
| Official Facebook or Instagram embed                    | Yes, under Meta's terms                     |
| Pet names and counts read from a shelter's own site     | Only where its terms allow; lawyer question |
| Pet names or counts taken from Petfinder or Adopt-a-Pet | No                                          |
| Pet photos, bios, shelter or county logos               | **No**                                      |

Michigan shelters must [report annual statistics to the state](https://www.michigan.gov/mdard/licensing/animal/shelter), which publishes [per-shelter totals](https://www.michigan.gov/mdard/-/media/Project/Websites/mdard/documents/animals/animal-shelters/2025-Animal-Shelter-Annual-Reports.pdf). These support a report card but not "pets available today". No Michigan open-data feed of animals in custody was found, although [Montgomery County, Maryland publishes one in the public domain](https://data.montgomerycountymd.gov/api/views/e54u-qx42.json), a useful model to show local governments. Skip Shelter Animals Count, whose [data agreement bars commercial use](https://www.shelteranimalscount.org/data-use-agreement) without consent.

Meta's embeds are the quickest way to show a shelter's own pictures. [Meta's embed tool for posts needs no access token](https://developers.facebook.com/blog/post/2026/06/15/tokenless-access-to-meta-oembed-apis/), and the [Page Plugin shows any public Page](https://developers.facebook.com/docs/plugins/page-plugin/), including [Royal Oak Animal Shelter's](https://www.facebook.com/RoyalOakAnimalShelter/). They are display only: you [may not extract or store their content](https://developers.facebook.com/docs/instagram-platform/oembed). Load them on click, review the privacy notice and remove one if the shelter asks.

## Copied photos are the expensive mistake

The plan to show logos and photos as "public information" within your rights should not ship. No such right appeared in the research. Statutory damages for registered works run [$750 to $30,000 per work, more if willful](https://www.copyright.gov/docs/smallclaims/usco-smallcopyrightclaims.pdf). The takedown safe harbor covers [material stored at a user's direction](https://www.law.cornell.edu/uscode/text/17/512), not photos your own weekly job collects. Linking directly to a shelter's image file is also unsettled: a [2026 appeals ruling](https://caselaw.findlaw.com/court/us-5th-circuit/356160.html) and the [Ninth Circuit's different test](https://www.thompsoncoburn.com/insights/instagrams-embedding-tools-and-copyright-ninth-circuits-ruling-explained-102jazs/) leave room, but neither binds Michigan courts. Crediting "local pet finder sites" does not help, because those sites require written consent.

Use this wording for unclaimed pages, subject to legal review: "This page is not affiliated with [shelter]. Facts come from [source], checked [date]. If this is your shelter, claim this page, or ask us to correct or remove it."

## Ask shelters now, platforms after registration

A shelter can hand you its names, photos and intake dates directly, which makes "new this week" and "waiting longest" honest. The written yes should confirm it holds the photo rights, since volunteers often take the pictures. With only website facts, say "first seen on our list", never "days in shelter".

| When               | Action                                                                                                                                              | Result                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Now                | Apply for a [RescueGroups key](https://rescuegroups.org/services/request-an-api-key/), describing the marketplace; ask in writing what needs opt-in | Licensed pets, coverage unknown          |
| Now                | Ask Royal Oak for logo, photos and intake dates by export, software key or short form                                                               | Full pet cards in the pilot city         |
| Before launch      | Publish facts, links, state totals and click-to-load Facebook sections                                                                              | Useful unclaimed pages                   |
| Before launch      | Lawyer reviews automated reading, embeds, page wording and the photo licence                                                                        | Safe go or no-go                         |
| After registration | Request Adopt-a-Pet partnership, then Petfinder permission                                                                                          | Wider reach if approved                  |
| Long term          | Claimed shelters connect their own software or upload a spreadsheet                                                                                 | Data that does not depend on aggregators |

Start software connections with Animal Shelter Manager and Shelterluv, with spreadsheet upload as the fallback. Which software most Michigan shelters use is unknown, so include that question in every outreach message.

## Five changes to the current drafts

| Current draft says                        | Change to                                                                   |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| Notice claims use "within our rights"     | Remove it; use the neutral wording above                                    |
| Facebook and Instagram not checked        | Official embeds are a usable display-only option                            |
| RescueGroups supports "days since intake" | Label it "available since"; the field can be missing or mean something else |
| Michigan Humane's list is readable        | Hold it: its pages reference Petango, whose terms bar commercial reuse      |
| No state statistics source                | Add the state's annual shelter reports                                      |

The draft also lists Adopt-a-Pet's [search box widgets](https://www.adoptapet.com/public/searchtools) as usable; this round did not check them. Oakland County deserves care: its [terms bar reproducing its logos and site content](https://www.oaklandcountymi.gov/government/terms-of-use), although its separate Open Data is freely reusable.

## Conclusion

The strongest shelter pages will come from shelters, not from aggregators. A shelter's consent supplies what no platform offers you: current photos, real intake dates and special needs, with no competitor clause attached. That makes the outreach message and a two-minute update form core product features rather than legal paperwork. Keep each approval, its scope and any withdrawal in private records.

Three unknowns can change this plan: how many local organizations share through RescueGroups, what a lawyer says about automated reading, and what the unread vendor terms allow. Several Petfinder, Adopt-a-Pet, Petco and state pages refused automated reading, so claims about them rest partly on search excerpts. Open them in a browser before relying on them.

# D5: shelter and rescue invitation pack (2027 launch)

**Status: DRAFT for founder review. Nothing here has been sent, scheduled or loaded into any tool.** Tracked on [#513](https://github.com/shelterpawtners/LostPaws/issues/513) (public-data track, step D5). Sending any message, publishing real organization names on the live site and loading listings into production are each owner-gated. This document authorizes none of them.

Sources this draft relies on: [CB15 copy rules](../data/SHELTER-PRELOAD-ROYAL-OAK.md#copy-rules-founder-do-not-imply-the-organization-has-joined), [Soft launch messaging](../product/SOFT-LAUNCH-MESSAGING-DRAFT.md), [Product vision](../product/PRODUCT-VISION.md), [Product requirements](../product/PRODUCT-REQUIREMENTS.md), [Content standards](../design/CONTENT-STANDARDS.md) and [Revenue streams](../business/REVENUE-STREAMS.md). The target list itself (who gets which message, and their contact) is **not** in this repository; see section 4.

## Rules every message in this pack follows

1. **The organization has not joined.** Never call an unclaimed organization a partner, member, participant, or certified, verified, approved or endorsed organization (CB15). Never imply it works with ShelterPawtners, or that adoptions from it earn rewards today.
2. **Planned means planned.** Only claiming the page must work before we send. Everything else a shelter or rescue would use (adoption confirmation, Report Cards, Passports, ShelterCARD offers) is marked planned until it is live in production.
3. **No partnership, discount or outcome claims.** No named businesses, no discount amounts presented as real, no "more adoptions" or "lives saved" promises, no donation or tax claims. Examples are labelled as made-up.
4. **Organization-level contact only.** Write to the address or form the organization publishes for itself. Never to a staff member's or volunteer's personal email, phone or profile.
5. **Every message offers a way out.** "Not interested" and "remove our page" are one reply away, and we honor both.
6. Plain language, no em dashes, no cute pet language, no false urgency. "2027 launch" is a real date reason, not a deadline the organization must meet.

### Placeholders

| Placeholder             | Filled with                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `{{organization_name}}` | Public name exactly as on the listing                                                |
| `{{listing_link}}`      | The organization's public listing page                                               |
| `{{claim_link}}`        | The same page's "Claim this page" entry point                                        |
| `{{sender_name}}`       | The founder's name as the sender (open question Q1)                                  |
| `{{postal_address}}`    | ShelterPawtners' physical mailing address, required in commercial email footers (Q1) |
| `{{removal_contact}}`   | The single "wrong info or remove this page" address (Q2; also open in CB15)          |

---

## 1. Invitation email and follow-ups

### Email 1: the invitation (day 0)

**Subject:** {{organization_name}} already has a free page on ShelterPawtners

> Hello {{organization_name}} team,
>
> I'm {{sender_name}}, founder of ShelterPawtners. We're building a free platform, launching in Michigan in 2027, that is designed to make adopting a shelter pet financially rewarding.
>
> Your organization is already listed, using only information you publish yourselves: {{listing_link}}. The page says plainly that you have not claimed it.
>
> Before we launch, we'd like you to claim it. Claiming lets you:
>
> - correct your details, or ask us to remove the page;
> - confirm adoptions when your adopters ask, through a single-purpose link (planned for launch);
> - when an adoption is confirmed, let the adopter qualify for adoption-exclusive offers from businesses that take part, under each offer's terms (planned).
>
> It costs nothing. No fee, subscription, card or contract. A ShelterPawtners administrator reviews each claim.
>
> Claim your page: {{claim_link}}
>
> If you'd rather not hear from us, reply "no thanks" and we won't write again.
>
> Thank you for the work you do,
> {{sender_name}}
> ShelterPawtners | {{postal_address}}

_About 155 words including the sign-off. Checked against the rules above._

### Email 2: follow-up (about day 7 to 10, only if no reply)

**Subject:** Re: {{organization_name}} already has a free page on ShelterPawtners

> Hello again,
>
> A quick follow-up on your free page: {{listing_link}}.
>
> The most common question is who pays. In short:
>
> - Your organization pays $0, now and at launch.
> - Adopters pay $0 for their account.
> - Businesses pay for their own offers. For example (made up, not a real offer), if a local groomer chose to give adopters $10 off, the groomer gives that $10. You and the adopter pay us nothing.
>
> Claiming takes a short form and an email code: {{claim_link}}. If any detail on the page is wrong, reply and I'll fix it.
>
> "No thanks" also works, and I won't follow up again.
>
> {{sender_name}}
> ShelterPawtners | {{postal_address}}

### Email 3: last note (about day 21, only if no reply)

**Subject:** Last note about your ShelterPawtners page

> Hello {{organization_name}} team,
>
> This is my last note. Your page stays as it is now: public facts only, clearly marked as not claimed, with the source and the date we checked it.
>
> You can claim it any time before or after our 2027 launch: {{claim_link}}. If you'd prefer we remove it, reply "remove" or write to {{removal_contact}}, and we will take it down.
>
> If a 15-minute call would be easier than email, reply with a time that suits you.
>
> Thank you,
> {{sender_name}}
> ShelterPawtners | {{postal_address}}

---

## 2. Short version (contact form or Facebook message)

For organizations whose only public channel is a website contact form or a Facebook Page. Send once, by hand, from the official ShelterPawtners account. No automated Facebook messaging (Meta capabilities are owner-gated). No follow-up unless they reply.

> Hello from ShelterPawtners. We've listed {{organization_name}} on a free page using information you publish: {{listing_link}}. Before our 2027 Michigan launch, we'd like you to claim it so you can correct your details and, once launched, confirm adoptions for your adopters. Claiming is free. Prefer we remove it or don't write again? Just reply. Thank you.

_About 55 words._

---

## 3. "Why join" explainers

One page each, linked from the emails or attached when someone asks for more. Status labels:

- **At claim:** must work in production before the first invitation is sent (send gate in section 4).
- **Planned for launch:** in the approved product requirements, not yet live.
- **Later:** a stated long-term direction, not a launch commitment.

### 3a. Why join: animal shelters

**Your shelter already has a page. Claiming it is free, and it is the first step toward giving every adopter a reason to stay connected.**

ShelterPawtners is being built to make adopting a shelter pet financially rewarding and lifelong care more affordable. It is free for adopters and free for shelters.

| What you get                                                                                                                                                                                                        | Status             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| **Your public page, corrected by you.** Fix your address, phone, email and website, or ask us to remove it.                                                                                                         | At claim           |
| **Adoption confirmation by email.** When an adopter says their pet came from you, you get a secure link that opens only that one request. Confirm, decline or correct the date. You never see their full account.   | Planned for launch |
| **Rewards for your adopters.** A confirmed adoption lets the adopter qualify for the ShelterCARD program: adoption-exclusive offers from businesses that take part, subject to each offer's availability and terms. | Planned for launch |
| **Digital Shelter Report Card.** Record what you know about a pet (personality, care, behavior, compatibility) so it goes home with the pet.                                                                        | Planned for launch |
| **Digital Pet Passport and transfer.** Start a pet's Passport while it is in your care, then hand it to the adopter through a secure transfer that keeps the history and its source.                                | Planned for launch |
| **Your adoption events listed.** Public adoption events and fundraisers appear on the events page with your name and a link to your own page.                                                                       | Planned for launch |
| **Insights** about how adopted pets are doing over time.                                                                                                                                                            | Later              |

**Who pays what**

| Who             | Pays                                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Your shelter    | $0. No fee, subscription, card or contract, to claim or to use the shelter tools above.                                 |
| Your adopters   | $0 for their account. Free access to the core platform is a standing rule.                                              |
| Businesses      | They fund their own offers. Example (made up): a groomer giving adopters $10 off gives that $10 itself.                 |
| ShelterPawtners | Plans to earn from businesses, for example optional paid features. Never by charging shelters or adopters for accounts. |
| Donations       | ShelterPawtners does not accept donations. We encourage people to give to your shelter directly.                        |

**What we will not do.** Sell your data or your adopters' data. Show clinical history in marketing. Name your staff or volunteers on your page. Say you have joined, or that the city or county endorses anything, before you claim.

**For city and county shelters.** Your page names your operator as a fact ("City of Royal Oak shelter"), not as an endorsement. The person who claims it should be authorized by the city or county, and we may ask for a document or a staff confirmation before an administrator approves the claim.

**How to claim.** Open your page, choose "Claim this page", create a free account, enter your role and confirm a code we email to your organization's public address. A ShelterPawtners administrator reviews every shelter claim, so allow a little time.

### 3b. Why join: rescues

**Your rescue already has a page. Claiming it is free, and you don't need a building to use it.**

Most rescues place animals through foster homes rather than a public facility. ShelterPawtners is designed to work the same way for you as for a shelter: what matters is that an adoption came from your rescue, not where the pet was housed.

| What you get                                                                                                                                                                                             | Status             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| **Your public page, corrected by you.** We list only the contact details your rescue publishes for itself. Never foster homes, volunteers or personal phones.                                            | At claim           |
| **Adoption confirmation by email.** When an adopter says their pet came from you, you get a secure link that opens only that one request. Confirm, decline or correct the date.                          | Planned for launch |
| **Rewards for your adopters.** A confirmed adoption lets the adopter qualify for adoption-exclusive offers from businesses that take part, subject to each offer's availability and terms (ShelterCARD). | Planned for launch |
| **What your fosters know goes home with the pet.** Record personality, routines, likes and dislikes on the pet's Digital Shelter Report Card, then hand its Passport to the adopter.                     | Planned for launch |
| **Your adoption events listed.** Adoption days at stores and fundraisers appear on the events page with a link to your own page.                                                                         | Planned for launch |

**Who pays what.** Same as shelters: your rescue pays $0, adopters pay $0 for their account, businesses fund their own offers (made-up example: a trainer giving adopters a free first class covers that class itself), and ShelterPawtners does not accept donations. We encourage people to give to you directly.

**Claiming with a Gmail or Yahoo address.** That's fine. If your rescue's public email is a free address rather than your own domain, your claim may take one extra manual review step.

**You don't need to be MDARD-registered** or have a public address. If you'd rather your page show only a city, a website and an email, tell us.

**How to claim.** Open your page, choose "Claim this page", create a free account, enter your role and confirm a code we email to your rescue's public address. A ShelterPawtners administrator reviews every rescue claim.

---

## 4. Outreach sequence plan

### Send gate (all must be true before the first message)

1. Founder approval of this pack's final copy, recorded on #513 or its successor issue.
2. The organization's listing is live in production with facts a staff member re-checked against its own source (production entry is owner-gated).
3. "Claim this page" works end to end in production for that organization type, including the administrator review step.
4. `{{removal_contact}}` is set and monitored, and a removal sets the listing to `suppressed`.
5. Sender identity, sending mailbox and `{{postal_address}}` decided (Q1).
6. The private tracking sheet exists (below).

### Priority tiers

Tiers match `outreach_priority` in the public-directory research skill.

| Tier | Who                                                                                  | Approach                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| A    | Metro Detroit (Wayne, Oakland, Macomb) or high adoption volume; Royal Oak area first | Founder sends personally, in small batches. Full 3-email sequence. Optional phone call to the public line after email 2. |
| B    | Rest of the Lower Peninsula                                                          | Full 3-email sequence once tier A's first batches show the claim flow and replies are manageable.                        |
| C    | Other (Upper Peninsula and the rest)                                                 | Email 1 and email 3 only, or the short version where email is not published.                                             |

Large regional organizations (for example Michigan Humane) and county shelters get a personal note from the founder rather than the template (Q9).

### Cadence

| Step | Day          | Message                                    | Condition                                     |
| ---- | ------------ | ------------------------------------------ | --------------------------------------------- |
| 1    | 0            | Email 1, or the short version              | Send gate passed                              |
| 2    | 7 to 10      | Email 2                                    | No reply, no claim, no opt-out, not bounced   |
| 3    | about 21     | Email 3 (last)                             | Same                                          |
| Stop | after step 3 | No further outreach until a reply or claim | Their page stays up unless they ask otherwise |

- Batch size: start with 10 to 15 tier A organizations a week, so the founder can answer every reply and the administrator can review claims within a few days. Grow only when that holds.
- Send on weekday mornings. Avoid the week of December 21 to January 2 for any first message.
- Send from one real mailbox, by hand or with mail merge in that mailbox. No bulk email service until volume justifies its cost (Q10).

### What to track (privately, never in this repository)

Keep one private sheet in the founder's restricted workspace (Q11). Organization-level data only.

| Column                                                                                             | Why                                                   |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `listing_id`, public name, type (shelter or rescue), tier                                          | Join to the listing without copying its facts         |
| Channel and the public address or form used                                                        | Prove we wrote only to a published organization route |
| Date of each step sent                                                                             | Run the cadence and stop on time                      |
| Status: no reply, replied, claim started, claimed, declined, opted out, removal requested, bounced | Decide the next step                                  |
| Corrections they sent, and the date fixed                                                          | Keep listings accurate                                |
| Notes (no personal details beyond what is needed to reply)                                         | Context for the next conversation                     |

Useful counts to review weekly, from the sheet only: messages sent, replies, claims started, claims approved, opt-outs and removals, by tier. These are outreach measures, not impact results, and are not for public claims.

### Opt-out and removal path

| They say                                                                          | We do                                                                                                                                                                                 | Within          |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| "No thanks", "stop", or any request not to be contacted                           | Mark opted out. Add the organization to the private do-not-contact list. No further messages from any channel. Reply once to confirm.                                                 | 2 business days |
| "Remove our page" (reply, `{{removal_contact}}`, or the link on the listing page) | Set the listing `suppressed` with `set_directory_listing_status`. Keep it on the do-not-contact list so research and the weekly refresh never re-add it. Reply to confirm it is down. | 2 business days |
| "This detail is wrong"                                                            | Fix it from their own source, update the checked date, reply to confirm.                                                                                                              | 2 business days |
| Bounce or no such address                                                         | Mark bounced. Re-check the organization's own site for a current address once. Do not guess staff addresses.                                                                          | Next batch      |

Every email carries the sender's name, an accurate subject, `{{postal_address}}` and a plain way to opt out. These match the FTC's [CAN-SPAM compliance guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business), which also applies to business-to-business email and requires opt-outs to be honored within 10 business days; our 2-day target is stricter. Confirm with the legal review checklist before sending (Q14).

---

## 5. Open questions for the founder

Each has a recommended default so work can continue if you agree.

| #   | Question                                                                                                                    | Recommended default                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Who is the sender, from which mailbox, and what postal address goes in the footer?                                          | You, by name, from a ShelterPawtners-domain mailbox; a PO box or registered business address rather than a home address.          |
| Q2  | One address for "wrong info or remove this page" (also open in CB15)?                                                       | A dedicated alias on the ShelterPawtners domain that you monitor.                                                                 |
| Q3  | Name a launch month, or keep "2027"?                                                                                        | Keep "2027" until the date is firm.                                                                                               |
| Q4  | Is "launching in Michigan in 2027" accurate for how you want to describe scope?                                             | Yes; it matches the Michigan pre-load.                                                                                            |
| Q5  | Are made-up examples ("a groomer giving $10 off") acceptable, or should money examples avoid amounts?                       | Keep them, always labelled as made up. They answer "who pays" faster than prose.                                                  |
| Q6  | Mention RAVE Shelter Hero Vendor (5% of eligible sales to shelters) or the founding-business offer to shelters?             | No. Both depend on unresolved giving and money gates (OD-004, OD-007) and would read as a donation promise.                       |
| Q7  | Is a listing allowed to go live in production before the organization replies? (The emails assume the page already exists.) | Yes, under CB15 copy rules, since that is the premise of "claim your page". If not, rewrite email 1 as "we'd like to list you".   |
| Q8  | City and county shelters: write to the shelter's own address or the city's communications office?                           | The shelter's published address first; the city office only if the shelter has none.                                              |
| Q9  | Large or regional organizations (Michigan Humane and similar): template or personal note?                                   | Personal note from you, plus a short call request.                                                                                |
| Q10 | Sending tool?                                                                                                               | The ShelterPawtners mailbox with manual sends or its built-in mail merge. No paid bulk-mail service until tier B volume needs it. |
| Q11 | Where does the private tracking sheet live?                                                                                 | A private sheet in your business workspace, not shared beyond people who send or review claims.                                   |
| Q12 | Three touches, then stop?                                                                                                   | Yes. Tier C gets two.                                                                                                             |
| Q13 | Phone calls for tier A?                                                                                                     | Optional, after email 2, to the organization's published public line only.                                                        |
| Q14 | Legal review: does outreach copy go through the owner legal review checklist before the first send?                         | Yes, alongside the listing page copy.                                                                                             |
| Q15 | When should the first batch go out?                                                                                         | The first weekday after January 5, 2027 on which the send gate is fully met.                                                      |

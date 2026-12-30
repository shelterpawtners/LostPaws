import type { Placement } from "../../lib/sheltercard-book";

/**
 * Sponsored (paid) placements in the Offer Rewards Book (issue 610, OD-003 as
 * amended 2026-12-15). Static and owner-placed by hand: no auction, no
 * billing and no admin UI in v1. Each entry needs the owner's approval link.
 *
 * Empty by default, which hides the Sponsored box. An entry whose offer is
 * not live this month is ignored; at most two show. A placement never
 * changes the reward, the booklet order or Featured.
 *
 * Example: { month: "2026-12", offerId: "<offer uuid>", approval: "<link>" }
 */
export const placements: readonly Placement[] = [];

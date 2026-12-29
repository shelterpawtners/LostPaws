/**
 * Types of offers for people a Guardian can say they want to hear about
 * (issue 746, owner-approved list 2026-12-29). A saved choice, not alert
 * consent. The codes match the check in
 * supabase/migrations/20261229160000_sh1_guardian_details_and_offer_interests.sql.
 */
export const offerInterests = [
  ["restaurants", "Restaurants and cafes"],
  ["groceries", "Groceries and food shops"],
  ["shopping_gifts", "Shopping and gifts"],
  ["hair_beauty", "Hair and beauty"],
  ["fitness_wellness", "Fitness and wellness"],
  ["home_garden", "Home and garden"],
  ["car_care", "Car care"],
  ["events_entertainment", "Events and entertainment"],
  ["travel_hotels", "Travel and hotels"],
  ["classes_hobbies", "Classes and hobbies"],
] as const;

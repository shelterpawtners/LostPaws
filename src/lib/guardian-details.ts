/** `12345` or `12345-6789`; the same rule as the database. */
export const zipPattern = "[0-9]{5}(-[0-9]{4})?";

/**
 * A starting point for someone whose name was saved as one field. Only a
 * two-word name has an obvious split; anything else is left for them to type.
 * Never save this without the person seeing it.
 */
export function suggestNames(fullName: string) {
  const words = fullName.trim().split(/\s+/);
  return words.length === 2
    ? { first_name: words[0]!, last_name: words[1]! }
    : { first_name: "", last_name: "" };
}

export const usStates =
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP VI".split(
    " ",
  );

// Providers that anyone can sign up to, or that host many organizations. An
// address on one of these proves nothing unless it is the listed address.
const shared = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "gmx.com",
  "mail.com",
  "zoho.com",
  "comcast.net",
  "att.net",
  "sbcglobal.net",
  "verizon.net",
  "charter.net",
  "facebook.com",
  "instagram.com",
  "google.com",
  "yelp.com",
  "petfinder.com",
  "adoptapet.com",
  "wixsite.com",
  "wix.com",
  "squarespace.com",
  "godaddysites.com",
  "weebly.com",
  "wordpress.com",
];

const own = (domain: string) =>
  !!domain && !shared.some((s) => domain === s || domain.endsWith(`.${s}`));

function host(website: string) {
  try {
    const url = website.includes("://") ? website : `https://${website}`;
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** How a claimant's sign-in email compares with what the listing publishes. */
export function claimEmailCheck(
  claimant: string | null,
  listed: string | null,
  website: string | null,
) {
  const email = claimant?.trim().toLowerCase() ?? "";
  const listedEmail = listed?.trim().toLowerCase() ?? "";
  if (!email) return "No sign-in email to compare.";
  if (email === listedEmail) return "Matches the listed email.";
  const domain = email.split("@")[1] ?? "";
  if (own(domain)) {
    if (domain === listedEmail.split("@")[1])
      return "Same email provider as the listed email.";
    if (domain === host(website ?? ""))
      return "Same domain as the listing’s website.";
  }
  if (!listedEmail && !website)
    return "Nothing on the listing to compare. Look up the official address.";
  return "Does not match the listing.";
}

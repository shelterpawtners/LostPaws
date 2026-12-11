/**
 * The listing page an emailed claim link returns to (CL-08). It keeps the
 * listing's own claim address and adds the role, so the claim can finish on
 * whichever device opens the link.
 */
export function claimLinkReturnPath(claimReturn: string, role: string) {
  const [pathname, query = ""] = claimReturn.split("?");
  const params = new URLSearchParams(query);
  params.set("finish", "email");
  params.set("role", role.trim());
  return `${pathname}?${params}`;
}

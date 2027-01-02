// A confirmation link works once. Opening it again, or after it expires, sends
// the visitor back with this error in the address. It is read here, before the
// auth client starts and before any redirect drops it.
let failed =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.hash.slice(1)).get("error_code") ===
    "otp_expired";

export const emailLinkFailed = () => failed;
export const clearEmailLinkFailed = () => {
  failed = false;
};

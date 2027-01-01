import { useEffect, useState } from "react";

export const PHONE_QUERY = "(max-width: 639.98px)";
export const isPhone = () => window.matchMedia?.(PHONE_QUERY).matches === true;

/** True on a phone-width screen, and follows a resize or rotation. */
export function usePhone() {
  const [phone, setPhone] = useState(isPhone);
  useEffect(() => {
    const query = window.matchMedia?.(PHONE_QUERY);
    if (!query) return;
    const update = () => setPhone(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

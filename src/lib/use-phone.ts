export const PHONE_QUERY = "(max-width: 639.98px)";
export const isPhone = () => window.matchMedia?.(PHONE_QUERY).matches === true;

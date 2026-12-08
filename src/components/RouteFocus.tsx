import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import {
  invitationPath,
  invitationToken,
} from "../lib/guardianship-invitation-link";

/**
 * Puts each new page at the top and moves focus into it.
 *
 * React Router keeps the window's scroll position across route changes, so
 * following a footer link while scrolled to the bottom landed the visitor on
 * the next page already scrolled past its heading, and they had to scroll up
 * themselves.
 *
 * Deliberate exceptions, so this helps rather than fights the visitor:
 *   - A hash link (`/learn/passport#steps`) is an explicit request for a spot
 *     partway down a page, so it is honoured instead of overridden.
 *   - Back and forward should return you where you were, so only pushed
 *     navigations reset.
 *   - A query-string change is a filter on the page you are already reading —
 *     the marketplace audience buttons, for instance — so it must not yank
 *     you to the top mid-interaction.
 *
 * Focus moves to the #main landmark as well as scrolling, because a keyboard
 * or screen-reader user is otherwise left where the old page had them.
 */
export function RouteFocus() {
  const { pathname, search, hash, key } = useLocation();
  const navigationType = useNavigationType();
  const previousLocation = useRef<{
    pathname: string;
    search: string;
    hash: string;
    key: string;
  } | null>(null);

  useEffect(() => {
    const previous = previousLocation.current;
    previousLocation.current = { pathname, search, hash, key };

    // Let the browser restore position on back/forward.
    const petsAnchor = pathname === "/dashboard" && hash === "#guardian-pets";
    if (
      navigationType === "POP" &&
      (!petsAnchor || (previous && previous.key !== key))
    )
      return;

    // A query-only change (filters, audience choice) is not a new page.
    if (
      previous?.pathname === pathname &&
      previous.hash === hash &&
      (!petsAnchor || previous.search !== search)
    )
      return;
    const behavior = "auto";

    const inviteFragment =
      (pathname === invitationPath || pathname === "/login") &&
      invitationToken(hash);
    if (hash && !inviteFragment) {
      function focusAnchor() {
        const target = document.getElementById(hash.slice(1));
        if (!target) return false;
        target.scrollIntoView({ behavior, block: "start" });
        if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
        target.focus({ preventScroll: true });
        return true;
      }
      if (focusAnchor()) return;
      if (petsAnchor) {
        // The destination is rendered only once the active role is verified.
        const observer = new MutationObserver(() => {
          if (focusAnchor()) observer.disconnect();
        });
        observer.observe(document.getElementById("root") ?? document.body, {
          childList: true,
          subtree: true,
          attributeFilter: ["id"],
        });
        return () => observer.disconnect();
      }
    }

    window.scrollTo({ top: 0, left: 0, behavior });
    const main = document.getElementById("main");
    if (main) main.focus({ preventScroll: true });
  }, [pathname, search, hash, key, navigationType]);

  return null;
}

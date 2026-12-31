import { Suspense, lazy, type ComponentType } from "react";
import { LoadingState } from "../components/LoadingState";

const RELOADED = "sp-page-reload:";
const RETRY_AFTER_MS = 10 * 60 * 1000;

/**
 * A site update removes the page files an open tab still points at. Reload once
 * to pick up the new ones. The mark in sessionStorage stops a reload loop when
 * the file still fails afterwards, and without storage we never reload.
 */
export async function loadOrReload<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (!markForReload(error)) throw error;
    window.location.reload();
    // Keep the loading state on screen until the browser leaves the page.
    return new Promise<T>(() => {});
  }
}

function markForReload(error: unknown) {
  // Offline, a reload would swap the site for the browser's error page.
  if (navigator.onLine === false) return false;
  try {
    const key = `${RELOADED}${window.location.pathname}:${String(error)}`;
    const last = Number(window.sessionStorage.getItem(key));
    if (last && Date.now() - last < RETRY_AFTER_MS) return false;
    window.sessionStorage.setItem(key, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/**
 * Loads a route's page code only when the route is opened (CB19, issue 442).
 * The Suspense boundary sits inside the page, so the site shell and the
 * #main landmark stay mounted and RouteFocus keeps working while it loads.
 */
export function lazyPage<P extends object>(
  load: () => Promise<ComponentType<P>>,
) {
  const Lazy = lazy(async () => ({
    default: await loadOrReload(load),
  })) as unknown as ComponentType<P>;
  function LazyPage(props: P) {
    return (
      <Suspense fallback={<LoadingState>Loading…</LoadingState>}>
        <Lazy {...props} />
      </Suspense>
    );
  }
  return LazyPage;
}

import { Suspense, lazy, type ComponentType } from "react";
import { LoadingState } from "../components/LoadingState";

/**
 * Loads a route's page code only when the route is opened (CB19, issue 442).
 * The Suspense boundary sits inside the page, so the site shell and the
 * #main landmark stay mounted and RouteFocus keeps working while it loads.
 */
export function lazyPage<P extends object>(
  load: () => Promise<ComponentType<P>>,
) {
  const Lazy = lazy(async () => ({
    default: await load(),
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

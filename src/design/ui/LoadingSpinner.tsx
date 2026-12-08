import { useEffect, useState } from "react";

/**
 * Brand loader (sp-anim-07). Renders nothing for the first 300 ms so quick
 * loads never flash a spinner; the status region is present from the start
 * so screen readers hear the label once it appears.
 */
export function LoadingSpinner({
  label = "Loading",
  visibleLabel = false,
  delayMs = 300,
  center = false,
}: {
  label?: string;
  visibleLabel?: boolean;
  delayMs?: number;
  center?: boolean;
}) {
  const [shown, setShown] = useState(delayMs <= 0);
  useEffect(() => {
    if (delayMs <= 0) return;
    const timer = window.setTimeout(() => setShown(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);
  return (
    <div
      className={["sp-spinner", center && "sp-spinner--center"]
        .filter(Boolean)
        .join(" ")}
      role="status"
    >
      {shown && (
        <>
          <img
            src={`${import.meta.env.BASE_URL}brand/sp/sp-anim-07-loader.svg`}
            width={40}
            height={38}
            alt=""
          />
          <span className={visibleLabel ? undefined : "sp-visually-hidden"}>
            {label}
          </span>
        </>
      )}
    </div>
  );
}

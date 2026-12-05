import { useEffect, useRef } from "react";

// Every blocking form on the site rendered the same quiet <p role="status">
// for both success and failure text, so an invalid password or a failed
// submit looked identical to a neutral confirmation message. This makes a
// failure visually unmistakable and moves screen-reader focus to it, without
// changing the neutral/success case anywhere it is used today.
export function FormStatus({
  message,
  isError = false,
}: {
  message: string;
  isError?: boolean;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const alert = isError && !!message;
  useEffect(() => {
    if (alert) ref.current?.focus();
  }, [alert, message]);
  return (
    <p
      ref={ref}
      role={alert ? "alert" : "status"}
      aria-live={alert ? "assertive" : "polite"}
      aria-atomic="true"
      tabIndex={alert ? -1 : undefined}
      className={`formStatus${alert ? " formStatusError" : ""}`}
    >
      {message}
    </p>
  );
}

import type { ReactNode } from "react";

/** Label and value pairs; pairs with no value are left out. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="workspaceFacts">
      {items
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

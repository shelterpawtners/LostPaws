import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  AccountSectionNav,
  type AccountSectionNavItem,
} from "./AccountSectionNav";

const guardian = { id: "guardian", label: "Shelter pet Guardian" };
const pawtner = { id: "pawtner", label: "Pawtner" };
const shelter = { id: "shelter", label: "Shelter staff" };

function renderRoles(items: AccountSectionNavItem[], activeId: string) {
  return renderToStaticMarkup(
    <AccountSectionNav
      items={items}
      activeId={activeId}
      onSelect={() => {}}
      label="Your roles"
    />,
  );
}

it("omits navigation and its toggle when there are no roles", () => {
  expect(renderRoles([], "")).toBe("");
});

it("names the toggle for the only role when the selected role is absent", () => {
  const markup = renderRoles([guardian], "unknown");
  expect(markup).toContain('role="navigation" aria-label="Your roles"');
  expect(markup).toContain(
    '<span class="accountSectionNavToggleLabel">Shelter pet Guardian</span>',
  );
});

it("names the toggle for the selected role when there are several roles", () => {
  const markup = renderRoles([guardian, pawtner, shelter], pawtner.id);
  expect(markup).toContain(
    '<span class="accountSectionNavToggleLabel">Pawtner</span>',
  );
  expect(markup.match(/aria-current="true"/g)).toHaveLength(1);
  expect(markup).toMatch(/aria-current="true"[^>]*>Pawtner<\/button>/);
});

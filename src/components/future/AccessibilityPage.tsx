import {
  Accessibility,
  AlertTriangle,
  Keyboard,
  MessageSquareWarning,
  MonitorSmartphone,
  PauseCircle,
} from "lucide-react";
import { FutureOutline } from "./FutureOutline";

export function AccessibilityPage() {
  return (
    <FutureOutline
      eyebrow="Accessibility"
      title="Accessibility statement"
      lead="ShelterPawtners should work for every Guardian, shelter and business partner, whatever device, input method or assistive technology they use. This outline describes the statement we plan to publish and the standard we are working toward."
      status={null}
      sections={[
        {
          heading: "Our commitment",
          icon: Accessibility,
          summary:
            "Accessibility is part of how we build each page, not a later add-on.",
          items: [
            "Check new and changed pages for accessibility before release",
            "Write in plain language, especially for eligibility, offers and money",
            "Treat reported barriers as defects to fix, not feature requests",
          ],
        },
        {
          heading: "Target standard: WCAG 2.2 AA",
          icon: MonitorSmartphone,
          summary:
            "We are working toward WCAG 2.2 Level AA. We will not claim conformance until it has been tested and verified.",
          items: [
            "Strong text contrast, including white text on dark and coloured fills",
            "Layouts that reflow on phone, tablet and desktop without losing content",
            "Text that can be resized and zoomed without breaking pages",
            "Form fields with visible labels and clear error messages",
          ],
        },
        {
          heading: "Keyboard and screen readers",
          icon: Keyboard,
          items: [
            "Every link, button and form control reachable by keyboard",
            "A visible focus indicator so you always know where you are",
            "Meaningful headings, landmarks and labels for screen readers",
            "Icons that are decorative are hidden from assistive technology",
          ],
        },
        {
          heading: "Reduced motion",
          icon: PauseCircle,
          items: [
            "Animations and transitions respect your system's reduced-motion setting",
            "No content that flashes or depends on motion to be understood",
          ],
        },
        {
          heading: "Report a barrier",
          icon: MessageSquareWarning,
          summary:
            "If something stops you from using the site, tell us through the Support page.",
          items: [
            "Describe the page, what you were trying to do and what happened",
            "Mention the device, browser and any assistive technology you use",
            "We plan to acknowledge reports and share how we will address them",
          ],
        },
        {
          heading: "Known limitations",
          icon: AlertTriangle,
          planned: true,
          summary:
            "We will list known issues here honestly, with planned fixes, once a full review is complete.",
          items: [
            "Some pages, including this one, are outlines of planned features",
            "Third-party content and documents may not yet meet the same standard",
            "A full accessibility audit is planned before the statement is published",
          ],
        },
      ]}
      primary={{ label: "Report a barrier", to: "/support" }}
      secondary={{ label: "Learn how it works", to: "/learn" }}
      related={[
        { label: "Support", to: "/support" },
        { label: "FAQ", to: "/faq" },
        { label: "Terms", to: "/terms" },
        { label: "About ShelterPawtners", to: "/about" },
      ]}
    />
  );
}

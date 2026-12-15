/** Main navigation. Entries with items open a dropdown (scale 0.9 to 1, as in the UI reference). */
export type NavItem = { label: string; href: string; items?: { href: string; label: string; note: string }[] };
export const NAV: NavItem[] = [
  {
    label: "Tape",
    href: "/tape",
    items: [
      { href: "/tape", label: "Liquidation tape", note: "Every Liquidate event, newest first" },
      { href: "/tape?filter=baddebt", label: "Bad debt", note: "Liquidations that left a loss to lenders" },
      { href: "/near", label: "Close to liquidation", note: "Aggregate only, no addresses" },
    ],
  },
  {
    label: "Ledger",
    href: "/day",
    items: [
      { href: "/day", label: "Daily roots", note: "One Merkle root per closed UTC day" },
      { href: "/evidence", label: "Evidence", note: "Contract, deploy and team transactions" },
    ],
  },
  { label: "Method", href: "/method" },
  { label: "Roadmap", href: "/roadmap" },
  { label: "Token", href: "/token" },
];

/** Public routes for the sitemap (day and market pages are added from the tape). */
export const ROUTES = ["/", "/tape", "/near", "/day", "/evidence", "/method", "/roadmap", "/token"];

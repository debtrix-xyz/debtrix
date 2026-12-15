import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CaPill } from "@/components/site/CaPill";
import { Logo } from "@/components/site/Mark";
import { GithubIcon, XIcon } from "@/components/site/Icons";

const COLS = [
  { title: "Tape", links: [["/tape", "Liquidations"], ["/tape?filter=baddebt", "Bad debt"], ["/near", "Close to liquidation"]] },
  { title: "Ledger", links: [["/day", "Daily roots"], ["/evidence", "Evidence"], ["/method", "Method"]] },
  { title: "Project", links: [["/roadmap", "Roadmap"], ["/token", "Token"], ["/llms.txt", "llms.txt"]] },
  { title: "Open data", links: [["/api/tape", "/api/tape"], ["/api/near", "/api/near"], ["/api/proof", "/api/proof"], ["/api/health", "/api/health"]] },
] as const;

/* Tile art: simple outlines in the brand green at low opacity, drawn for this site. */
const Cells = () => (
  <svg className="art" viewBox="0 0 6 6" fill="currentColor" aria-hidden="true">
    {[[0, 0], [1, 0], [2, 0], [0, 1], [3, 1], [0, 2], [3, 2], [0, 3], [1, 3], [2, 3]].map(([x, y]) => (
      <rect key={`${x}${y}`} x={x + 0.05} y={y + 0.05} width="0.9" height="0.9" />
    ))}
    <rect x="4.2" y="4.2" width="0.9" height="0.9" />
  </svg>
);
const Bars = () => (
  <svg className="art" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="2" y="13" width="4" height="9" />
    <rect x="8" y="8" width="4" height="14" />
    <rect x="14" y="3" width="4" height="19" />
    <rect x="20" y="16" width="3" height="6" />
  </svg>
);
const Tree = () => (
  <svg className="art" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <rect x="9" y="2" width="6" height="4" />
    <rect x="3" y="11" width="6" height="4" />
    <rect x="15" y="11" width="6" height="4" />
    <rect x="1" y="19" width="4" height="3" />
    <rect x="7" y="19" width="4" height="3" />
    <path d="M12 6v3H6v2M12 9h6v2M6 15v2H3v2M6 17h3v2" />
  </svg>
);

export function SiteFooter() {
  return (
    <footer className="cx-footer">
      <div className="cx-wrap grid gap-16">
        <div className="dx-tiles">
          <Link href="/method" className="dx-tile">
            <span className="cx-label">Method</span>
            <span className="t">How each figure on the tape is measured</span>
            <Cells />
          </Link>
          <Link href="/tape" className="dx-tile">
            <span className="cx-label">Tape</span>
            <span className="t">Every liquidation, newest first</span>
            <Bars />
          </Link>
          <Link href="/day" className="dx-tile">
            <span className="cx-label">Ledger</span>
            <span className="t">Rebuild a day and check its root</span>
            <Tree />
          </Link>
          <Link href="/evidence" className="dx-tile">
            <span className="cx-label">Evidence</span>
            <span className="t">Contract code, deploy state and every team transaction</span>
          </Link>
        </div>
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div className="grid content-start gap-6">
            <Link href="/" aria-label="DEBTRIX home" className="w-fit">
              <Logo size={30} text={26} />
            </Link>
            <p className="max-w-[420px] text-[15px] leading-6 text-[var(--color-muted)]">{BRAND.heroLine}. Data, not advice.</p>
            <div className="grid gap-2">
              <span className="cx-label">Token address</span>
              <CaPill testid="ca-pill-footer" />
            </div>
            {BRAND.hasX || hasGithub ? (
              <div className="flex gap-3">
                {BRAND.hasX ? (
                  <a className="cx-btn round" href={BRAND.x} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} on X`}>
                    <XIcon size={20} />
                  </a>
                ) : null}
                {hasGithub ? (
                  <a className="cx-btn round" href={BRAND.github} target="_blank" rel="noreferrer" aria-label="Source code">
                    <GithubIcon size={20} />
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-10 sm:grid-cols-4">
            {COLS.map((c) => (
              <div key={c.title}>
                <h3 className="cx-label">{c.title}</h3>
                <nav aria-label={c.title} className="cx-footer-links mt-5">
                  {c.links.map(([href, label]) =>
                    href.startsWith("/api") || href.endsWith(".txt") ? (
                      <a key={href} href={href}>
                        {label}
                      </a>
                    ) : (
                      <Link key={href} href={href}>
                        {label}
                      </Link>
                    ),
                  )}
                </nav>
              </div>
            ))}
          </div>
        </div>
        <div className="grid gap-3 border-t border-white/[0.08] pt-6 text-[13.5px] leading-5 text-[var(--color-dim)]">
          <p>
            {BRAND.name} reads the Liquidate events of the Morpho Blue lending markets on {CHAIN.name} (chain {CHAIN.id}). Data, not advice: a figure
            here is not a recommendation, and a clean result in any check on this site is not a safety guarantee. Source code under the MIT license.
          </p>
          <p>© 2026 {BRAND.name}</p>
        </div>
      </div>
    </footer>
  );
}

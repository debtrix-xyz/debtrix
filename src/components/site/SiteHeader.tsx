"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "@/config/nav";
import { BRAND, TOKEN } from "@/config/brand";
import { Logo } from "@/components/site/Mark";
import { CloseIcon, MenuIcon } from "@/components/site/Icons";
import { NavWallet } from "@/components/wallet/WalletButton";

/*
 * Fixed 72px bar with a translucent fill and a 16px blur (UI reference): logo, text links with a growing underline (two open a
 * dropdown that scales in from 0.9), then the token address state and the wallet button at the right.
 */
export function SiteHeader() {
  const path = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const active = (href: string) => path === href || path.startsWith(href + "/") || (href === "/tape" && path.startsWith("/market/"));
  return (
    <header className="cx-header" data-testid="site-header">
      <div className="cx-wrap cx-header-in">
        <div className="flex min-w-0 items-center gap-10">
          <Link href="/" className="shrink-0" aria-label="DEBTRIX home">
            <Logo size={22} text={19} />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-8 lg:flex">
            {NAV.map((n) =>
              n.items ? (
                <div key={n.label} className="dx-dd relative">
                  <Link href={n.href} className="dx-navlink" aria-current={active(n.href) ? "page" : undefined}>
                    {n.label}
                  </Link>
                  <div className="dx-drop">
                    {n.items.map((i) => (
                      <Link key={i.href} href={i.href}>
                        {i.label}
                        <small>{i.note}</small>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : (
                <Link key={n.href} href={n.href} className="dx-navlink" aria-current={active(n.href) ? "page" : undefined}>
                  {n.label}
                </Link>
              ),
            )}
          </nav>
        </div>
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/token" className="dx-navlink hidden xl:inline" data-testid="ca-pill">
            {BRAND.symbol} CA: <span className="cx-mono">{TOKEN.isLive ? `${BRAND.ca.slice(0, 6)}…${BRAND.ca.slice(-4)}` : "TBA"}</span>
          </Link>
          <button type="button" className="cx-iconbtn lg:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="menu-button">
            {open ? <CloseIcon size={16} /> : <MenuIcon size={16} />}
          </button>
          <NavWallet />
        </div>
      </div>
      {open ? (
        <nav aria-label="Main" className="cx-sheet lg:hidden" data-testid="mobile-menu">
          <div className="grid gap-1">
            {NAV.flatMap((n) => (n.items ? n.items.map((i) => ({ href: i.href, label: i.label })) : [{ href: n.href, label: n.label }])).map((n) => (
              <Link key={n.href} href={n.href} className="cx-pill justify-start border-0" aria-current={active(n.href) ? "page" : undefined}>
                {n.label}
              </Link>
            ))}
            <Link href="/token" className="cx-pill h-auto min-w-0 justify-start py-2 [overflow-wrap:anywhere]">
              {BRAND.symbol} CA: {TOKEN.isLive ? BRAND.ca : "TBA"}
            </Link>
          </div>
        </nav>
      ) : null}
    </header>
  );
}

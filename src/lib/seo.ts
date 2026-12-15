import type { Metadata } from "next";
import { BRAND, CHAIN, DOMAIN_LIVE, hasGithub } from "@/config/brand";
import { ledgerSentence } from "@/config/contracts";

/** Share image version: bump when src/app/opengraph-image.jpg changes. */
export const OG_V = "1e875e41";
export const OG_ALT = `${BRAND.name}: the liquidation tape for the Morpho Blue lending markets on ${CHAIN.name}.`;

export const HOME_TITLE = `${BRAND.name} | Liquidation tape for lending markets on ${CHAIN.name}`;
export const HOME_DESCRIPTION = `Every liquidation on the Morpho Blue lending markets of ${CHAIN.name}: collateral seized, debt repaid, the liquidator's discount against Chainlink prices, the caller and any bad debt. Rebuild the latest one in your browser. Data, not advice. ${ledgerSentence()}`;

export function pageMeta({ path, title, description, noindex = false }: { path: string; title: string; description: string; noindex?: boolean }): Metadata {
  const url = `${BRAND.url}${path === "/" ? "" : path}`;
  const images = [{ url: `/opengraph-image.jpg?v=${OG_V}`, width: 1200, height: 630, alt: OG_ALT }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", url, siteName: BRAND.name, title, description, locale: "en_US", images },
    twitter: {
      card: "summary_large_image",
      ...(BRAND.hasX ? { site: BRAND.xHandle, creator: BRAND.xHandle } : {}),
      title,
      description,
      images: [{ url: `/opengraph-image.jpg?v=${OG_V}`, alt: OG_ALT }],
    },
    // Page metadata replaces the layout's robots field, so the not-live noindex must be repeated here (never undefined).
    ...(noindex || !DOMAIN_LIVE ? { robots: { index: false, follow: true } } : {}),
  };
}

export const siteLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: BRAND.name,
  url: BRAND.url,
  description: HOME_DESCRIPTION,
  ...(BRAND.hasX || hasGithub ? { sameAs: [...(BRAND.hasX ? [BRAND.x] : []), ...(hasGithub ? [BRAND.github] : [])] } : {}),
  about: { "@type": "Thing", name: `Liquidations on lending markets on ${CHAIN.name}` },
};

/** JSON-LD as an inline script body; "<" escaped so text can never close the tag. */
export const ldJson = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });

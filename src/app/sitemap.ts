import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";
import { ROUTES } from "@/config/nav";
import tape from "@/data/tape.json";
import { dayLabel, dayOf } from "@/lib/tape/leaf";

/* Static routes, every market with a liquidation, and every day with one (from the stored history). */
export default function sitemap(): MetadataRoute.Sitemap {
  const t = tape as unknown as { markets: Record<string, unknown>; liquidations: { ts: number }[] };
  const days = [...new Set(t.liquidations.map((l) => dayOf(l.ts)))];
  return [
    ...ROUTES.map((p) => `${BRAND.url}${p === "/" ? "" : p}`),
    ...Object.keys(t.markets).map((id) => `${BRAND.url}/market/${id}`),
    ...days.map((d) => `${BRAND.url}/day/${dayLabel(d)}`),
  ].map((url) => ({ url }));
}

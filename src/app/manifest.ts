import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.name,
    description: `Every Morpho market on ${BRAND.chainName} that takes a stock token as collateral: loan-to-value, oracle, liquidity, rate.`,
    start_url: "/",
    display: "standalone",
    background_color: "#01040e",
    theme_color: "#01040e",
    icons: [
      { src: "/icon.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}

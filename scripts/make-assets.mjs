#!/usr/bin/env node
// Brand art drawn here (no third-party art): the mark, the favicon set and the share image. Replaced by the owner's files
// through scripts/apply-owner-assets.mjs once they exist (do not run this script after that: it would overwrite them).
//   node scripts/make-assets.mjs
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const p = (x) => fileURLToPath(new URL(x, root));
mkdirSync(p("public/brand"), { recursive: true });

// The mark (same cells as src/components/site/Mark.tsx): a pixel "D" with one cell broken off at the lower right.
const CELLS = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [4, 1], [0, 2], [4, 2], [0, 3], [4, 3], [0, 4], [1, 4], [2, 4]];
const glyph = (fill) =>
  CELLS.map(([x, y]) => `<rect x="${x + 0.06}" y="${y + 0.06}" width="0.88" height="0.88" fill="${fill}"/>`).join("") +
  `<rect x="4.35" y="4.35" width="0.88" height="0.88" fill="${fill}" opacity=".55"/>`;
const mark = (bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.3 -0.3 5.9 5.9" width="512" height="512">
  ${bg ? `<rect x="-0.3" y="-0.3" width="5.9" height="5.9" fill="${bg}"/>` : ""}
  <g ${bg ? 'transform="translate(0.59 0.59) scale(.8)"' : ""}>${glyph("#ccff00")}</g>
</svg>`;

await sharp(Buffer.from(mark())).resize(512, 512).webp({ quality: 95, alphaQuality: 100 }).toFile(p("public/brand/debtrix-mark.webp"));
const tile = Buffer.from(mark("#000000"));
await sharp(tile).resize(512, 512).webp({ quality: 92 }).toFile(p("public/brand/debtrix-logo.webp"));
await sharp(tile).resize(192, 192).png().toFile(p("src/app/icon.png"));
await sharp(tile).resize(180, 180).png().toFile(p("src/app/apple-icon.png"));

// favicon.ico: one 48x48 RGBA PNG inside an ICO container.
const png48 = await sharp(tile).resize(48, 48).ensureAlpha().png().toBuffer();
const head = Buffer.alloc(22);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(1, 4);
head.writeUInt8(48, 6);
head.writeUInt8(48, 7);
head.writeUInt16LE(1, 10);
head.writeUInt16LE(32, 12);
head.writeUInt32LE(png48.length, 14);
head.writeUInt32LE(22, 18);
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, png48]));

// Share image 1200x630: black field, green mark and wordmark, what the site is. No number, no address.
const sans = "Helvetica Neue, Arial, sans-serif";
const cells = [];
for (let i = 0; i < 260; i++) {
  const x = 800 + ((i * 97) % 370);
  const y = 40 + ((i * 53) % 560);
  const sz = 6 + ((i * 7) % 16);
  cells.push(`<rect x="${x}" y="${y}" width="${sz}" height="${sz}" fill="#ccff00" opacity="${(0.15 + ((i * 13) % 70) / 100).toFixed(2)}"/>`);
}
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="#000000"/>
  ${cells.join("")}
  <g transform="translate(80 84) scale(16)">${glyph("#ccff00")}</g>
  <text x="200" y="152" font-family="${sans}" font-weight="600" font-size="64" fill="#ffffff" letter-spacing="2">DEBTRIX</text>
  <text x="80" y="300" font-family="${sans}" font-weight="600" font-size="50" fill="#ccff00">Every liquidation,</text>
  <text x="80" y="360" font-family="${sans}" font-weight="600" font-size="50" fill="#ffffff">on one tape.</text>
  <text x="80" y="430" font-family="${sans}" font-size="28" fill="#c3c9bf">Seized, repaid, discount, caller and bad debt</text>
  <text x="80" y="468" font-family="${sans}" font-size="28" fill="#c3c9bf">for Morpho Blue lending markets on Robinhood Chain.</text>
  <rect x="80" y="516" width="270" height="54" rx="5" fill="#ccff00"/>
  <text x="215" y="551" text-anchor="middle" font-family="${sans}" font-weight="600" font-size="22" fill="#000000">Data, not advice</text>
</svg>`;
await sharp(Buffer.from(og)).jpeg({ quality: 88 }).toFile(p("src/app/opengraph-image.jpg"));
const sha8 = createHash("sha256").update(readFileSync(p("src/app/opengraph-image.jpg"))).digest("hex").slice(0, 8);
const seo = p("src/lib/seo.ts");
writeFileSync(seo, readFileSync(seo, "utf8").replace(/OG_V = "[0-9a-f]{8}"/, `OG_V = "${sha8}"`));
console.log(`assets written, share image ?v=${sha8}`);

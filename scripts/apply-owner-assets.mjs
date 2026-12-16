#!/usr/bin/env node
// Applies the owner's brand files (the originals are only read, never changed):
//   node scripts/apply-owner-assets.mjs <mark.png> [<square.jpg>] [<banner.jpg>]
// <mark.png> is the transparent mark (any aspect ratio; trimmed and padded to a square, never stretched). Writes:
//   public/brand/debtrix-mark.webp        the mark padded to a square, 512 px, in its own colours
//   public/brand/debtrix-mark-trim.webp   the mark trimmed to its artwork, 256 px high (CSS mask in the header and footer)
//   public/brand/debtrix-logo.webp        the owner's square logo, 1024 px (from <square.jpg>)
//   public/brand/debtrix-banner.webp      the owner's 3:1 banner, 1500x500 (from <banner.jpg>)
//   src/app/icon.png (512), src/app/apple-icon.png (180), src/app/favicon.ico (16/32/48), the mark on the site's black tile
//   src/app/opengraph-image.jpg         the share image: the owner's banner art (mark + wordmark) with the slogan drawn below
// and writes OG_V in src/lib/seo.ts (first 8 hex of the share image's sha256) for cache busting.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const [markSrc, squareSrc, bannerSrc] = process.argv.slice(2);
if (!markSrc) {
  console.log("usage: apply-owner-assets.mjs <mark.png> [<square.jpg>] [<banner.jpg>]");
  process.exit(2);
}
const p = (x) => fileURLToPath(new URL(`../${x}`, import.meta.url));
const NIGHT = "#000000";
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
const hash = (b) => createHash("sha256").update(b).digest("hex").slice(0, 8);
mkdirSync(p("public/brand"), { recursive: true });

// Trim the transparent margin, then pad (not stretch) to a square.
// sharp's trim() compares against the top-left pixel, which removes artwork that touches the corner, so the box is measured
// on the alpha channel instead.
async function alphaBox(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[(y * info.width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
const markBuf = readFileSync(markSrc);
const box = await alphaBox(markBuf);
const trimmed = await sharp(markBuf).ensureAlpha().extract(box).png().toBuffer();
// A trimmed copy (no padding) for the header/footer CSS mask.
writeFileSync(p("public/brand/debtrix-mark-trim.webp"), await sharp(trimmed).resize({ height: 256 }).webp({ quality: 92, alphaQuality: 100 }).toBuffer());
const tm = await sharp(trimmed).metadata();
const side = Math.max(tm.width, tm.height);
const square = await sharp(trimmed)
  .extend({
    top: Math.floor((side - tm.height) / 2),
    bottom: Math.ceil((side - tm.height) / 2),
    left: Math.floor((side - tm.width) / 2),
    right: Math.ceil((side - tm.width) / 2),
    background: CLEAR,
  })
  .png()
  .toBuffer();

writeFileSync(p("public/brand/debtrix-mark.webp"), await sharp(square).resize(512, 512).webp({ quality: 92, alphaQuality: 100 }).toBuffer());
if (squareSrc) writeFileSync(p("public/brand/debtrix-logo.webp"), await sharp(readFileSync(squareSrc)).resize(1024, 1024).webp({ quality: 88 }).toBuffer());
if (bannerSrc) writeFileSync(p("public/brand/debtrix-banner.webp"), await sharp(readFileSync(bannerSrc)).resize(1500, 500).webp({ quality: 86 }).toBuffer());

// App icons: the mark on the site's black tile, about 72 % of the tile (90 % at 16 and 32 px, so the D stays readable).
const tile = async (size) =>
  sharp({ create: { width: size, height: size, channels: 4, background: NIGHT } })
    .composite([{ input: await sharp(square).resize(Math.round(size * (size <= 32 ? 0.9 : 0.72)), Math.round(size * (size <= 32 ? 0.9 : 0.72))).png().toBuffer(), gravity: "center" }])
    .png()
    .toBuffer();
writeFileSync(p("src/app/icon.png"), await tile(512));
writeFileSync(p("src/app/apple-icon.png"), await tile(180));

// favicon.ico: 16, 32 and 48 px RGBA PNG entries in one ICO container.
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map(async (s) => sharp(await tile(s)).ensureAlpha().png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o);
  head.writeUInt8(s, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, ...pngs]));

// Share image 1200x630: the centre of the owner's banner (mark + wordmark) on top, the slogan drawn below.
let ogBuf = null;
if (bannerSrc) {
  const art = await sharp(readFileSync(bannerSrc)).resize(1200, 400).extract({ left: 0, top: 30, width: 1200, height: 330 }).png().toBuffer();
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="300">
  <text x="600" y="70" text-anchor="middle" font-family="Manrope, Helvetica, Arial, sans-serif" font-weight="700" font-size="46" fill="#ffffff">The liquidation tape for Robinhood Chain</text>
  <text x="600" y="130" text-anchor="middle" font-family="Inter, Helvetica, Arial, sans-serif" font-size="26" fill="#b2b3b6">Every liquidation on its Morpho Blue lending markets, as it happens.</text>
  <text x="600" y="200" text-anchor="middle" font-family="Manrope, Helvetica, Arial, sans-serif" font-size="22" fill="#ccff00">collateral seized · discount · caller · bad debt · Data, not advice</text>
</svg>`;
  ogBuf = await sharp({ create: { width: 1200, height: 630, channels: 3, background: "#000000" } })
    .composite([
      { input: art, top: 0, left: 0 },
      // Fade the banner's background shapes into black so its bottom edge leaves no seam.
      { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="140"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect width="1200" height="140" fill="url(#f)"/></svg>`), top: 190, left: 0 },
      { input: Buffer.from(text), top: 330, left: 0 },
    ])
    .jpeg({ quality: 88 })
    .toBuffer();
  writeFileSync(p("src/app/opengraph-image.jpg"), ogBuf);
}

if (ogBuf) {
  const seo = p("src/lib/seo.ts");
  writeFileSync(seo, readFileSync(seo, "utf8").replace(/OG_V = "[0-9a-f]{8}"/, `OG_V = "${hash(ogBuf)}"`));
  console.log(`OG_V = "${hash(ogBuf)}"`);
}
console.log("owner assets applied");

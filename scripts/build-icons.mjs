// Generates PWA icons from public/nangomalogo.webp using sharp.
// Run: npm run icons  (re-run whenever the logo changes)
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const SRC = 'public/nangomalogo.webp';
const OUT_DIR = 'public/icons';
const BRAND_BG = { r: 0x64, g: 0x4a, b: 0x40, alpha: 1 }; // #644A40

const icons = [
  // Regular icons — logo contained on brand background, ~90% fill
  { file: 'icon-192.png', size: 192, scale: 0.9 },
  { file: 'icon-512.png', size: 512, scale: 0.9 },
  // Maskable icon — Android crops up to ~20% off each edge, keep logo inside the 80% safe zone
  { file: 'icon-maskable-512.png', size: 512, scale: 0.72 },
  // iOS touch icon — no transparency allowed, 180x180
  { file: 'apple-touch-icon.png', size: 180, scale: 0.9 },
];

await mkdir(OUT_DIR, { recursive: true });

for (const { file, size, scale } of icons) {
  const inner = Math.round(size * scale);
  const logo = await sharp(SRC)
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();

  await sharp({
    create: { width: size, height: size, channels: 4, background: BRAND_BG },
  })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(`${OUT_DIR}/${file}`);

  console.log(`wrote ${OUT_DIR}/${file} (${size}x${size})`);
}

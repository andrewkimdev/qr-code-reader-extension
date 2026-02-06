const sharp = require('sharp');
const path = require('path');

const ICON_DIR = path.join(__dirname, '..', 'icons');

function generateSvg(size) {
  const padding = Math.round(size * 0.12);
  const qrSize = size - padding * 2;
  const cellSize = qrSize / 7;
  const o = padding; // offset
  const c = cellSize;
  const r = Math.max(1, Math.round(size * 0.02));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${Math.round(size * 0.18)}" fill="#0891b2"/>
  <!-- Top-left finder -->
  <rect x="${o}" y="${o}" width="${c*3}" height="${c*3}" rx="${r}" fill="white"/>
  <rect x="${o+c*0.5}" y="${o+c*0.5}" width="${c*2}" height="${c*2}" rx="${r}" fill="#0891b2"/>
  <rect x="${o+c}" y="${o+c}" width="${c}" height="${c}" rx="${r*0.5}" fill="white"/>
  <!-- Top-right finder -->
  <rect x="${o+c*4}" y="${o}" width="${c*3}" height="${c*3}" rx="${r}" fill="white"/>
  <rect x="${o+c*4.5}" y="${o+c*0.5}" width="${c*2}" height="${c*2}" rx="${r}" fill="#0891b2"/>
  <rect x="${o+c*5}" y="${o+c}" width="${c}" height="${c}" rx="${r*0.5}" fill="white"/>
  <!-- Bottom-left finder -->
  <rect x="${o}" y="${o+c*4}" width="${c*3}" height="${c*3}" rx="${r}" fill="white"/>
  <rect x="${o+c*0.5}" y="${o+c*4.5}" width="${c*2}" height="${c*2}" rx="${r}" fill="#0891b2"/>
  <rect x="${o+c}" y="${o+c*5}" width="${c}" height="${c}" rx="${r*0.5}" fill="white"/>
  <!-- Data cells -->
  <rect x="${o+c*4}" y="${o+c*4}" width="${c*0.9}" height="${c*0.9}" rx="${r*0.5}" fill="white" opacity="0.9"/>
  <rect x="${o+c*5.5}" y="${o+c*4.2}" width="${c*0.9}" height="${c*0.9}" rx="${r*0.5}" fill="white" opacity="0.7"/>
  <rect x="${o+c*4.2}" y="${o+c*5.5}" width="${c*0.9}" height="${c*0.9}" rx="${r*0.5}" fill="white" opacity="0.8"/>
  <rect x="${o+c*5.8}" y="${o+c*5.8}" width="${c*0.9}" height="${c*0.9}" rx="${r*0.5}" fill="white" opacity="0.6"/>
  <rect x="${o+c*3.5}" y="${o+c*3.5}" width="${c*0.7}" height="${c*0.7}" rx="${r*0.5}" fill="white" opacity="0.5"/>
</svg>`;
}

async function main() {
  for (const size of [16, 32, 48, 128]) {
    const svg = generateSvg(size);
    await sharp(Buffer.from(svg))
      .png()
      .toFile(path.join(ICON_DIR, `icon-${size}.png`));
    console.log(`Generated icon-${size}.png`);
  }
  console.log('Done.');
}

main().catch(console.error);

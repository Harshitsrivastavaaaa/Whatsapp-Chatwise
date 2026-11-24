// Builds every app icon from one design. Run with: npm run icons
// Change the colours or the mark here, then run it again.
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const OUT = path.join(__dirname, '..', 'frontend', 'assets', 'icons');

// A chat bubble with a lightning bolt cut out of it: instant, automatic replies
const MARK = 'M32 9C18.7 9 8 18.9 8 31.2c0 6.9 3.4 13 8.7 17.1L13.5 57l11.2-4.9c2.3.6 4.8.9 7.3.9 13.3 0 24-9.9 24-21.8S45.3 9 32 9ZM35.5 17.5 22.5 34h8.2l-2.4 12.5L42 29.5h-8.6l2.1-12Z';

function iconSvg({ radius, markScale }) {
  const offset = 32 - 32 * markScale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#124733"/>
      <stop offset="1" stop-color="#07150f"/>
    </linearGradient>
    <linearGradient id="mark" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#d9fb96"/>
      <stop offset="1" stop-color="#5fdc9a"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="${radius}" fill="url(#tile)"/>
  <path transform="translate(${offset} ${offset}) scale(${markScale})" fill="url(#mark)" fill-rule="evenodd" d="${MARK}"/>
</svg>
`;
}

async function renderPng(svg, size) {
  const image = await loadImage(Buffer.from(svg.replace('width="64" height="64"', `width="${size}" height="${size}"`)));
  const canvas = createCanvas(size, size);
  canvas.getContext('2d').drawImage(image, 0, 0, size, size);
  return canvas.toBuffer('image/png');
}

// An .ico file is a small header, one directory entry per size, then the PNGs
function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  let offset = 6 + images.length * 16;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map(({ png }) => png)]);
}

async function main() {
  const rounded = iconSvg({ radius: 14, markScale: 1 });
  // Phones add their own corner shape, so these fill the square and keep the mark in the safe zone
  const fullBleed = iconSvg({ radius: 0, markScale: 0.74 });

  fs.writeFileSync(path.join(OUT, 'favicon.svg'), rounded);

  const icoImages = [];
  for (const size of [16, 32, 48]) icoImages.push({ size, png: await renderPng(rounded, size) });
  fs.writeFileSync(path.join(OUT, 'favicon.ico'), buildIco(icoImages));

  fs.writeFileSync(path.join(OUT, 'apple-touch-icon.png'), await renderPng(fullBleed, 180));
  fs.writeFileSync(path.join(OUT, 'icon-192.png'), await renderPng(rounded, 192));
  fs.writeFileSync(path.join(OUT, 'icon-512.png'), await renderPng(rounded, 512));
  fs.writeFileSync(path.join(OUT, 'icon-maskable-512.png'), await renderPng(fullBleed, 512));

  fs.writeFileSync(
    path.join(OUT, 'site.webmanifest'),
    `${JSON.stringify(
      {
        name: 'WhatsApp Chatwise',
        short_name: 'Chatwise',
        start_url: '/app',
        display: 'standalone',
        background_color: '#07150f',
        theme_color: '#07150f',
        icons: [
          { src: '/assets/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/assets/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/assets/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      null,
      2
    )}\n`
  );
  console.log('Icons written to frontend/assets/icons/');

  // Optional preview sheet: node scripts/make-icons.js <file.png>
  const previewPath = process.argv[2];
  if (!previewPath) return;
  const sizes = [16, 24, 32, 48, 96, 180];
  const sheet = createCanvas(760, 460);
  const ctx = sheet.getContext('2d');
  [['#ffffff', 0], ['#202124', 230]].forEach(([background, top]) => {
    ctx.fillStyle = background;
    ctx.fillRect(0, top, 760, 230);
  });
  for (const [top] of [[0], [230]]) {
    let x = 24;
    for (const size of sizes) {
      const png = await renderPng(rounded, size);
      ctx.drawImage(await loadImage(png), x, top + 115 - size / 2);
      x += size + 36;
    }
  }
  fs.writeFileSync(previewPath, sheet.toBuffer('image/png'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

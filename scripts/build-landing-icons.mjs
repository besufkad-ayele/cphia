// Builds the landing page's icons from the U-Report Volunteers mark
// (public/landing/volunteers-mark.svg), centred on a white square so it reads in
// light and dark browser tabs.
//   public/landing/icon.png        64px, rounded, for the browser tab
//   public/landing/apple-icon.png  180px, square (iOS rounds it itself)
// app/(public)/layout.tsx points the landing at them.
//
// Run after changing the mark: node scripts/build-landing-icons.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { createElement as h } from 'react';
import { ImageResponse } from 'next/og.js';

const mark = await readFile('public/landing/volunteers-mark.svg', 'utf8');
const [x, y, w, hgt] = mark.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
const shapes = mark.slice(mark.indexOf('>') + 1, mark.lastIndexOf('</svg>'));

/* a square around the mark's centre, with a little room on every side */
const side = Math.max(w, hgt) * 1.12;
const cx = x + w / 2;
const cy = y + hgt / 2;
const box = [cx - side / 2, cy - side / 2, side, side].map((n) => +n.toFixed(2));

function icon(round) {
  const r = round ? +(side * 0.22).toFixed(2) : 0;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}">` +
    `<rect x="${box[0]}" y="${box[1]}" width="${side.toFixed(2)}" height="${side.toFixed(2)}" rx="${r}" fill="#ffffff"/>` +
    shapes +
    `</svg>`
  );
}

async function png(svg, size, file) {
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  const image = new ImageResponse(h('img', { src, width: size, height: size }), { width: size, height: size });
  await writeFile(file, Buffer.from(await image.arrayBuffer()));
  console.log(`wrote ${file} (${size}px)`);
}

await png(icon(true), 64, 'public/landing/icon.png');
await png(icon(false), 180, 'public/landing/apple-icon.png');

// Builds the landing page's icons: the V of the VOLUNTEER wordmark, gold
// Fraunces Black on the page's dark green.
//   public/landing/icon.png        64px, rounded, for the browser tab
//   public/landing/apple-icon.png  180px, square (iOS rounds it itself)
// app/(public)/layout.tsx points the landing at them.
//
// Run once (needs network for the font): node scripts/build-landing-icons.mjs

import { writeFile } from 'node:fs/promises';
import { createElement as h } from 'react';
import { ImageResponse } from 'next/og.js';

const FOREST_DEEP = '#0b2217';
const GOLD = '#c8a24a';

/* Fraunces Black, subset to the one letter */
async function fraunces() {
  const css = await (
    await fetch('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@144,900&text=V')
  ).text();
  const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
  if (!url) throw new Error('Fraunces not found in the Google Fonts response');
  return (await fetch(url)).arrayBuffer();
}

function icon(size, round, font) {
  const mark = h(
    'div',
    {
      style: {
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: FOREST_DEEP,
        borderRadius: round ? size * 0.22 : 0,
        color: GOLD,
        fontFamily: 'Fraunces',
        fontWeight: 900,
        fontSize: size * 0.78,
        lineHeight: 1,
        /* the V's optical centre sits a little above its box */
        paddingTop: size * 0.06,
      },
    },
    'V',
  );
  return new ImageResponse(mark, {
    width: size,
    height: size,
    fonts: [{ name: 'Fraunces', data: font, weight: 900, style: 'normal' }],
  });
}

const font = await fraunces();
for (const [file, size, round] of [
  ['public/landing/icon.png', 64, true],
  ['public/landing/apple-icon.png', 180, false],
]) {
  await writeFile(file, Buffer.from(await icon(size, round, font).arrayBuffer()));
  console.log(`wrote ${file} (${size}px)`);
}

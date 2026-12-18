// Builds every icon from the Ethiopia brand mark (public/brand/ethiopia-mark.png),
// centred on a white square so it reads in light and dark browser tabs.
//   app/icon.png, app/apple-icon.png     the site favicon and iOS icon (Next's file convention)
//   public/icons/{portal,admin}-*.png    the installed-app icons the manifests point at
//
// Run after changing the mark: node scripts/build-icons.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { createElement as h } from 'react';
import { ImageResponse } from 'next/og.js';

const mark = `data:image/png;base64,${(await readFile('public/brand/ethiopia-mark.png')).toString('base64')}`;

async function icon(file, size, round) {
  const box = h(
    'div',
    {
      style: {
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#ffffff',
        borderRadius: round ? size * 0.22 : 0,
      },
    },
    /* the mark is 140 by 200; it fills about three quarters of the height */
    h('img', { src: mark, height: Math.round(size * 0.74), width: Math.round(size * 0.74 * 0.7) }),
  );
  const image = new ImageResponse(box, { width: size, height: size });
  await writeFile(file, Buffer.from(await image.arrayBuffer()));
  console.log(`wrote ${file} (${size}px)`);
}

await icon('app/icon.png', 64, true);
await icon('app/apple-icon.png', 180, false);
for (const app of ['portal', 'admin']) {
  for (const size of [180, 192, 512]) await icon(`public/icons/${app}-${size}.png`, size, false);
}

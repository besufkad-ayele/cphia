import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const alt = 'Volunteer for Ethiopia, with U-Report Volunteers, over the Addis Ababa skyline';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const KICKER = 'U-Report Volunteers';
const TITLE = 'Volunteer for Ethiopia.';
const LINE = 'Given freely. Done together. For the country.';

/* Roboto (the app's heading face) subset to just these characters. If the
   fetch fails the image still renders, in the bundled default face. */
async function roboto(weight: 500 | 700, text: string) {
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=Roboto:wght@${weight}&text=${encodeURIComponent(text)}`)
    ).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!url) return null;
    return await (await fetch(url)).arrayBuffer();
  } catch {
    return null;
  }
}

export default async function OpengraphImage() {
  const [photo, bold, medium] = await Promise.all([
    readFile(join(process.cwd(), 'public/landing/addis-ababa.jpg')),
    roboto(700, TITLE),
    roboto(500, KICKER + LINE),
  ]);
  const src = `data:image/jpeg;base64,${photo.toString('base64')}`;
  const fonts = [
    ...(bold ? [{ name: 'Roboto', data: bold, weight: 700 as const, style: 'normal' as const }] : []),
    ...(medium ? [{ name: 'Roboto', data: medium, weight: 500 as const, style: 'normal' as const }] : []),
  ];

  return new ImageResponse(
    (
      <div style={{ display: 'flex', width: 1200, height: 630, position: 'relative', background: '#0d2a26', fontFamily: 'Roboto' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" width={1200} height={630} style={{ position: 'absolute', top: 0, left: 0, objectFit: 'cover' }} />
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: 1200,
            height: 630,
            backgroundImage:
              'linear-gradient(to top, rgba(13,42,38,0.95) 0%, rgba(13,42,38,0.86) 28%, rgba(13,42,38,0.55) 55%, rgba(13,42,38,0.18) 80%, rgba(13,42,38,0) 100%)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 72,
            bottom: 64,
            display: 'flex',
            flexDirection: 'column',
            color: '#eef6f4',
          }}
        >
          <div style={{ fontSize: 30, fontWeight: 500 }}>{KICKER}</div>
          <div style={{ display: 'flex', marginTop: 14, fontSize: 108, fontWeight: 700, lineHeight: 1, letterSpacing: -3 }}>
            Volunteer for&nbsp;<span style={{ color: '#F5C518' }}>Ethiopia</span>.
          </div>
          <div style={{ marginTop: 22, fontSize: 32, fontWeight: 500, color: '#d4e6e2' }}>{LINE}</div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}

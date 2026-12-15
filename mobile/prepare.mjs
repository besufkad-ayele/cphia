import { copyFileSync, writeFileSync } from 'node:fs';
const origin = new URL(process.env.TRACKING_APP_URL || 'https://unconfigured.invalid');
if (
  origin.protocol !== 'https:' ||
  origin.username ||
  origin.password ||
  origin.search ||
  origin.hash ||
  origin.pathname !== '/'
)
  throw Error('Supply a bare HTTPS origin');
copyFileSync('node_modules/@capacitor/core/dist/capacitor.js', 'www/capacitor.js');
writeFileSync(
  'www/endpoint.js',
  'const endpoint = ' + JSON.stringify(origin.origin + '/api/tracking/mobile') + ';\n',
);
if (origin.hostname.endsWith('.invalid'))
  console.warn('Preview only. Set TRACKING_APP_URL and sync before installation.');

// Who must install the app first: phones and tablets in a browser tab; never computers or the
// installed app. Browsers inside other apps are told to switch to Chrome or Safari.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installNeed } from '../components/pwa/install-rules';

const ua = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1',
  iphoneInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.32.112',
  iphoneAppView: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36',
  androidSamsung: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  androidTelegram: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.144 Mobile Safari/537.36',
  androidFacebook: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 [FBAN/EMA;FBLC/en_US;FBAV/400.0.0.0]',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  windowsFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
};
const tab = (userAgent: string, extra: object = {}) => installNeed({ userAgent, standalone: false, ...extra });

test('phones and tablets in a browser tab must install first', () => {
  assert.deepEqual(tab(ua.iphoneSafari), { kind: 'install', ios: true, android: false });
  assert.deepEqual(tab(ua.iphoneChrome), { kind: 'install', ios: true, android: false });
  assert.deepEqual(tab(ua.ipad, { platform: 'MacIntel', maxTouchPoints: 5 }), { kind: 'install', ios: true, android: false });
  assert.deepEqual(tab(ua.androidChrome), { kind: 'install', ios: false, android: true });
  assert.deepEqual(tab(ua.androidSamsung), { kind: 'install', ios: false, android: true });
  assert.deepEqual(tab(ua.androidTablet), { kind: 'install', ios: false, android: true });
});

test('browsers inside other apps are told to open the page in Chrome or Safari', () => {
  assert.deepEqual(tab(ua.iphoneInstagram), { kind: 'switch', ios: true });
  assert.deepEqual(tab(ua.iphoneAppView), { kind: 'switch', ios: true });
  assert.deepEqual(tab(ua.androidTelegram), { kind: 'switch', ios: false });
  assert.deepEqual(tab(ua.androidFacebook), { kind: 'switch', ios: false });
});

test('computers and the installed app are never blocked', () => {
  assert.deepEqual(tab(ua.macChrome, { platform: 'MacIntel', maxTouchPoints: 0 }), { kind: 'none' });
  assert.deepEqual(tab(ua.windowsFirefox, { platform: 'Win32' }), { kind: 'none' });
  for (const userAgent of [ua.iphoneSafari, ua.androidChrome, ua.iphoneInstagram])
    assert.deepEqual(installNeed({ userAgent, standalone: true }), { kind: 'none' });
});

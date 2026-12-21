// Who must install the app before using it, and how. Phones and tablets must use the
// installed app (COP 32 Volunteer or COP 32 Admin); computers keep working in the browser.

export type Device = {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  /** Running as an installed app (display-mode standalone, or iOS navigator.standalone). */
  standalone: boolean;
};

export type InstallNeed =
  | { kind: 'none' } // installed app, or a computer
  | { kind: 'switch'; ios: boolean } // a browser inside another app: open the link in Chrome or Safari
  | { kind: 'install'; ios: boolean; android: boolean };

export function isIos({ userAgent, platform, maxTouchPoints }: Device) {
  // iPadOS reports itself as a Mac with a touch screen.
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && (maxTouchPoints ?? 0) > 1);
}

export function isPhoneOrTablet(device: Device) {
  return isIos(device) || /Android|Mobi|Tablet|Silk|Kindle/i.test(device.userAgent);
}

/** Browsers built into other apps, which cannot add an app to the home screen. */
export function isInAppBrowser(device: Device) {
  const ua = device.userAgent;
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|Telegram|WhatsApp|Snapchat|MicroMessenger|TikTok|musical_ly|LinkedInApp|GSA\//i.test(ua))
    return true;
  // Android WebViews mark themselves "; wv)". On iPhone, Safari and the real browsers built on it
  // (Chrome, Firefox, Edge) all say "Safari/"; an app's own web view does not.
  if (/Android/i.test(ua) && /; wv\)/.test(ua)) return true;
  return isIos(device) && /AppleWebKit/.test(ua) && !/Safari\//.test(ua);
}

export function installNeed(device: Device): InstallNeed {
  if (device.standalone || !isPhoneOrTablet(device)) return { kind: 'none' };
  const ios = isIos(device);
  if (isInAppBrowser(device)) return { kind: 'switch', ios };
  return { kind: 'install', ios, android: /Android/i.test(device.userAgent) };
}

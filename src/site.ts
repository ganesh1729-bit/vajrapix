import { site } from './config/site';
import { version } from '../package.json';

export const releases = site.github + '/releases';
export const latest = releases + '/latest';
export const releaseVersion = version;
const installers = {
  Windows: [['.exe', 'windows-x64.exe'], ['.msi', 'windows-x64.msi']],
  macOS: [['Apple Silicon · .dmg', 'macos-arm64.dmg'], ['Intel · .dmg', 'macos-x64.dmg']],
  Linux: [['.AppImage', 'linux-x64.AppImage'], ['.deb', 'linux-x64.deb']],
  Android: [['.apk', 'android.apk']],
} as const;
export type Platform = keyof typeof installers;

export function detectOS(agent: string): Platform | undefined {
  if (/android/i.test(agent)) return 'Android';
  if (/iphone|ipad|ipod|windows phone/i.test(agent)) return;
  if (/windows/i.test(agent)) return 'Windows';
  if (/macintosh|mac os x/i.test(agent)) return 'macOS';
  if (/linux/i.test(agent)) return 'Linux';
}

// A draft release is private. Opt in at web build time only after publication.
export function downloads(agent: string, published = import.meta.env.VITE_NATIVE_RELEASE) {
  const recommended = detectOS(agent);
  const ready = published === 'v' + version;
  return (Object.keys(installers) as Platform[]).map(platform => ({
    platform, recommended: platform === recommended,
    assets: installers[platform].map(([label, suffix]) => ({
      label, url: ready && (platform !== 'Android' || import.meta.env.VITE_SIGNED_APK === 'true')
        ? releases + '/download/v' + version + '/Vajrapix-' + version + '-' + suffix
        : ready ? latest : releases,
    })),
  })).sort((a, b) => Number(b.recommended) - Number(a.recommended));
}

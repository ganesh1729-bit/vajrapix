import { site } from './config/site';
import { version } from '../package.json';

export const latest = site.github + '/releases/latest';
const downloadBase = latest + '/download/';
export const checksums = downloadBase + 'SHA256SUMS.txt';
export const releaseVersion = version;
const installers = {
  Windows: [['.exe', 'windows-x64.exe'], ['.msi', 'windows-x64.msi']],
  macOS: [],
  Linux: [],
  Android: [['.apk', 'android-debug-signed.apk']],
} as const;
export type Platform = keyof typeof installers;

export function detectOS(agent: string): Platform | undefined {
  if (/android/i.test(agent)) return 'Android';
  if (/iphone|ipad|ipod|windows phone/i.test(agent)) return;
  if (/windows/i.test(agent)) return 'Windows';
  if (/macintosh|mac os x/i.test(agent)) return 'macOS';
  if (/linux/i.test(agent)) return 'Linux';
}

export function downloads(agent: string) {
  const recommended = detectOS(agent);
  return (Object.keys(installers) as Platform[]).map(platform => ({
    platform, recommended: installers[platform].length > 0 && platform === recommended,
    assets: installers[platform].map(([label, suffix]) => ({
      label, url: downloadBase + 'Vajrapix-' + version + '-' + suffix,
    })),
  })).sort((a, b) => Number(b.recommended) - Number(a.recommended));
}

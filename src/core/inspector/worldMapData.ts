import type { ParsedMetadata } from '../../types/metadata';
import type { OfflineMapPin } from '../../types/v3';

export const WORLD_MAP_VIEWBOX = '0 0 360 180';

// Hand-drawn equirectangular rings. Share geometry with the coarse region
// lookup so a point in open water isn't assigned to a nearby country.
const outlines = [
  ['North America', '12,24 23,19 40,21 55,18 73,22 90,19 96,23 87,31 98,38 102,32 103,28 117,33 124,39 114,42 120,44 111,46 106,50 104,55 99,59 100,65 97,64 95,60 90,61 86,60 82,64 83,69 87,71 90,69 94,69 92,74 97,75 96,80 102,81 103,83 98,83 93,79 89,76 80,73 74,69 70,63 65,58 63,58 56,50 56,42 52,38 43,32 39,30 31,30 19,35 14,35 21,30 14,29'],
  ['North America', '107,13 120,8 151,6 168,9 158,20 138,30 130,26 125,20'],
  ['North America', '95,67 103,67 106,70 101,69'],
  ['North America', '77,12 94,14 107,24 98,26 87,19'],
  ['South America', '100,81 109,77 118,80 128,86 131,90 140,92 146,97 141,107 138,113 132,116 127,124 122,129 118,140 115,145 107,144 105,135 107,123 109,109 103,102 98,94 101,88'],
  ['Europe', '170,54 170,47 178,46 175,42 178,41 178,38 186,36 193,35 191,32 185,32 185,28 197,21 207,19 219,24 240,22 240,34 230,44 216,45 211,43 205,49 203,54 198,49 193,45 197,51 194,53 188,47 184,47 180,52'],
  ['Europe', '174,40 172,32 178,31 180,37 182,39'],
  ['Europe', '169,38 170,35 174,35 173,38'],
  ['Europe', '156,24 164,23 167,26 158,27'],
  ['Africa', '163,69 169,61 174,54 190,52 191,57 201,58 205,58 212,59 215,66 223,78 231,78 229,84 221,92 220,101 215,109 216,114 208,123 199,125 194,117 192,108 193,101 189,94 182,96 174,95 168,98 163,91'],
  ['Africa', '224,106 230,102 227,115 223,114'],
  ['Asia', '206,50 216,46 230,44 240,34 240,22 249,18 266,17 280,13 294,17 310,19 322,18 342,21 360,22 360,26 348,29 338,39 336,34 341,30 321,36 315,45 309,48 309,55 304,52 301,58 302,63 295,68 288,69 289,74 286,81 282,78 284,87 280,84 278,75 270,68 264,71 258,82 253,76 248,66 238,65 236,69 231,73 224,77 219,68 214,60 208,54'],
  ['Asia', '310,59 315,54 320,50 322,45 325,46 322,55 315,57'],
  ['Asia', '299,72 303,72 306,83 304,84 301,78'],
  ['Asia', '275,85 282,89 286,96 294,97 295,99 286,98'],
  ['Asia', '289,89 297,83 299,90 294,94 289,93'],
  ['Oceania', '293,112 301,107 310,105 313,101 319,107 323,100 329,109 334,117 331,125 325,129 319,128 315,123 308,121 297,125'],
  ['Oceania', '321,92 327,93 333,100 325,98'],
  ['Oceania', '324,131 328,131 327,134'],
  ['Oceania', '346,136 353,130 354,125 359,128 350,137'],
  ['Antarctica', '0,168 35,165 80,163 116,153 120,162 157,161 202,159 252,156 285,157 328,160 360,168 360,180 0,180'],
] as const;

export const WORLD_MAP_PATHS = outlines.map(([region, ring]) => ({ region, d: 'M' + ring + 'Z' }));

function bounds(lat: number, lng: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new RangeError('Coordinates must be finite.');
  return { lat: Math.max(-90, Math.min(90, lat)), lng: Math.max(-180, Math.min(180, lng)) };
}

export function projectLatLngToMap(latitude: number, longitude: number, width = 360, height = 180) {
  if (![width, height].every(n => Number.isFinite(n) && n > 0)) throw new RangeError('Invalid map size.');
  const { lat, lng } = bounds(latitude, longitude);
  return { x: (lng + 180) / 360 * width, y: (90 - lat) / 180 * height };
}

function dms(value: number, positive: string, negative: string) {
  const ticks = Math.round(Math.abs(value) * 360000);
  const degrees = Math.floor(ticks / 360000);
  const minutes = Math.floor(ticks / 6000) % 60;
  return `${degrees}°${minutes}′${((ticks % 6000) / 100).toFixed(2)}″${value < 0 ? negative : positive}`;
}

export function formatCoordinates(latitude: number, longitude: number) {
  const { lat, lng } = bounds(latitude, longitude);
  return `${dms(lat, 'N', 'S')} ${dms(lng, 'E', 'W')} (${lat.toFixed(6)}, ${lng.toFixed(6)})`;
}

export function lookupRegion(lat: number, lng: number): string {
  const { x, y } = projectLatLngToMap(lat, lng);
  if (y >= 170) return 'Antarctica';
  for (const [region, ring] of outlines) {
    const points = ring.split(' ').map(pair => pair.split(',').map(Number) as [number, number]);
    let [a, b] = points.at(-1)!;
    let inside = false;
    for (const [c, d] of points) {
      if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) inside = !inside;
      a = c;
      b = d;
    }
    if (inside) return region;
  }
  return y < 24 ? 'Arctic' : 'Ocean or unresolved coastline';
}

export function buildOfflineMapPin(metadata: ParsedMetadata): OfflineMapPin | null {
  if (!metadata.gps) return null;
  const { latitude: lat, longitude: lng } = metadata.gps;
  if (![lat, lng].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  // tagReader also promotes plain PNG GPS keywords into metadata.gps.
  if (metadata.format === 'png' && !(metadata.rawTags.GPSLatitude && metadata.rawTags.GPSLongitude) &&
    !metadata.binaryChunks.some(chunk => chunk.type === 'eXIf')) return null;
  return {
    lat, lng, label: formatCoordinates(lat, lng), source: 'exif-gps',
    regionHint: lookupRegion(lat, lng),
    accuracyNote: 'Recorded GPS coordinates may be edited. Coastlines and regions are approximate.',
  };
}

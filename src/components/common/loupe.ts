export const minLoupe = 80, maxLoupe = 240;
export function loupeSize(value: number | string | null) {
  if (value === null || value === '' || !Number.isFinite(Number(value))) return 136;
  return Math.max(minLoupe, Math.min(maxLoupe, Math.round(Number(value))));
}

export function lensDiameter(size: number, width: number, height: number) {
  return Math.floor(Math.min(loupeSize(size), width * .75, height * .75));
}

export function moveLens(point: {u:number; v:number; locked:boolean},
  action: 'preview' | 'toggle' | 'unlock', target?: {x:number; y:number; w:number; h:number}) {
  point.locked = action === 'toggle' && !point.locked;
  if (action === 'preview' && target) {
    point.u = target.x + target.w / 2;
    point.v = target.y + target.h / 2;
  }
}

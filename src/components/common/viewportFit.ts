// The width probe intentionally has zero height. Check the actual image frame too.
export function viewportFit(available: number, frame: Pick<DOMRect,'width'|'height'> | undefined,
  width?: number, height?: number) {
  if (!frame || frame.width <= 0 || frame.height <= 0 || available <= 0 ||
      !width || !height || width <= 0 || height <= 0) return;
  return Math.min(available / width, 8);
}

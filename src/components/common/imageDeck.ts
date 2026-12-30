export function visibleLayers<T>(history: T[], index: number, expanded: boolean) {
  return expanded ? [...history.slice(index), ...history.slice(0, index)].slice(0, 4) : [];
}

export function deckWheel(cycle: (step: 1 | -1) => void, drawing = () => false) {
  let last = -Infinity;
  return (event: Pick<WheelEvent, 'ctrlKey' | 'metaKey' | 'deltaY' | 'deltaX' | 'timeStamp' | 'preventDefault'>) => {
    if (event.ctrlKey || event.metaKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (drawing()) return;
    event.preventDefault();
    const gap = event.timeStamp - last;
    last = event.timeStamp;
    if (gap >= 220) cycle(event.deltaY > 0 ? 1 : -1);
  };
}

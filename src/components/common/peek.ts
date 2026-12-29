type SpaceEvent = Pick<KeyboardEvent, 'code' | 'repeat' | 'target' | 'preventDefault'>;

// Keyboard and pointer holds are independent. Releasing one keeps the other active.
export function createPeekControl(update: (active: boolean) => void) {
  let keyboard = false;
  let pointer: number | undefined;
  const notify = () => update(keyboard || pointer !== undefined);
  function release({ pointerId }: { pointerId: number }) {
    if (pointerId !== pointer) return;
    pointer = undefined;
    notify();
  }
  return {
    keydown(event: SpaceEvent) {
      if (event.code !== 'Space') return;
      const field = event.target as HTMLElement | null;
      if (field?.isContentEditable || field?.closest?.('input,textarea,select,[contenteditable="true"]')) return;
      event.preventDefault();
      if (event.repeat) return;
      keyboard = true;
      notify();
    },
    keyup(event: Pick<KeyboardEvent, 'code'>) {
      if (event.code !== 'Space') return;
      keyboard = false;
      notify();
    },
    blur() {
      keyboard = false;
      pointer = undefined;
      notify();
    },
    handlers: {
      onPointerDown(event: Pick<PointerEvent, 'pointerId' | 'button' | 'preventDefault'>) {
        if (event.button !== 0 || pointer !== undefined) return;
        event.preventDefault();
        pointer = event.pointerId;
        notify();
      },
      onPointerUp: release,
      onPointerLeave: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
    },
  };
}

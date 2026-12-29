import { expect, it, vi } from 'vitest';
import { createPeekControl } from '../src/components/common/peek';

it('prevents Space activation on focused buttons, ignores repeats and releases on keyup or blur', () => {
  const update = vi.fn();
  const peek = createPeekControl(update);
  const event = { code: 'Space', repeat: false, target: new EventTarget(), preventDefault: vi.fn() };
  peek.keydown(event);
  peek.keydown({ ...event, repeat: true });
  expect(event.preventDefault).toHaveBeenCalledTimes(2);
  expect(update.mock.calls).toEqual([[true]]);
  peek.keyup(event);
  peek.keydown(event);
  peek.blur();
  expect(update.mock.calls).toEqual([[true], [false], [true], [false]]);
});

it('leaves text input and editable content alone', () => {
  const update = vi.fn();
  const peek = createPeekControl(update);
  for (const tag of ['input', 'textarea', 'select', '[contenteditable="true"]']) {
    const target = Object.assign(new EventTarget(), { closest: (selector: string) => selector.split(',').includes(tag) });
    const preventDefault = vi.fn();
    peek.keydown({ code: 'Space', repeat: false, target, preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
  }
  expect(update).not.toHaveBeenCalled();
});

it.each(['onPointerCancel','onPointerLeave','onPointerUp','onLostPointerCapture'] as const)(
  'restores the processed preview on %s', release => {
    const update = vi.fn();
    const { handlers } = createPeekControl(update);
    const pointer = { pointerId: 4, button: 0, preventDefault: vi.fn() };
    handlers.onPointerDown(pointer);
    handlers[release]({ pointerId: 7 });
    handlers[release](pointer);
    expect(update.mock.calls).toEqual([[true], [false]]);
  });

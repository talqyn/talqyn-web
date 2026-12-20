// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { TalqynTranscriptView } from '../../src/ui/transcript/transcript-view.js';
import type { TalqynTranscriptRow } from '../../src/ui/transcript/rows.js';

/**
 * The transcript with the geometry a browser would give it: happy-dom lays nothing out, so the scroller's
 * height, the content above the reserve, and the scroll position are the test's to set.
 */
function transcript(contentHeight: number) {
  const view = new TalqynTranscriptView({
    user: () => ({ element: document.createElement('div'), update: () => {} }),
    assistant: () => ({ element: document.createElement('div'), update: () => {}, dispose: () => {} }),
    suggestions: () => ({ element: document.createElement('div'), update: () => {} }),
  });
  const scroller = view.element;
  const reserve = scroller.querySelector<HTMLElement>('.tq-reserve')!;
  let scrollTop = 0;
  const viewport = 800;
  const reserveHeight = () => Number.parseFloat(reserve.style.height || '0');
  Object.defineProperty(scroller, 'clientHeight', { get: () => viewport });
  Object.defineProperty(scroller, 'scrollHeight', { get: () => contentHeight + reserveHeight() });
  Object.defineProperty(reserve, 'offsetTop', { get: () => contentHeight });
  Object.defineProperty(scroller, 'scrollTop', {
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = Math.max(0, Math.min(value, contentHeight + reserveHeight() - viewport));
    },
  });
  const rows: TalqynTranscriptRow[] = [
    { type: 'user', id: 'q1', text: 'coffee' },
    { type: 'user', id: 'q2', text: 'and cheaper?' },
  ];
  return {
    view,
    scroller,
    load: () => view.reload(rows, 'bottom'),
    /** How much of the end of the transcript is under the composer. */
    hiddenTail: () => contentHeight - (scroller.scrollTop + viewport - view.bottomReserve),
    reserveHeight,
  };
}

describe('the transcript under a composer that changes height', () => {
  /** The composer grows — a second line of a question, a keyboard the site lifts it over — while the shopper is at the end. */
  it('keeps the end of the transcript in view and leaves no room over when the composer shrinks back', () => {
    const t = transcript(3000);
    t.view.bottomReserve = 120;
    t.load();
    expect(t.hiddenTail()).toBeLessThanOrEqual(0.5);

    for (const step of [1, 2, 3, 4]) t.view.bottomReserve = 120 + (336 * step) / 4;
    expect(t.hiddenTail(), 'the composer covers the end of the answer').toBeLessThanOrEqual(0.5);
    expect(t.view.isPinnedToBottom).toBe(true);

    t.view.bottomReserve = 120;
    expect(t.hiddenTail()).toBeLessThanOrEqual(0.5);
    expect(t.reserveHeight(), 'the keyboard’s room outlived the keyboard').toBe(120);
    expect(t.view.isPinnedToBottom).toBe(true);
  });

  /** One reading somewhere above the end is left where they are. */
  it('leaves a shopper reading above the end where they are', () => {
    const t = transcript(3000);
    t.view.bottomReserve = 120;
    t.load();
    t.scroller.dispatchEvent(new Event('wheel'));
    t.scroller.scrollTop = 400;

    t.view.bottomReserve = 456;
    expect(t.scroller.scrollTop).toBe(400);
    t.view.bottomReserve = 120;
    expect(t.scroller.scrollTop).toBe(400);
  });
});

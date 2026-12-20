// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { mountTalqynConsultant, type TalqynConsultantHandle } from '../../src/ui/index.js';
import { sseEvent, StubTransport, TestFixtures, waitUntil } from '../support/stub-transport.js';

const handles: TalqynConsultantHandle[] = [];

afterEach(() => {
  for (const handle of handles.splice(0)) handle.destroy();
  document.body.innerHTML = '';
});

function product(id: number, rating?: { readonly score?: number; readonly reviews?: number }): string {
  const fields = [`"talqyn_id":${id}`, `"title":"Product ${id}"`, `"price":${id * 1000}`];
  if (rating?.score !== undefined) fields.push(`"rating":${rating.score}`);
  if (rating?.reviews !== undefined) fields.push(`"reviews_count":${rating.reviews}`);
  return `{${fields.join(',')}}`;
}

const rated = { score: 4.3, reviews: 41 };

// Products cited by one sentence stand as a pair, one cited alone as a row, the rest go to the carousel.
async function settledScreen(products: readonly string[], text: string): Promise<ShadowRoot> {
  const transport = new StubTransport();
  transport.enqueueStream([
    ...sseEvent('status', '{"stage":"thinking"}'),
    ...sseEvent('products', `{"items":[${products.join(',')}],"search_id":"srch-1"}`),
    ...sseEvent('delta', JSON.stringify({ text })),
    ...sseEvent('done', '{"session_id":"sess-1"}'),
  ]);
  const talqyn = await TestFixtures.preparedClient(transport);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const handle = mountTalqynConsultant(container, { talqyn });
  handles.push(handle);
  const shadow = handle.element.shadowRoot;
  if (!shadow) throw new Error('the consultant drew no shadow root');
  handle.conversation.send('laptop');
  const settled = await waitUntil(
    () => !handle.conversation.state.isStreaming && shadow.querySelectorAll('.tq-card').length === products.length,
  );
  expect(settled, 'the turn never settled with a card per product').toBe(true);
  return shadow;
}

function ratingLine(shadow: ShadowRoot, id: number): 'rating' | 'empty' | 'none' {
  const card = [...shadow.querySelectorAll<HTMLElement>('.tq-card')].find(
    (candidate) => candidate.querySelector('.tq-card-title')?.textContent === `Product ${id}`,
  );
  const line = card?.querySelector<HTMLElement>('.tq-rating');
  if (!line) throw new Error(`no card for product ${id}`);
  if (line.hidden) return 'none';
  return [...line.children].every((part) => (part as HTMLElement).hidden) ? 'empty' : 'rating';
}

describe('the rating line of a product card', () => {
  it('is not there on a row without a rating, and no card says there are no reviews', async () => {
    const shadow = await settledScreen(
      [product(1), product(2, { score: 4.5 }), product(3, { reviews: 12 }), product(4, { score: 0, reviews: 7 }), product(5, rated)],
      'One is [p:1]. Two is [p:2]. Three is [p:3]. Four is [p:4]. Five is [p:5].',
    );
    expect([1, 2, 3, 4, 5].map((id) => ratingLine(shadow, id))).toEqual(['none', 'none', 'none', 'none', 'rating']);
    expect(shadow.textContent).not.toContain('No reviews');
    expect(shadow.textContent).toContain('(41)');
  });

  it('is kept empty on a tile without a rating', async () => {
    const shadow = await settledScreen(
      [product(1, rated), product(2), product(3, rated), product(4)],
      'Compare [p:1] and [p:2].',
    );
    expect(shadow.querySelector('.tq-cited[data-pair]'), 'products 1 and 2 are not a pair').not.toBeNull();
    expect([1, 2, 3, 4].map((id) => ratingLine(shadow, id))).toEqual(['rating', 'empty', 'rating', 'empty']);
  });
});

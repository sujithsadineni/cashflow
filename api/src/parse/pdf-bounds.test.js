import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeScale, checkPageCount } from './pdf-pages.js';

const page = (w, h) => ({ getViewport: ({ scale }) => ({ width: w * scale, height: h * scale }) });

test('a PDF is bounded: page count and render size (audit 2026-11-24)', () => {
  assert.equal(safeScale(page(612, 792), 2), 2, 'a Letter page keeps 2x');
  const s = safeScale(page(50000, 50000), 2);
  assert.ok(50000 * s * 50000 * s <= 16e6 + 1, 'a huge page is scaled down');
  checkPageCount(100);
  assert.throws(() => checkPageCount(101));
});

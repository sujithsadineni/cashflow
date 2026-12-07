import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SORT, nextSort, isDefaultSort, sortLabel, ariaSort } from './table-sort.js';

test('a header sorts its natural way first, then reverses (D440)', () => {
  assert.deepEqual(nextSort(DEFAULT_SORT, 'amount'), { key: 'amount', dir: 'desc' }, 'largest first');
  assert.deepEqual(nextSort(DEFAULT_SORT, 'merchant'), { key: 'merchant', dir: 'asc' }, 'A to Z');
  assert.deepEqual(nextSort(DEFAULT_SORT, 'date'), { key: 'date', dir: 'asc' }, 'the active header reverses');
  assert.deepEqual(nextSort({ key: 'merchant', dir: 'asc' }, 'date'), DEFAULT_SORT, 'back to date is newest first');
  assert.equal(isDefaultSort(nextSort(nextSort(DEFAULT_SORT, 'date'), 'date')), true);
});

test('the sort is said in words, and to a screen reader', () => {
  assert.equal(sortLabel({ key: 'amount', dir: 'desc' }), 'Amount: largest first');
  assert.equal(sortLabel({ key: 'amount', dir: 'asc' }), 'Amount: smallest first');
  assert.equal(sortLabel({ key: 'merchant', dir: 'desc' }), 'Merchant: Z to A');
  assert.equal(sortLabel({ key: 'date', dir: 'asc' }), 'Date: oldest first');
  assert.equal(ariaSort({ key: 'amount', dir: 'asc' }, 'amount'), 'ascending');
  assert.equal(ariaSort({ key: 'amount', dir: 'asc' }, 'date'), undefined);
});

/**
 * The Transactions table's sort (D440): which way a header's first click
 * goes, what the next click does, and how the sort is said aloud.
 * Shared by every design; tested in table-sort.test.js.
 */

export const DEFAULT_SORT = { key: 'date', dir: 'desc' };

// The first click's direction: newest first, largest amount first (by size, in or out), A to Z.
export const FIRST_DIR = { date: 'desc', amount: 'desc' };

export const nextSort = (sort, key) => (sort.key === key
  ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
  : { key, dir: FIRST_DIR[key] ?? 'asc' });

export const isDefaultSort = (sort) => sort.key === DEFAULT_SORT.key && sort.dir === DEFAULT_SORT.dir;

const NAMES = { date: 'Date', merchant: 'Merchant', category: 'Category', type: 'Type', account: 'Account', person: 'Person', amount: 'Amount' };
const WAYS = {
  date: { asc: 'oldest first', desc: 'newest first' },
  amount: { asc: 'smallest first', desc: 'largest first' },
};
/** "Amount: largest first", "Merchant: Z to A", for the line above the table. */
export const sortLabel = (sort) => `${NAMES[sort.key]}: ${WAYS[sort.key]?.[sort.dir] ?? (sort.dir === 'asc' ? 'A to Z' : 'Z to A')}`;

/** The header cell's aria-sort, so a screen reader hears which way it's ordered. */
export const ariaSort = (sort, key) => (sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined);

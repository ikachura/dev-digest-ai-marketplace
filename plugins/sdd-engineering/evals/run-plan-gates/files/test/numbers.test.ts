import assert from 'node:assert/strict';
import { test } from 'node:test';
import { median, roundTo, sum } from '../src/domain/numbers.ts';

test('sum and roundTo', () => {
  assert.equal(sum([1, 2, 3.5]), 6.5);
  assert.equal(sum([]), 0);
  assert.equal(roundTo(2.349, 1), 2.3);
});

test('median of an odd and an even number of values', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([7]), 7);
});

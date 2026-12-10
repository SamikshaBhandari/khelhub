import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { validateReviewInput } = require('../dist/utils/reviewValidation.js');

test('accepts ratings at both ends of the five-star scale', () => {
  assert.deepEqual(validateReviewInput({ rating: 1 }), {
    valid: true,
    value: { rating: 1, comment: null },
  });
  assert.deepEqual(validateReviewInput({ rating: 5, comment: '  Great ground  ' }), {
    valid: true,
    value: { rating: 5, comment: 'Great ground' },
  });
});

test('rejects ratings outside the scale and fractional values', () => {
  for (const rating of [0, 6, 2.5, '5']) {
    assert.match(validateReviewInput({ rating }).error, /whole number from 1 to 5/);
  }
});

test('enforces the review comment type and length', () => {
  assert.equal(validateReviewInput({ rating: 3, comment: '   ' }).value.comment, null);
  assert.match(validateReviewInput({ rating: 3, comment: 1 }).error, /Comment must be text/);
  assert.match(validateReviewInput({ rating: 3, comment: 'x'.repeat(1001) }).error, /1000 characters/);
});

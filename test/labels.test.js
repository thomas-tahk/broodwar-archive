import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceFieldLabel, languageLabel } from '../src/lib/kinds.js';

test('sourceFieldLabel names what the source vouches for', () => {
  assert.equal(sourceFieldLabel('hangul'), 'Korean name source');
  assert.equal(sourceFieldLabel('games'), 'Game VODs source');
});

test('sourceFieldLabel makes an unmapped key readable, never raw', () => {
  assert.equal(sourceFieldLabel('prize_pool'), 'Prize pool source');
});

test('languageLabel spells out known codes and upper-cases unknown ones', () => {
  assert.equal(languageLabel('en'), 'English');
  assert.equal(languageLabel('fr'), 'FR');
  assert.equal(languageLabel(null), '');
});

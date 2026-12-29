// Run: npx tsx scripts/check-deck.ts
import assert from 'node:assert';
import { generateDefaultDeck, parseUserUrls } from '../src/deckGenerator';

assert.equal(generateDefaultDeck().length, 108);
assert.deepEqual(
  parseUserUrls('ftp://kernel.org/pub\nws://localhost/chat\ngithub.com').map((c) => c.protocol),
  ['ftp', 'ws', 'https'],
);
console.log('deck checks passed');

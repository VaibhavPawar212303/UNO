// Run: npx tsx scripts/check-deck.ts
import assert from 'node:assert';
import { generateDefaultDeck, canPlayCard } from '../src/deckGenerator';
import { handPoints, openingTurn, isBluff, matchOver, pickCard, seatFor } from '../src/rules';

const deck = generateDefaultDeck();
assert.equal(deck.length, 108);
const find = (color: string, type: string) => deck.find((c) => c.color === color && c.type === type)!;

const red2 = find('red', 'draw2');
// Penalty waiting: only the same kind can answer it
assert.ok(canPlayCard(find('blue', 'draw2'), red2, 'red', 2));
assert.ok(!canPlayCard(find('wild', 'wild4'), red2, 'red', 2));
assert.ok(canPlayCard(find('wild', 'wild4'), find('wild', 'wild4'), 'red', 4));
assert.ok(!canPlayCard(red2, find('wild', 'wild4'), 'red', 4));
assert.ok(!canPlayCard(find('red', 'number'), red2, 'red', 2));
assert.ok(!canPlayCard(find('wild', 'wild'), red2, 'red', 2));
// No penalty: colour, matching action or wild
assert.ok(canPlayCard(find('red', 'number'), red2, 'red'));
assert.ok(canPlayCard(find('blue', 'draw2'), red2, 'red'));
assert.ok(!canPlayCard(find('blue', 'skip'), red2, 'red'));
assert.ok(canPlayCard(find('wild', 'wild4'), red2, 'red'));
console.log('deck checks passed');

// Official rules
assert.equal(handPoints([find('red', 'number'), red2, find('wild', 'wild4')]), Number(find('red', 'number').value) + 70);
assert.equal(openingTurn(red2, 4).pendingDraw, 2);
assert.equal(openingTurn(find('red', 'skip'), 4).currentPlayerIndex, 1);
assert.deepEqual([openingTurn(find('red', 'reverse'), 4).currentPlayerIndex, openingTurn(find('red', 'reverse'), 4).gameDirection], [3, 'counter-clockwise']);
assert.ok(isBluff([find('red', 'number')], red2, 'red', 0));
assert.ok(!isBluff([find('blue', 'number')], red2, 'red', 0));
assert.ok(!isBluff([find('red', 'number')], red2, 'red', 2)); // under a penalty only a red +2 counts
assert.ok(matchOver({ a: 500 }) && !matchOver({ a: 499 }));
console.log('rule checks passed');

// Card chosen when the clock runs out
const [wild4, wild, redSkip, redNum, blueSkip] = [find('wild', 'wild4'), find('wild', 'wild'), find('red', 'skip'), find('red', 'number'), find('blue', 'skip')];
assert.equal(pickCard([wild4, wild, redNum], [wild4, wild, redNum]), redNum);
assert.equal(pickCard([wild4, wild], [wild4, wild]), wild);
assert.equal(pickCard([redNum, redSkip], [redNum, redSkip]), redSkip);
assert.equal(pickCard([blueSkip, redSkip], [blueSkip, redSkip, redNum]), redSkip);
assert.equal(pickCard([], []), undefined);
console.log('auto-play checks passed');

// Seating follows the turn order for every table size up to 10 players
for (let n = 1; n <= 9; n++) {
  const seats = Array.from({ length: n }, (_, i) => seatFor(i, n));
  // walking clockwise: left side bottom-to-top, top left-to-right, right top-to-bottom
  const walk = seats.map((s) => (s.side === 'left' ? s.of - s.slot : s.side === 'top' ? 10 + s.slot : 20 + s.slot));
  assert.deepEqual(walk, [...walk].sort((a, b) => a - b), `order with ${n} opponents`);
  assert.equal(new Set(walk).size, n);
  assert.ok(seats.every((s) => s.of <= 3 && s.slot >= 0 && s.slot < s.of));
}
console.log('seating checks passed');

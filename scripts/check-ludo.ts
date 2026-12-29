// Run: npx tsx scripts/check-ludo.ts
import assert from 'node:assert';
import { newGame, roll, move, pass, movable, pickMove, seatColors, square, HOME, YARD, LudoState } from '../src/ludo/rules';

const game = () => newGame([{ id: 'a', name: 'A', isBot: false }, { id: 'b', name: 'B', isBot: true }]);
const withTokens = (s: LudoState, player: number, tokens: number[]) => ({
  ...s,
  players: s.players.map((p, i) => (i === player ? { ...p, tokens } : p)),
});

assert.deepEqual(seatColors(2), [0, 2]);
// Only a 6 leaves the yard, and it earns another roll
assert.deepEqual(movable(roll(game(), 5)), []);
assert.equal(pass(roll(game(), 5)).turn, 1);
let s = move(roll(game(), 6), 0);
assert.equal(s.players[0].tokens[0], 0);
assert.equal(s.turn, 0);
// Three sixes in a row lose the turn
s = move(roll(move(roll(game(), 6), 0), 6), 0);
assert.equal(roll(s, 6).turn, 1);
// Capture on a plain square sends the token back and earns a roll
s = withTokens(withTokens(game(), 0, [2, YARD, YARD, YARD]), 1, [31, YARD, YARD, YARD]); // yellow 31 = square 5
assert.equal(square(2, 31), 5);
let after = move(roll(s, 3), 0);
assert.equal(after.players[1].tokens[0], YARD);
assert.equal(after.turn, 0);
// No capture on a safe square
s = withTokens(withTokens(game(), 0, [5, YARD, YARD, YARD]), 1, [34, YARD, YARD, YARD]); // square 8 is a star
after = move(roll(s, 3), 0);
assert.equal(after.players[1].tokens[0], 34);
assert.equal(after.turn, 1);
// Home needs an exact roll; the last token home wins
s = withTokens(game(), 0, [53, HOME, HOME, HOME]);
assert.deepEqual(movable(roll(s, 4)), []);
assert.equal(move(roll(s, 3), 0).winner, 'a');
// Preference: capture over simply leading
s = withTokens(withTokens(game(), 0, [2, 40, YARD, YARD]), 1, [31, YARD, YARD, YARD]);
assert.equal(pickMove(roll(s, 3)), 0);
// A whole game between computers always ends
let g = game();
for (let i = 0; i < 20000 && !g.winner; i++) {
  if (g.dice === null) g = roll(g, 1 + Math.floor(Math.random() * 6));
  else g = movable(g).length ? move(g, pickMove(g)!) : pass(g);
}
assert.ok(g.winner);
console.log('ludo checks passed');

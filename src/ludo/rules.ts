// Ludo rules, no UI. A token's `step` counts from its own start square:
// -1 = yard, 0..50 = shared track, 51..55 = own home column, 56 = home.
export const YARD = -1;
export const HOME = 56;
export const TRACK = 52;
export const SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47]; // the four starts and four stars
export const COLOR_NAMES = ['Red', 'Green', 'Yellow', 'Blue'] as const;

export interface LudoPlayer {
  id: string;
  name: string;
  isBot: boolean;
  color: number; // 0..3, clockwise round the board
  tokens: number[];
}

export interface LudoState {
  players: LudoPlayer[];
  turn: number;
  dice: number | null; // rolled and waiting to be used
  lastRoll: number;
  sixes: number; // sixes in a row
  winner: string | null;
  message: string;
  version: number; // bumps on every change
}

// Two players sit opposite each other
export const seatColors = (count: number) => (count === 2 ? [0, 2] : [0, 1, 2, 3].slice(0, count));

export const newGame = (players: Omit<LudoPlayer, 'color' | 'tokens'>[]): LudoState => ({
  players: players.map((p, i) => ({ ...p, color: seatColors(players.length)[i], tokens: [YARD, YARD, YARD, YARD] })),
  turn: 0,
  dice: null,
  lastRoll: 6,
  sixes: 0,
  winner: null,
  message: 'Roll a 6 to bring a token out',
  version: 1,
});

// Square on the shared track, or null when the token is in the yard or its home column
export const square = (color: number, step: number) => (step >= 0 && step <= 50 ? (color * 13 + step) % TRACK : null);

const canMove = (step: number, dice: number) => (step === YARD ? dice === 6 : step + dice <= HOME);

export const movable = (s: LudoState) =>
  s.dice === null || s.winner ? [] : s.players[s.turn].tokens.flatMap((step, i) => (canMove(step, s.dice!) ? [i] : []));

const nextTurn = (s: LudoState, message: string): LudoState => ({
  ...s,
  turn: (s.turn + 1) % s.players.length,
  dice: null,
  sixes: 0,
  message,
  version: s.version + 1,
});

export function roll(s: LudoState, value: number): LudoState {
  if (s.dice !== null || s.winner) return s;
  const name = s.players[s.turn].name;
  const sixes = value === 6 ? s.sixes + 1 : 0;
  if (sixes === 3) return nextTurn({ ...s, lastRoll: value }, `${name} rolled three 6s and loses the turn`);
  return { ...s, dice: value, lastRoll: value, sixes, message: `${name} rolled ${value}`, version: s.version + 1 };
}

// Used when nothing can move: a 6 still gives another roll
export function pass(s: LudoState): LudoState {
  if (s.dice === null) return s;
  if (s.dice === 6) return { ...s, dice: null, message: 'No move, roll again', version: s.version + 1 };
  return nextTurn(s, `${s.players[s.turn].name} has no move`);
}

// Which opposing tokens would be sent back if this token moved
function captures(s: LudoState, token: number): { player: number; token: number }[] {
  const me = s.players[s.turn];
  const step = me.tokens[token];
  const target = square(me.color, step === YARD ? 0 : step + s.dice!);
  if (target === null || SAFE_SQUARES.includes(target)) return [];
  return s.players.flatMap((p, pi) =>
    pi === s.turn ? [] : p.tokens.flatMap((t, ti) => (square(p.color, t) === target ? [{ player: pi, token: ti }] : [])),
  );
}

export function move(s: LudoState, token: number): LudoState {
  if (!movable(s).includes(token)) return s;
  const me = s.players[s.turn];
  const step = me.tokens[token] === YARD ? 0 : me.tokens[token] + s.dice!;
  const hit = captures(s, token);
  const players = s.players.map((p, pi) => ({
    ...p,
    tokens: p.tokens.map((t, ti) => {
      if (pi === s.turn && ti === token) return step;
      return hit.some((h) => h.player === pi && h.token === ti) ? YARD : t;
    }),
  }));
  const moved = { ...s, players };
  if (players[s.turn].tokens.every((t) => t === HOME)) {
    return { ...moved, dice: null, winner: me.id, message: `${me.name} wins!`, version: s.version + 1 };
  }
  // A 6, a capture or reaching home earns another roll
  if (s.dice === 6 || hit.length || step === HOME) {
    const why = hit.length ? `${me.name} captured a token` : step === HOME ? `${me.name} brought a token home` : `${me.name} rolled a 6`;
    return { ...moved, dice: null, message: `${why}: roll again`, version: s.version + 1 };
  }
  return nextTurn(moved, `${me.name} moved ${s.dice}`);
}

// Move for a computer player or a timed-out one: finish, capture, leave the yard, reach safety, else lead
export function pickMove(s: LudoState): number | undefined {
  const me = s.players[s.turn];
  const score = (i: number) => {
    const from = me.tokens[i];
    const to = from === YARD ? 0 : from + s.dice!;
    const sq = square(me.color, to);
    if (to === HOME) return 1000;
    if (captures(s, i).length) return 900;
    if (from === YARD) return 800;
    if (sq === null || SAFE_SQUARES.includes(sq)) return 500 + to;
    return to;
  };
  return movable(s).sort((a, b) => score(b) - score(a))[0];
}

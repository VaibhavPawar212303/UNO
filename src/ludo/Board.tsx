import React, { useEffect, useRef, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { HOME, YARD, SAFE_SQUARES, COLOR_NAMES, LudoPlayer, square } from './rules';

export const HEX = ['#e11d48', '#059669', '#f59e0b', '#2563eb']; // red, green, yellow, blue

// [row, col] of the 52 shared squares, clockwise from Red's start
const TRACK_CELLS = [
  [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],
  [8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],
  [13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0],
];
const HOME_CELLS = [
  [1,2,3,4,5].map((c) => [7, c]),
  [1,2,3,4,5].map((r) => [r, 7]),
  [13,12,11,10,9].map((c) => [7, c]),
  [13,12,11,10,9].map((r) => [r, 7]),
];
const YARDS = [[0, 0], [0, 9], [9, 9], [9, 0]];
const FINISH = [[7.5, 6.6], [6.6, 7.5], [7.5, 8.4], [8.4, 7.5]];
const SPOTS = [[2, 2], [2, 4], [4, 2], [4, 4]];

const pct = (cells: number) => `${(cells / 15) * 100}%`;
const box = (row: number, col: number, size = 1): React.CSSProperties => ({ top: pct(row), left: pct(col), width: pct(size), height: pct(size) });

// Centre of a token, in board cells
function spot(color: number, step: number, index: number): [number, number] {
  if (step === YARD) return [YARDS[color][0] + SPOTS[index][0], YARDS[color][1] + SPOTS[index][1]];
  if (step === HOME) return [FINISH[color][0], FINISH[color][1]];
  const sq = square(color, step);
  const [r, c] = sq === null ? HOME_CELLS[color][step - 51] : TRACK_CELLS[sq];
  return [r + 0.5, c + 0.5];
}

// Tokens walk one square at a time; a captured one waits until the attacker has arrived
function useWalking(players: LudoPlayer[]) {
  const [shown, setShown] = useState(() => players.map((p) => p.tokens));
  useEffect(() => {
    const at = (pi: number, ti: number) => shown[pi]?.[ti] ?? players[pi].tokens[ti];
    const walking = players.some((p, pi) => p.tokens.some((to, ti) => at(pi, ti) !== YARD && at(pi, ti) < to));
    const next = players.map((p, pi) =>
      p.tokens.map((to, ti) => {
        const from = at(pi, ti);
        if (from === to) return to;
        if (from === YARD) return to;
        if (from < to) return from + 1;
        return walking ? from : to;
      }),
    );
    if (JSON.stringify(next) === JSON.stringify(shown)) return;
    const timer = setTimeout(() => setShown(next), 130);
    return () => clearTimeout(timer);
  }, [players, shown]);
  return players.map((p, pi) => p.tokens.map((to, ti) => shown[pi]?.[ti] ?? to));
}

// Confetti from the middle when a token arrives home
const Celebration = ({ color, name }: { color: number; name: string }) => (
  <MotionConfig reducedMotion="user">
    <div role="status" className="absolute inset-0 z-30 grid place-items-center pointer-events-none">
      {Array.from({ length: 40 }, (_, i) => {
        const angle = (i / 40) * Math.PI * 2;
        const far = 22 + ((i * 13) % 26);
        return (
          <motion.span
            key={i}
            className="absolute w-2 h-3 rounded-sm"
            style={{ background: i % 3 ? HEX[color] : HEX[i % 4] }}
            initial={{ left: '50%', top: '50%', opacity: 1, rotate: 0 }}
            animate={{ left: `${50 + Math.cos(angle) * far}%`, top: [`50%`, `${50 + Math.sin(angle) * far}%`, `${62 + Math.sin(angle) * far}%`], opacity: [1, 1, 0], rotate: 540 }}
            transition={{ duration: 1.8, ease: 'easeOut' }}
          />
        );
      })}
      <motion.div
        className="absolute w-[20%] aspect-square rounded-full border-4"
        style={{ borderColor: HEX[color] }}
        initial={{ scale: 0.3, opacity: 1 }}
        animate={{ scale: 3.5, opacity: 0 }}
        transition={{ duration: 0.9, repeat: 1 }}
      />
      <motion.div
        className="rounded-2xl border-4 border-white px-5 py-2 text-center text-white shadow-2xl"
        style={{ background: HEX[color] }}
        initial={{ scale: 0, rotate: -20 }}
        animate={{ scale: [0, 1.25, 1], rotate: 0 }}
        transition={{ duration: 0.6 }}
      >
        <p className="text-2xl sm:text-4xl font-black italic">★ HOME! ★</p>
        <p className="text-xs sm:text-sm font-bold">{name}</p>
      </motion.div>
    </div>
  </MotionConfig>
);

interface Props {
  players: LudoPlayer[];
  turn: number;
  movable: number[]; // token numbers of the player in turn that may be clicked
  onToken: (token: number) => void;
}

export const Board: React.FC<Props> = ({ players, turn, movable, onToken }) => {
  const steps = useWalking(players);
  const tokens = players.flatMap((p, pi) =>
    steps[pi].map((step, ti) => ({ p, pi, ti, step, at: spot(p.color, step, ti) })),
  );

  const homeCounts = steps.map((t) => t.filter((s) => s === HOME).length).join();
  const lastCounts = useRef(homeCounts);
  const [party, setParty] = useState<{ color: number; name: string; key: string } | null>(null);
  useEffect(() => {
    const before = lastCounts.current.split(',');
    lastCounts.current = homeCounts;
    const who = homeCounts.split(',').findIndex((n, i) => Number(n) > Number(before[i]));
    if (who < 0) return;
    setParty({ color: players[who].color, name: players[who].name, key: homeCounts });
  }, [homeCounts]);
  useEffect(() => {
    if (!party) return;
    const timer = setTimeout(() => setParty(null), 2200);
    return () => clearTimeout(timer);
  }, [party]);
  const seen: Record<string, number> = {};

  return (
    <div className="relative aspect-square w-full rounded-lg sm:rounded-xl bg-slate-100 border-4 sm:border-8 border-[#7c4a21] shadow-[0_6px_0_#4a2a10,0_20px_30px_rgba(0,0,0,0.55)] sm:shadow-[0_10px_0_#4a2a10,0_30px_40px_rgba(0,0,0,0.55)]">
      {YARDS.map(([r, c], color) => (
        <div key={color} className="absolute p-[5%]" style={{ ...box(r, c, 6), background: HEX[color] }}>
          <div className="w-full h-full rounded-2xl bg-white shadow-inner" />
        </div>
      ))}
      {YARDS.flatMap(([r, c], color) =>
        SPOTS.map(([dr, dc], i) => (
          <div key={`${color}-${i}`} className="absolute rounded-full opacity-25" style={{ ...box(r + dr - 0.5, c + dc - 0.5), background: HEX[color] }} />
        )),
      )}
      {TRACK_CELLS.map(([r, c], i) => (
        <div
          key={i}
          className="absolute border border-slate-300 bg-white grid place-items-center text-slate-400 text-xs sm:text-lg leading-none"
          style={{ ...box(r, c), background: i % 13 === 0 ? HEX[i / 13] : undefined }}
        >
          {i % 13 !== 0 && SAFE_SQUARES.includes(i) ? '★' : ''}
        </div>
      ))}
      {HOME_CELLS.flatMap((cells, color) =>
        cells.map(([r, c]) => <div key={`${r}-${c}`} className="absolute border border-white/60" style={{ ...box(r, c), background: HEX[color] }} />),
      )}
      <div
        className="absolute"
        style={{ ...box(6, 6, 3), background: `conic-gradient(from 45deg, ${HEX[2]} 0 90deg, ${HEX[3]} 0 180deg, ${HEX[0]} 0 270deg, ${HEX[1]} 0)` }}
      />

      {tokens.map(({ p, pi, ti, step, at }) => {
        const key = at.join();
        const stack = (seen[key] = (seen[key] ?? -1) + 1);
        const canClick = pi === turn && movable.includes(ti);
        return (
          <button
            key={`${p.id}-${ti}`}
            aria-label={`${COLOR_NAMES[p.color]} token ${ti + 1}${step === HOME ? ', home' : ''}`}
            disabled={!canClick}
            onClick={() => onToken(ti)}
            className={`absolute rounded-full border-2 sm:border-[3px] border-white -translate-x-1/2 -translate-y-1/2 transition-all duration-150 ${
              canClick ? 'z-20 cursor-pointer ring-[3px] ring-slate-900 animate-pulse before:absolute before:-inset-2.5' : 'z-10'
            }`}
            style={{
              top: pct(at[0] - stack * 0.16),
              left: pct(at[1] + stack * 0.12),
              width: pct(step === HOME ? 0.66 : 0.88),
              height: pct(step === HOME ? 0.66 : 0.88),
              background: `radial-gradient(circle at 35% 30%, #fff 0 8%, ${HEX[p.color]} 55%, ${HEX[p.color]})`,
              boxShadow: '0 3px 0 rgba(0,0,0,0.45), 0 0 0 1px rgba(0,0,0,0.35)',
            }}
          />
        );
      })}

      {party && <Celebration key={party.key} color={party.color} name={party.name} />}
    </div>
  );
};

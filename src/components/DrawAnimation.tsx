import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Player, UnoCard } from '../types';
import { UnoCardComponent } from './UnoCardComponent';

interface Flight {
  key: string;
  count: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

const STEP = 0.18; // seconds between cards
const TRAVEL = 0.8;
const MAX_SHOWN = 6;

// A hand carries each new card from the draw pile to whoever received it.
// Driven by hand sizes, so it works for your own draws, computers, penalties and friends alike.
export const DrawAnimation: React.FC<{ players: Player[]; active: boolean }> = ({ players, active }) => {
  const layer = useRef<HTMLDivElement>(null);
  const counts = useRef<Record<string, number>>({});
  const [flights, setFlights] = useState<Flight[]>([]);

  useEffect(() => {
    if (!active) {
      counts.current = {};
      return;
    }
    const before = counts.current;
    counts.current = Object.fromEntries(players.map((p) => [p.id, p.cards.length]));

    const root = layer.current?.parentElement;
    const pile = root?.querySelector('[data-draw-pile]');
    if (!layer.current || !root || !pile) return;
    const origin = layer.current.getBoundingClientRect();
    const centre = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2 - origin.left, y: r.top + r.height / 2 - origin.top };
    };

    for (const p of players) {
      const count = p.cards.length - (before[p.id] ?? p.cards.length);
      const seat = root.querySelector(`[data-seat="${p.id}"]`);
      if (count <= 0 || !seat) continue;
      const flight = { key: `${p.id}-${Date.now()}`, count, from: centre(pile), to: centre(seat) };
      setFlights((f) => [...f, flight]);
      setTimeout(() => setFlights((f) => f.filter((x) => x.key !== flight.key)), (TRAVEL + STEP * MAX_SHOWN + 0.4) * 1000);
    }
  }, [players, active]);

  return (
    <div ref={layer} aria-hidden="true" className="absolute inset-0 z-[46] pointer-events-none overflow-hidden">
      {flights.map((f) => (
        <React.Fragment key={f.key}>
          {Array.from({ length: Math.min(f.count, MAX_SHOWN) }, (_, i) => (
            <motion.div
              key={i}
              className="absolute left-0 top-0"
              initial={{ x: f.from.x, y: f.from.y, opacity: 0 }}
              animate={{ x: f.to.x, y: f.to.y, opacity: [0, 1, 1, 0] }}
              transition={{ delay: i * STEP, duration: TRAVEL, ease: 'easeInOut', opacity: { delay: i * STEP, duration: TRAVEL, times: [0, 0.1, 0.85, 1] } }}
            >
              <div className="relative -translate-x-1/2 -translate-y-1/2">
                <UnoCardComponent card={{} as UnoCard} faceDown={true} size="sm" />
                <span className="absolute -bottom-7 left-1/2 -translate-x-1/4 text-5xl drop-shadow-lg -rotate-12">🤚</span>
              </div>
            </motion.div>
          ))}
          <motion.span
            className="absolute left-0 top-0 rounded-full bg-rose-600 border-2 border-white px-3 py-1 text-sm font-black text-white whitespace-nowrap"
            initial={{ x: f.to.x - 20, y: f.to.y, opacity: 0 }}
            animate={{ y: f.to.y - 50, opacity: 1 }}
            transition={{ delay: TRAVEL * 0.7 }}
          >
            +{f.count}
          </motion.span>
        </React.Fragment>
      ))}
    </div>
  );
};

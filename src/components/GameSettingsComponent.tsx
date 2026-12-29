import React, { useState } from 'react';

interface GameSettingsProps {
  onStartGame: (botCount: number, botSpeed: number) => void;
  currentBotCount: number;
  currentBotSpeed: number;
}

const SPEEDS = [
  { label: 'Fast', value: 1000 },
  { label: 'Normal', value: 1800 },
  { label: 'Slow', value: 2800 },
];

export const GameSettingsComponent: React.FC<GameSettingsProps> = ({ onStartGame, currentBotCount, currentBotSpeed }) => {
  const [bots, setBots] = useState(currentBotCount);
  const [speed, setSpeed] = useState(currentBotSpeed);

  const option = (selected: boolean) =>
    `py-2 rounded-lg text-sm font-bold border cursor-pointer ${
      selected ? 'bg-amber-400 border-amber-400 text-slate-950' : 'bg-slate-950/40 border-slate-700 text-slate-300'
    }`;

  return (
    <div className="bg-slate-900 rounded-xl p-5 text-slate-100 space-y-5">
      <h2 className="text-lg font-black uppercase">Game settings</h2>

      <div>
        <p className="text-xs font-bold text-slate-400 mb-2">Computer players</p>
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((n) => (
            <button key={n} onClick={() => setBots(n)} aria-pressed={bots === n} className={option(bots === n)}>{n}</button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-bold text-slate-400 mb-2">Computer speed</p>
        <div className="grid grid-cols-3 gap-2">
          {SPEEDS.map((s) => (
            <button key={s.value} onClick={() => setSpeed(s.value)} aria-pressed={speed === s.value} className={option(speed === s.value)}>{s.label}</button>
          ))}
        </div>
      </div>

      <p className="text-xs text-slate-400 leading-relaxed">
        Match the color, number or symbol. Stack +2 or +4 on a +2, and only +4 on a +4, or take the whole total. Challenge a +4 you think was a bluff. Call UNO on your next-to-last card. First to 500 points wins.
      </p>

      <button onClick={() => onStartGame(bots, speed)} className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-black uppercase cursor-pointer">
        Start game
      </button>
    </div>
  );
};

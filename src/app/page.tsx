"use client";

import React, { useEffect, useState } from 'react';
import App from '../App';
import LudoGame from '../ludo/LudoGame';

type Game = 'uno' | 'ludo' | 'menu';

export default function Page() {
  const [game, setGame] = useState<Game | null>(null);

  // Invite links and reloads go straight back to their game
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setGame(params.has('room') ? 'uno' : params.has('ludo') ? 'ludo' : 'menu');
  }, []);

  if (game === 'uno') return <App onExit={() => setGame('menu')} />;
  if (game === 'ludo') return <LudoGame onExit={() => setGame('menu')} />;
  if (game === null) return null;

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_center,#0b3f78_0%,#06264d_55%,#03132b_100%)] flex flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-white text-2xl font-black uppercase tracking-widest">Choose a game</h1>
      <button onClick={() => setGame('uno')} className="btn-3d w-64 py-8 rounded-3xl bg-red-600 border-4 border-white text-5xl font-black italic text-amber-300 cursor-pointer hover:scale-105 transition-transform">
        UNO
      </button>
      <button onClick={() => setGame('ludo')} className="btn-3d w-64 py-8 rounded-3xl bg-emerald-600 border-4 border-white text-5xl font-black italic text-white cursor-pointer hover:scale-105 transition-transform">
        LUDO
      </button>
    </main>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { doc, setDoc, getDoc, updateDoc, onSnapshot, arrayUnion } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Board, HEX } from './Board';
import { COLOR_NAMES, HOME, LudoState, movable, move, newGame, pass, pickMove, roll } from './rules';

// Ludo rooms share the `rooms` collection (so the database rules already allow them), under their own ids
const roomRef = (code: string) => doc(db, 'rooms', `LUDO-${code}`);
const TURN_SECONDS = 30;
const HOST_GRACE_SECONDS = 5;

interface Member { id: string; name: string; isBot: boolean }
interface Room { id: string; hostId: string; status: 'setup' | 'playing'; players: Member[]; state: LudoState | null }

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const rollDie = () => 1 + Math.floor(Math.random() * 6);
const autoAct = (s: LudoState) => (s.dice === null ? roll(s, rollDie()) : movable(s).length ? move(s, pickMove(s)!) : pass(s));

function myIdentity() {
  let id = localStorage.getItem('url_uno_player_id');
  if (!id) {
    id = `user-${Math.random().toString(36).substring(2, 9)}`;
    localStorage.setItem('url_uno_player_id', id);
  }
  return { id, name: localStorage.getItem('url_uno_player_name') || '' };
}

const setUrl = (code: string) => window.history.replaceState(null, '', `${window.location.pathname}?ludo=${code}`);

const button = 'btn-3d rounded-2xl px-6 py-3 font-black uppercase tracking-wider cursor-pointer disabled:opacity-50';

export default function LudoGame({ onExit }: { onExit: () => void }) {
  const [me] = useState(myIdentity);
  const [name, setName] = useState(me.name);
  const [code, setCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [seats, setSeats] = useState(4);
  const [room, setRoom] = useState<Room | null>(null); // online only
  const [local, setLocal] = useState<LudoState | null>(null); // vs computer
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(TURN_SECONDS);

  const state = code ? (room?.state ?? null) : local;
  const stateRef = useRef(state);
  stateRef.current = state;

  const fail = (e: unknown) => {
    console.error('Ludo room error', e);
    setError('Could not reach the game room. Check your connection and try again.');
  };
  const profile = (): Member => {
    const clean = name.trim().slice(0, 15) || 'Player';
    localStorage.setItem('url_uno_player_name', clean);
    return { id: me.id, name: clean, isBot: false };
  };

  const commit = (next: LudoState) => {
    if (next === stateRef.current) return;
    stateRef.current = next;
    if (!code) return setLocal(next);
    setRoom((r) => (r ? { ...r, state: next } : r));
    updateDoc(roomRef(code), { state: next }).catch(fail);
  };

  const enter = (next: string) => {
    setError('');
    setCode(next);
    setUrl(next);
  };

  const join = async (target: string) => {
    const wanted = target.trim().toUpperCase();
    if (!wanted) return;
    try {
      const snap = await getDoc(roomRef(wanted));
      if (!snap.exists()) return setError('Room not found. Check the code.');
      const data = snap.data() as Room;
      if (!data.players.some((p) => p.id === me.id)) {
        if (data.status !== 'setup') return setError('That game has already started.');
        if (data.players.length >= 4) return setError('That room is full (4 players).');
        await updateDoc(roomRef(wanted), { players: arrayUnion(profile()) });
      }
      enter(wanted);
    } catch (e) {
      fail(e);
    }
  };

  const createRoom = async () => {
    const next = Math.random().toString(36).substring(2, 8).toUpperCase();
    try {
      await setDoc(roomRef(next), { id: `LUDO-${next}`, hostId: me.id, status: 'setup', game: 'ludo', players: [profile()], state: null });
      enter(next);
    } catch (e) {
      fail(e);
    }
  };

  // Opened from an invite link or a reload
  useEffect(() => {
    const invited = new URLSearchParams(window.location.search).get('ludo');
    // A new friend types a name first
    if (invited && me.name) join(invited);
    else if (invited) setJoinCode(invited);
  }, []);

  useEffect(() => {
    if (!code) return;
    return onSnapshot(roomRef(code), (snap) => snap.exists() && setRoom(snap.data() as Room), fail);
  }, [code]);

  const members = room?.players ?? [];
  const hostId = state ? state.players.find((p) => !p.isBot)?.id : members[0]?.id;
  const isHost = !code || hostId === me.id;

  const start = () => {
    const humans = code ? members.slice(0, 4) : [profile()];
    const bots = Array.from({ length: Math.max(0, seats - humans.length) }, (_, i) => ({ id: `bot-${i}`, name: `Computer ${i + 1}`, isBot: true }));
    const players = [...humans, ...bots];
    if (players.length < 2) return setError('At least 2 players are needed.');
    // "Play again" keeps the same table
    const next = newGame(state ? state.players.map(({ id, name, isBot }) => ({ id, name, isBot })) : players);
    // keep counting up so an old turn can never look like the new one
    next.version = (state?.version ?? 0) + 1;
    setError('');
    if (!code) return setLocal(next);
    updateDoc(roomRef(code), { status: 'playing', state: next }).catch(fail);
  };

  const leave = () => {
    if (code && room) {
      const s = room.state;
      // shortcut: last write wins if two players write at the same instant; use a transaction if that shows up
      updateDoc(roomRef(code), {
        players: members.filter((p) => p.id !== me.id),
        ...(s ? { state: { ...s, players: s.players.map((p) => (p.id === me.id ? { ...p, isBot: true } : p)), version: s.version + 1 } } : {}),
      }).catch(fail);
    }
    setCode('');
    setRoom(null);
    setLocal(null);
    window.history.replaceState(null, '', window.location.pathname);
  };

  const actor = state && !state.winner ? state.players[state.turn] : null;
  const mine = actor?.id === me.id && !actor.isBot;
  const choices = state && mine ? movable(state) : [];

  // Computer turns, an automatic pass when nothing can move, and the 30-second clock
  useEffect(() => {
    setSecondsLeft(TURN_SECONDS);
    const s = stateRef.current;
    if (!s || !actor) return;
    if (actor.isBot) {
      if (!isHost) return;
      const timer = setTimeout(() => commit(autoAct(s)), 900);
      return () => clearTimeout(timer);
    }
    if (mine && s.dice !== null && movable(s).length === 0) {
      const timer = setTimeout(() => commit(pass(s)), 1200);
      return () => clearTimeout(timer);
    }
    const deadline = Date.now() + TURN_SECONDS * 1000;
    const interval = setInterval(() => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, left));
      // the player's own screen acts at 0; the host steps in later if that player is gone
      if ((mine && left <= 0) || (!mine && isHost && left <= -HOST_GRACE_SECONDS)) {
        clearInterval(interval);
        commit(autoAct(s));
      }
    }, 250);
    return () => clearInterval(interval);
  }, [state?.version, actor?.isBot, isHost]);

  return (
    <main className="min-h-dvh overflow-x-hidden bg-[radial-gradient(ellipse_at_center,#0b3f78_0%,#06264d_55%,#03132b_100%)] text-white flex flex-col items-center gap-2 p-2 sm:p-3">
      <header className="w-full max-w-xl flex items-center justify-between">
        <button onClick={() => { leave(); onExit(); }} className="rounded-full bg-black/40 px-4 py-1.5 text-sm font-bold cursor-pointer">← Games</button>
        <h1 className="text-3xl font-black italic text-amber-300 title-3d">LUDO</h1>
        {state || code ? (
          <button onClick={leave} className="rounded-full bg-rose-600 px-4 py-1.5 text-sm font-bold cursor-pointer">Leave</button>
        ) : (
          <span className="w-20" />
        )}
      </header>

      {error && <p role="alert" className="rounded-full bg-rose-600 px-4 py-1 text-sm font-bold">{error}</p>}

      {!state && !code && (
        <div className="w-full max-w-xs flex flex-col gap-3 mt-4">
          <label className="text-sm font-bold">
            Your name
            <input value={name} maxLength={15} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl bg-white text-slate-900 px-3 py-2" />
          </label>
          <SeatPicker seats={seats} onPick={setSeats} />
          <button onClick={start} className={`${button} bg-emerald-500 text-slate-950`}>Play vs computer</button>
          <button onClick={createRoom} className={`${button} bg-amber-400 text-slate-950`}>Create room</button>
          <form className="flex gap-2 mt-2" onSubmit={(e) => { e.preventDefault(); join(joinCode); }}>
            <input value={joinCode} maxLength={6} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} aria-label="Room code" placeholder="Room code" className="min-w-0 flex-1 rounded-xl bg-white text-slate-900 px-3 py-2 uppercase" />
            <button type="submit" className={`${button} bg-slate-950`}>Join</button>
          </form>
        </div>
      )}

      {!state && code && (
        <div className="w-full max-w-xs flex flex-col gap-3 mt-4 text-center">
          <p className="text-sm font-bold">Room code</p>
          <p className="text-4xl font-black tracking-widest text-amber-300">{code}</p>
          <button onClick={() => navigator.clipboard.writeText(window.location.href)} className="text-sm underline cursor-pointer">Copy invite link</button>
          <ul className="space-y-1">
            {members.map((p, i) => (
              <li key={p.id} className="rounded-xl bg-black/40 px-3 py-2 font-bold">{p.name}{i === 0 && ' · host'}{p.id === me.id && ' (you)'}</li>
            ))}
          </ul>
          {isHost ? (
            <>
              <SeatPicker seats={seats} onPick={setSeats} />
              <p className="text-xs text-slate-300">Computer players fill the empty seats.</p>
              <button onClick={start} className={`${button} bg-emerald-500 text-slate-950`}>Start game</button>
            </>
          ) : (
            <p className="text-sm text-slate-300">Waiting for the host to start...</p>
          )}
        </div>
      )}

      {state && (
        <div className="w-full flex-1 flex flex-col items-center justify-center gap-3 sm:gap-4">
          <ul className="w-full max-w-xl grid gap-1.5" style={{ gridTemplateColumns: `repeat(${state.players.length}, minmax(0, 1fr))` }}>
            {state.players.map((p, i) => {
              const active = i === state.turn && !state.winner;
              return (
                <li key={p.id} className={`rounded-xl px-1.5 py-1.5 border-2 text-center text-[11px] sm:text-xs font-bold transition-transform ${active ? 'border-white -translate-y-0.5' : 'border-transparent opacity-80'}`} style={{ background: `${HEX[p.color]}${active ? '' : '66'}` }}>
                  <span className="block truncate">{p.id === me.id ? 'You' : p.name}</span>
                  <span className="flex justify-center gap-1 mt-1" aria-label={`${COLOR_NAMES[p.color]}: ${p.tokens.filter((t) => t === HOME).length} of 4 home`}>
                    {p.tokens.map((_, n) => (
                      <span key={n} className={`w-2 h-2 rounded-full border border-white ${n < p.tokens.filter((t) => t === HOME).length ? 'bg-white' : ''}`} />
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="relative w-full" style={{ maxWidth: 'min(36rem, calc(100dvh - 15rem))', minWidth: 'min(100%, 18rem)' }}>
            <Board players={state.players} turn={state.turn} movable={choices} onToken={(t) => commit(move(state, t))} />
            {state.winner && (
              <motion.div initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.8 }} className="absolute inset-0 z-40 grid place-items-center">
                <div className="rounded-2xl bg-slate-900 border-4 border-amber-400 px-6 py-4 text-center shadow-2xl">
                  <p className="text-4xl">🏆</p>
                  <p className="text-xl font-black">{state.winner === me.id ? 'You win!' : state.message}</p>
                  {isHost ? (
                    <button onClick={start} className={`${button} bg-emerald-500 text-slate-950 mt-3`}>Play again</button>
                  ) : (
                    <p className="text-sm text-slate-300 mt-2">Waiting for the host...</p>
                  )}
                </div>
              </motion.div>
            )}
          </div>

          <div className="w-full max-w-xl rounded-3xl bg-black/40 border border-white/10 p-3 flex items-center gap-4 overflow-hidden relative">
            <motion.button
              key={state.version}
              initial={{ rotate: state.dice === null ? 0 : -360, scale: state.dice === null ? 1 : 0.5 }}
              animate={{ rotate: 0, scale: 1 }}
              disabled={!mine || state.dice !== null}
              onClick={() => commit(roll(state, rollDie()))}
              aria-label={mine && state.dice === null ? 'Roll the die' : `Die shows ${state.lastRoll}`}
              className={`btn-3d shrink-0 w-20 h-20 rounded-2xl bg-white grid grid-cols-3 grid-rows-3 p-2.5 ${mine && state.dice === null ? 'cursor-pointer ring-4 ring-amber-300' : ''}`}
            >
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} className={`m-auto w-3 h-3 rounded-full ${PIPS[state.lastRoll].includes(i) ? 'bg-slate-900' : ''}`} />
              ))}
            </motion.button>
            <div role="status" className="min-w-0 font-bold">
              {actor && (
                <p className="text-lg text-amber-300 leading-tight">
                  {mine ? (state.dice === null ? 'Tap the die to roll' : choices.length ? 'Tap a glowing token' : 'No move') : `${actor.name}'s turn`}
                </p>
              )}
              <p className="text-sm text-slate-200">{state.message}</p>
            </div>
            {actor && !actor.isBot && (
              <span
                aria-label={`${secondsLeft} seconds left`}
                className={`absolute bottom-0 left-0 h-1.5 transition-[width] duration-300 ${secondsLeft <= 10 ? 'bg-rose-500' : 'bg-amber-300'}`}
                style={{ width: `${(secondsLeft / TURN_SECONDS) * 100}%` }}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}

const SeatPicker = ({ seats, onPick }: { seats: number; onPick: (n: number) => void }) => (
  <div>
    <p className="text-sm font-bold mb-1">Players</p>
    <div className="grid grid-cols-3 gap-2">
      {[2, 3, 4].map((n) => (
        <button key={n} onClick={() => onPick(n)} aria-pressed={seats === n} className={`rounded-xl py-2 font-black cursor-pointer ${seats === n ? 'bg-amber-400 text-slate-950' : 'bg-black/40'}`}>{n}</button>
      ))}
    </div>
  </div>
);

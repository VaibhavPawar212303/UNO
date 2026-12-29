"use client";

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Lock,
  Unlock,
  FolderSync,
  Zap,
  Globe,
  Plus,
  RefreshCw,
  Info,
  Sliders,
  Play,
  Volume2,
  VolumeX,
  Radio,
  HelpCircle,
  Award,
  AlertTriangle,
  History,
  ShieldCheck,
  ZapOff,
  Clock,
  MessageSquare,
  Volume1,
  MessageSquareText
} from 'lucide-react';

import { Player, UnoCard, CardColor, GameLog } from './types';
import { generateDefaultDeck, shuffleDeck, canPlayCard } from './deckGenerator';
import { WIN_SCORE, handPoints, matchOver, openingTurn, isBluff, pickCard } from './rules';
import { UnoCardComponent, cardSymbol } from './components/UnoCardComponent';
import { GameSettingsComponent } from './components/GameSettingsComponent';
import { GameLogsComponent } from './components/GameLogsComponent';
import { ColorChooserDialog } from './components/ColorChooserDialog';

// Firebase Integrations
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { doc, setDoc, updateDoc, getDoc, getDocFromServer, onSnapshot, arrayUnion } from 'firebase/firestore';
import { PrivateRoomDialog } from './components/PrivateRoomDialog';
import { Network } from 'lucide-react';

// Group and sort player cards by protocol (color) for better spatial organization
const sortUserCards = (cards: UnoCard[]) => {
  if (!cards) return [];
  const colorOrder: Record<CardColor, number> = { red: 0, blue: 1, green: 2, yellow: 3, wild: 4 };
  const typeOrder: Record<string, number> = { number: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 };
  
  return [...cards].sort((a, b) => {
    const colorA = colorOrder[a.color] ?? 99;
    const colorB = colorOrder[b.color] ?? 99;
    if (colorA !== colorB) {
      return colorA - colorB;
    }
    
    // Within same protocol, sort by type
    const typeA = typeOrder[a.type] ?? 99;
    const typeB = typeOrder[b.type] ?? 99;
    if (typeA !== typeB) {
      return typeA - typeB;
    }
    
    // Within same type, sort by value
    return String(a.value).localeCompare(String(b.value), undefined, { numeric: true });
  });
};

// Sound synthesis helper using standard browser procedural Audio Web API
const synthSound = (type: 'play' | 'draw' | 'uno' | 'warn' | 'success' | 'alert') => {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    
    // Resume context if suspended
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'play') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.12);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else if (type === 'draw') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(380, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.08);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } else if (type === 'uno') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08); // E5
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else if (type === 'warn') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(120, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(90, ctx.currentTime + 0.25);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else if (type === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, ctx.currentTime); // A4
      osc.frequency.setValueAtTime(554.37, ctx.currentTime + 0.08); // C#5
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.16); // E5
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.3);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } else if (type === 'alert') {
      // Diagnostic rapid beep
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(440, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    }
  } catch (e) {
    // Silently proceed if AudioContext is blocked
  }
};

const BOT_IDENTITIES = [
  { name: 'Rushikesh', avatar: '👦' },
  { name: 'jaydeep joshi', avatar: '🟢' },
  { name: 'guest055985', avatar: '🖥️' },
  { name: 'Priya', avatar: '👩' },
  { name: 'Amit', avatar: '🧔' },
  { name: 'Sneha', avatar: '👧' },
  { name: 'Rahul', avatar: '🧑' },
  { name: 'Neha', avatar: '👱' },
  { name: 'Sagar', avatar: '😎' },
];

// The first human still in the room hosts it: runs the bots, the timer and relaunches
const hostIdOf = (list: Player[]) => list.find((p) => !p.isBot)?.id;

const QUICK_MESSAGES = ['Hurry up! ⏰', 'Nice one! 👏', 'Oh no! 😭', 'Take that! 🔥', 'Good luck! 🍀', 'Well played! 🤝'];
const BOT_REPLIES = ['Ha! 😂', 'Thanks! 🙌', 'Just wait...', 'Not so fast! 😏', 'Oops!'];

const TURN_SECONDS = 30;
const HOST_GRACE_SECONDS = 5; // then the host moves for a player whose tab is gone

export default function App() {
  const [deck, setDeck] = useState<UnoCard[]>([]);
  const [discardPile, setDiscardPile] = useState<UnoCard[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentPlayerIndex, setCurrentPlayerIndex] = useState<number>(0);
  const [pendingDraw, setPendingDraw] = useState<number>(0); // cards waiting from stacked +2 / +4
  const pendingDrawRef = useRef(0);
  const updatePendingDraw = (n: number) => {
    pendingDrawRef.current = n;
    setPendingDraw(n);
  };
  const [challenge, setChallenge] = useState<{ by: string; bluff: boolean } | null>(null); // open Wild +4 challenge
  const challengeRef = useRef<{ by: string; bluff: boolean } | null>(null);
  const updateChallenge = (c: { by: string; bluff: boolean } | null) => {
    challengeRef.current = c;
    setChallenge(c);
  };
  const [unoTarget, setUnoTarget] = useState<string | null>(null); // can be caught until the next player acts
  const unoTargetRef = useRef<string | null>(null);
  const updateUnoTarget = (id: string | null) => {
    unoTargetRef.current = id;
    setUnoTarget(id);
  };
  const [scores, setScores] = useState<Record<string, number>>({});
  const scoresRef = useRef<Record<string, number>>({});
  const updateScores = (next: Record<string, number>) => {
    scoresRef.current = next;
    setScores(next);
  };
  const [turnLeft, setTurnLeft] = useState<number>(TURN_SECONDS);
  const turnTimeoutRef = useRef<(overdue: number) => void>(() => {});
  const [popupCardId, setPopupCardId] = useState<string>('');
  const [turnCounter, setTurnCounter] = useState<number>(0);
  const [gameDirection, setGameDirection] = useState<'clockwise' | 'counter-clockwise'>('clockwise');
  const [activeColor, setActiveColor] = useState<CardColor>('red');
  const [gameStatus, setGameStatus] = useState<'setup' | 'playing' | 'game-over'>('setup');
  const [isDealing, setIsDealing] = useState<boolean>(false);
  const [winner, setWinner] = useState<string | null>(null);
  
  // Custom configurations
  const [botCount, setBotCount] = useState<number>(3);
  const [botSpeedMs, setBotSpeedMs] = useState<number>(1800);
  
  // Game states
  const [unoDeclared, setUnoDeclared] = useState<{ [playerId: string]: boolean }>({});
  const [logs, setLogs] = useState<GameLog[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isColorChooserOpen, setIsColorChooserOpen] = useState<boolean>(false);
  const [pendingWildCard, setPendingWildCard] = useState<{ card: UnoCard; index: number } | null>(null);
  
  // Handle Drawn Card State (if the drawn card can be played immediately)
  const [drawnPlayableCard, setDrawnPlayableCard] = useState<UnoCard | null>(null);

  // Bot Thinking visual transition states
  const [isBotThinking, setIsBotThinking] = useState<boolean>(false);

  // New Immersion visual states
  const [secondsElapsed, setSecondsElapsed] = useState<number>(0);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number>(0);
  const [gameStartedAt, setGameStartedAt] = useState<string | null>(null);
  const [activeSpeech, setActiveSpeech] = useState<{ [playerId: string]: string }>({});
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isLogsOpen, setIsLogsOpen] = useState<boolean>(false);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [windowWidth, setWindowWidth] = useState<number>(1024);

  // Online Private Room & Lobby States
  const [myPlayerId, setMyPlayerId] = useState<string>('');
  const [roomId, setRoomId] = useState<string>('');
  const [isMultiplayer, setIsMultiplayer] = useState<boolean>(false);
  const [myIndex, setMyIndex] = useState<number>(-1);
  const [isRoomDialogOpen, setIsRoomDialogOpen] = useState<boolean>(false);
  const [userName, setUserName] = useState<string>('');
  const [userAvatar, setUserAvatar] = useState<string>('💻');
  const [isNamePromptOpen, setIsNamePromptOpen] = useState<boolean>(false);
  const [tempAvatar, setTempAvatar] = useState<string>('💻');

  const handleSetUserName = (name: string) => {
    setUserName(name);
    localStorage.setItem('url_uno_player_name', name);
  };

  const handleSetUserAvatar = (avatar: string) => {
    setUserAvatar(avatar);
    localStorage.setItem('url_uno_player_avatar', avatar);
  };

  const handleNamePromptSubmit = async (enteredName: string, enteredAvatar: string) => {
    localStorage.setItem('url_uno_player_name', enteredName);
    localStorage.setItem('url_uno_player_avatar', enteredAvatar);
    setUserName(enteredName);
    setUserAvatar(enteredAvatar);
    setIsNamePromptOpen(false);
    
    // Refresh offline player list instantly with the new name and avatar
    updatePlayers((prev) => 
      prev.map((p) => p.id === 'human' ? { ...p, name: enteredName, avatar: enteredAvatar } : p)
    );

    // If there was a pending room to join, auto join it now!
    const pendingRoomId = (window as any).pendingRoomIdToJoin;
    if (pendingRoomId) {
      delete (window as any).pendingRoomIdToJoin;
      try {
        const roomRef = doc(db, 'rooms', pendingRoomId);
        const docSnapshot = await getDoc(roomRef);
        if (docSnapshot.exists()) {
          const data = docSnapshot.data();
          const activePlayers = data.players || [];
          const existingIdx = activePlayers.findIndex((p: any) => p.id === myPlayerId);
          if (existingIdx !== -1) {
            setRoomId(pendingRoomId);
            setIsMultiplayer(true);
            setMyIndex(existingIdx);
            myIndexRef.current = existingIdx;
            localStorage.setItem('url_uno_active_room_id', pendingRoomId);
            const nextUrl = window.location.pathname + `?room=${pendingRoomId}`;
            window.history.replaceState(null, '', nextUrl);
            addLog('success', `Rejoined room ${pendingRoomId}`);
          } else if (data.status === 'setup' && activePlayers.length < 10) {
            const guestPlayer: Player = {
              id: myPlayerId,
              name: enteredName,
              isBot: false,
              cards: [],
              avatar: enteredAvatar,
              statusMsg: 'Connected Guest...',
              analytics: { cardsPlayed: 0, cardsDrawn: 0, skipsReceived: 0 },
            };
            const nextPlayers = [...activePlayers, guestPlayer];
            const assignedIndex = nextPlayers.length - 1;

            const updatedLogs = [
              ...(data.logs || []),
              {
                id: `log-${Math.random().toString(36).substring(2, 9)}`,
                timestamp: new Date().toLocaleTimeString(),
                type: 'info',
                message: `${enteredName} joined`
              }
            ];

            await updateDoc(roomRef, {
              players: arrayUnion(guestPlayer),
              logs: arrayUnion(updatedLogs[updatedLogs.length - 1]),
              updatedAt: new Date().toISOString()
            });

            setRoomId(pendingRoomId);
            setIsMultiplayer(true);
            setMyIndex(assignedIndex);
            myIndexRef.current = assignedIndex;
            localStorage.setItem('url_uno_active_room_id', pendingRoomId);
            const nextUrl = window.location.pathname + `?room=${pendingRoomId}`;
            window.history.replaceState(null, '', nextUrl);
          }
        }
      } catch (err) {
        console.error("Delayed joining failed", err);
      }
    }
  };

  // Synchronize resize listeners, load persistent state, and probe Firebase connection
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setWindowWidth(window.innerWidth);
      const handleResize = () => {
        setWindowWidth(window.innerWidth);
      };
      window.addEventListener('resize', handleResize);
      
      // Load user details
      let currentId = localStorage.getItem('url_uno_player_id');
      if (!currentId) {
        currentId = 'player-' + Math.random().toString(36).substring(2, 9);
        localStorage.setItem('url_uno_player_id', currentId);
      }
      setMyPlayerId(currentId);

      const savedName = localStorage.getItem('url_uno_player_name');
      const savedAvatar = localStorage.getItem('url_uno_player_avatar') || '💻';
      
      if (savedName) {
        setUserName(savedName);
        setUserAvatar(savedAvatar);
      } else {
        setIsNamePromptOpen(true);
      }

      // Restore Room on Reload & sync from URL query
      const restoreRoomSync = async (playerId: string, name: string, avatar: string) => {
        try {
          const params = new URLSearchParams(window.location.search);
          const roomParam = params.get('room');
          const savedRoomId = localStorage.getItem('url_uno_active_room_id');
          const targetRoomId = (roomParam || savedRoomId || '').trim().toUpperCase();

          if (!targetRoomId) return;

          const roomRef = doc(db, 'rooms', targetRoomId);
          const docSnapshot = await getDoc(roomRef);
          if (!docSnapshot.exists()) {
            localStorage.removeItem('url_uno_active_room_id');
            const cleanUrl = window.location.pathname;
            window.history.replaceState(null, '', cleanUrl);
            return;
          }

          const data = docSnapshot.data();
          const activePlayers = data.players || [];
          const existingIdx = activePlayers.findIndex((p: any) => p.id === playerId);

          if (existingIdx !== -1) {
            setRoomId(targetRoomId);
            setIsMultiplayer(true);
            setMyIndex(existingIdx);
            myIndexRef.current = existingIdx;
            
            localStorage.setItem('url_uno_active_room_id', targetRoomId);
            const nextUrl = window.location.pathname + `?room=${targetRoomId}`;
            window.history.replaceState(null, '', nextUrl);
            
            addLog('success', `Rejoined room ${targetRoomId}`);
          } else {
            if (data.status === 'setup' && activePlayers.length < 10) {
              const guestPlayer: Player = {
                id: playerId,
                name: name,
                isBot: false,
                cards: [],
                avatar: avatar,
                statusMsg: 'Connected Guest...',
                analytics: { cardsPlayed: 0, cardsDrawn: 0, skipsReceived: 0 },
              };
              const nextPlayers = [...activePlayers, guestPlayer];
              const assignedIndex = nextPlayers.length - 1;

              const updatedLogs = [
                ...(data.logs || []),
                {
                  id: `log-${Math.random().toString(36).substring(2, 9)}`,
                  timestamp: new Date().toLocaleTimeString(),
                  type: 'info',
                  message: `${name} joined`
                }
              ];

              await updateDoc(roomRef, {
                players: arrayUnion(guestPlayer),
                logs: arrayUnion(updatedLogs[updatedLogs.length - 1]),
                updatedAt: new Date().toISOString()
              });

              setRoomId(targetRoomId);
              setIsMultiplayer(true);
              setMyIndex(assignedIndex);
              myIndexRef.current = assignedIndex;
              localStorage.setItem('url_uno_active_room_id', targetRoomId);
              
              const nextUrl = window.location.pathname + `?room=${targetRoomId}`;
              window.history.replaceState(null, '', nextUrl);
            }
          }
        } catch (err) {
          console.error("Auto-reconnection failed", err);
        }
      };

      if (savedName) {
        restoreRoomSync(currentId, savedName, savedAvatar);
      } else {
        const params = new URLSearchParams(window.location.search);
        const roomParam = params.get('room');
        const savedRoomId = localStorage.getItem('url_uno_active_room_id');
        const targetRoomId = (roomParam || savedRoomId || '').trim().toUpperCase();
        if (targetRoomId) {
          (window as any).pendingRoomIdToJoin = targetRoomId;
        }
      }

      return () => {
        window.removeEventListener('resize', handleResize);
      };
    }
  }, []);

  // Firebase connection test probe (Mandated by security audit rules)
  useEffect(() => {
    const probeConnection = async () => {
      try {
        await getDocFromServer(doc(db, 'test-connection-probe', 'ping'));
      } catch (err) {
        // Safe sandbox network mode
      }
    };
    probeConnection();
  }, []);

  // References for terminal and autoscrolls
  const botTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Sync references to always have the latest game state in async callbacks and timeouts
  const playersRef = useRef<Player[]>(players);
  playersRef.current = players;

  const discardPileRef = useRef<UnoCard[]>(discardPile);
  discardPileRef.current = discardPile;

  const deckRef = useRef<UnoCard[]>(deck);
  deckRef.current = deck;

  const activeColorRef = useRef<CardColor>(activeColor);
  activeColorRef.current = activeColor;

  const gameDirectionRef = useRef<'clockwise' | 'counter-clockwise'>(gameDirection);
  gameDirectionRef.current = gameDirection;

  const currentPlayerIndexRef = useRef<number>(currentPlayerIndex);
  currentPlayerIndexRef.current = currentPlayerIndex;

  const isMultiplayerRef = useRef<boolean>(isMultiplayer);
  isMultiplayerRef.current = isMultiplayer;

  const roomIdRef = useRef<string>(roomId);
  roomIdRef.current = roomId;

  const logsRef = useRef<GameLog[]>(logs);
  logsRef.current = logs;

  const unoDeclaredRef = useRef(unoDeclared);
  unoDeclaredRef.current = unoDeclared;

  const myIndexRef = useRef<number>(myIndex);
  myIndexRef.current = myIndex;

  // Pushes incremental changes to Firestore and triggers live onSnapshot updates
  const writeRoomSync = async (updates: Partial<any>) => {
    if (!isMultiplayerRef.current || !roomIdRef.current) return;
    try {
      const roomRef = doc(db, 'rooms', roomIdRef.current);
      await updateDoc(roomRef, {
        ...updates,
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomIdRef.current}`);
    }
  };

  // Real-time synchronization subscription for Multiplayer Private Lobby/Game
  useEffect(() => {
    if (!isMultiplayer || !roomId) return;

    const roomRef = doc(db, 'rooms', roomId);
    let lastStatus = '';
    const unsubscribe = onSnapshot(roomRef, (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      
      // Keep synchronous references up-to-date instantly to avoid lag or async racing:
      if (data.players) {
        setPlayers(data.players);
        playersRef.current = data.players;
        
        // Settle local index dynamically in case player list shifts
        const lookup = data.players.findIndex((p: any) => p.id === myPlayerId);
        if (lookup !== -1) {
          setMyIndex(lookup);
          myIndexRef.current = lookup;
        }
      }
      if (data.currentPlayerIndex !== undefined) {
        setCurrentPlayerIndex(data.currentPlayerIndex);
        currentPlayerIndexRef.current = data.currentPlayerIndex;
      }
      updatePendingDraw(data.pendingDraw ?? 0);
      updateChallenge(data.challenge ?? null);
      updateUnoTarget(data.unoTarget ?? null);
      updateScores(data.scores ?? {});
      if (data.discardPile) {
        setDiscardPile(data.discardPile);
        discardPileRef.current = data.discardPile;
      }
      if (data.deck) {
        setDeck(data.deck);
        deckRef.current = data.deck;
      }
      if (data.gameDirection) {
        setGameDirection(data.gameDirection);
        gameDirectionRef.current = data.gameDirection;
      }
      if (data.activeColor) {
        setActiveColor(data.activeColor);
        activeColorRef.current = data.activeColor;
      }
      if (data.status) {
        setGameStatus(data.status);
        if (data.status !== lastStatus) {
          lastStatus = data.status;
          setIsRoomDialogOpen(data.status === 'setup');
        }
        if (data.status !== 'playing') {
          setDrawnPlayableCard(null);
          setPendingWildCard(null);
          setIsColorChooserOpen(false);
        }
      }
      if (data.winnerId !== undefined) {
        setWinner(data.winnerId);
      }
      if (data.unoDeclared) {
        setUnoDeclared(data.unoDeclared);
      }
      if (data.logs) {
        setLogs(data.logs);
      }
      if (data.botSpeedMs !== undefined) {
        setBotSpeedMs(data.botSpeedMs);
      }
      if (data.speechBubbles) {
        setActiveSpeech(data.speechBubbles);
      }
      if (data.timeLimitMinutes !== undefined) {
        setTimeLimitMinutes(data.timeLimitMinutes);
      }
      if (data.gameStartedAt !== undefined) {
        setGameStartedAt(data.gameStartedAt);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `rooms/${roomId}`);
    });

    return () => unsubscribe();
  }, [isMultiplayer, roomId, myPlayerId]);

  const dealTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Drop whatever game is on screen (bots, hands, running deal) before entering or leaving a room
  const resetLocalGame = (roster: Player[]) => {
    if (dealTimerRef.current) clearInterval(dealTimerRef.current);
    if (botTimerRef.current) clearTimeout(botTimerRef.current);
    setIsDealing(false);
    setIsBotThinking(false);
    setGameStatus('setup');
    updatePlayers(roster);
    updateDeck([]);
    updateDiscardPile([]);
    updatePendingDraw(0);
    updateChallenge(null);
    updateUnoTarget(null);
    updateScores({});
    setWinner(null);
    setUnoDeclared({});
    setDrawnPlayableCard(null);
    setPendingWildCard(null);
    setIsColorChooserOpen(false);
    setActiveSpeech({});
    setSecondsElapsed(0);
    setTimeLimitMinutes(0);
    setGameStartedAt(null);
  };

  const handleCreateRoom = async (totalPlayersCount: number, fillWithBots: boolean, speed: number, timeLimitMin: number) => {
    const generatedRoomId = Math.random().toString(36).substring(2, 8).toUpperCase();
    
    const hostPlayer: Player = {
      id: myPlayerId,
      name: userName,
      isBot: false,
      cards: [],
      avatar: userAvatar,
      statusMsg: 'Connected as Host...',
      analytics: { cardsPlayed: 0, cardsDrawn: 0, skipsReceived: 0 },
    };

    const initialRoomData = {
      id: generatedRoomId,
      hostId: myPlayerId,
      hostName: userName,
      status: 'setup',
      players: [hostPlayer],
      currentPlayerIndex: 0,
      discardPile: [],
      deck: [],
      gameDirection: 'clockwise',
      activeColor: 'red',
      winnerId: null,
      unoDeclared: {},
      timeLimitMinutes: timeLimitMin,
      gameStartedAt: null,
      logs: [{
        id: `log-${Math.random().toString(36).substring(2, 9)}`,
        timestamp: new Date().toLocaleTimeString(),
        type: 'system',
        message: `${userName} created room ${generatedRoomId}`
      }],
      botSpeedMs: speed,
      botCount: totalPlayersCount,
      fillWithBots: fillWithBots,
      pendingDraw: 0,
      updatedAt: new Date().toISOString()
    };

    try {
      const roomRef = doc(db, 'rooms', generatedRoomId);
      await setDoc(roomRef, initialRoomData);
      resetLocalGame([hostPlayer]);

      setRoomId(generatedRoomId);
      setIsMultiplayer(true);
      setMyIndex(0);
      myIndexRef.current = 0;
      localStorage.setItem('url_uno_active_room_id', generatedRoomId);
      if (typeof window !== 'undefined') {
        const nextUrl = window.location.pathname + `?room=${generatedRoomId}`;
        window.history.replaceState(null, '', nextUrl);
      }
      addLog('success', `Room ${generatedRoomId} created`);
      playSound('success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `rooms/${generatedRoomId}`);
    }
  };

  const handleJoinRoom = async (targetRoomId: string) => {
    const cleanedRoomId = targetRoomId.trim().toUpperCase();
    if (!cleanedRoomId) return;

    try {
      const roomRef = doc(db, 'rooms', cleanedRoomId);
      const docSnapshot = await getDoc(roomRef);
      if (!docSnapshot.exists()) {
        alert('Room not found. Check the code and try again.');
        return;
      }

      const data = docSnapshot.data();
      if (data.status !== 'setup') {
        alert('That game has already started.');
        return;
      }

      const activePlayers = data.players || [];
      if (activePlayers.length >= 10) {
        alert('That room is full (10 players).');
        return;
      }

      const existingIdx = activePlayers.findIndex((p: any) => p.id === myPlayerId);
      let nextPlayers = [...activePlayers];
      let assignedIndex = existingIdx;

      if (existingIdx === -1) {
        const guestPlayer: Player = {
          id: myPlayerId,
          name: userName,
          isBot: false,
          cards: [],
          avatar: userAvatar,
          statusMsg: 'Connected Guest...',
          analytics: { cardsPlayed: 0, cardsDrawn: 0, skipsReceived: 0 },
        };
        nextPlayers.push(guestPlayer);
        assignedIndex = nextPlayers.length - 1;
      }

      const initialLogs = data.logs || [];
      const updatedLogs = [
        ...initialLogs,
        {
          id: `log-${Math.random().toString(36).substring(2, 9)}`,
          timestamp: new Date().toLocaleTimeString(),
          type: 'info',
          message: `${userName} joined`
        }
      ];

      await updateDoc(roomRef, {
        ...(existingIdx === -1 && { players: arrayUnion(nextPlayers[assignedIndex]) }),
        logs: arrayUnion(updatedLogs[updatedLogs.length - 1]),
        updatedAt: new Date().toISOString()
      });

      resetLocalGame(nextPlayers);
      setRoomId(cleanedRoomId);
      setIsMultiplayer(true);
      setMyIndex(assignedIndex);
      myIndexRef.current = assignedIndex;
      localStorage.setItem('url_uno_active_room_id', cleanedRoomId);
      if (typeof window !== 'undefined') {
        const nextUrl = window.location.pathname + `?room=${cleanedRoomId}`;
        window.history.replaceState(null, '', nextUrl);
      }
      playSound('success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${cleanedRoomId}`);
    }
  };

  const handleLaunchRoomGame = async () => {
    if (!isMultiplayer || !roomId) return;

    try {
      const roomRef = doc(db, 'rooms', roomId);
      const docSnapshot = await getDoc(roomRef);
      if (!docSnapshot.exists()) return;
      const data = docSnapshot.data();

      let activePlayers = [...(data.players || [])];
      const fillWithBots = data.fillWithBots;
      const targetCount = data.botCount || 4;

      // Fill with bots up to target count
      if (fillWithBots && activePlayers.length < targetCount) {
        const remainingSlots = targetCount - activePlayers.length;
        for (let i = 0; i < remainingSlots; i++) {
          const identity = BOT_IDENTITIES[i % BOT_IDENTITIES.length];
          activePlayers.push({
            id: `bot-${i}-${Math.random().toString(36).substring(2, 6)}`,
            name: `${identity.name} (CPU)`,
            isBot: true,
            cards: [],
            avatar: identity.avatar,
            statusMsg: 'Ready',
            analytics: { cardsPlayed: 0, cardsDrawn: 0, skipsReceived: 0 },
          });
        }
      }

      if (activePlayers.length < 2) {
        alert('At least 2 players are needed. Invite a friend, or create a room with bots.');
        return;
      }

      const loadedDeck = shuffleDeck(generateDefaultDeck());

      // Deal cards
      const currentDeck = [...loadedDeck];
      activePlayers.forEach((player) => {
        player.cards = currentDeck.splice(0, 7);
      });

      const startCard = currentDeck.splice(currentDeck.findIndex((c) => c.type !== 'wild4'), 1)[0];
      const opening = openingTurn(startCard, activePlayers.length);

      const initialLogs = data.logs || [];
      const playLogs = [
        ...initialLogs,
        {
          id: `log-${Math.random().toString(36).substring(2, 9)}`,
          timestamp: new Date().toLocaleTimeString(),
          type: 'system',
          message: `Game started with ${activePlayers.length} players`
        },
        {
          id: `log-${Math.random().toString(36).substring(2, 9)}`,
          timestamp: new Date().toLocaleTimeString(),
          type: 'info',
          message: `First card: ${startCard.color} ${startCard.value}`
        }
      ];

      await updateDoc(roomRef, {
        status: 'playing',
        players: activePlayers,
        deck: currentDeck,
        discardPile: [startCard],
        ...opening,
        challenge: null,
        unoTarget: null,
        scores: data.status === 'game-over' && !matchOver(data.scores ?? {}) ? data.scores : {},
        winnerId: null,
        unoDeclared: {},
        gameStartedAt: new Date().toISOString(),
        logs: playLogs,
        updatedAt: new Date().toISOString()
      });

      setIsRoomDialogOpen(false);
      playSound('success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const handleLeaveRoom = async () => {
    const leavingRoomId = roomId;
    isMultiplayerRef.current = false;
    setIsMultiplayer(false);
    setRoomId('');
    setMyIndex(-1);
    myIndexRef.current = -1;
    resetLocalGame([]); // back to the start menu
    setIsRoomDialogOpen(false);
    localStorage.removeItem('url_uno_active_room_id');
    if (typeof window !== 'undefined') {
      const cleanUrl = window.location.pathname;
      window.history.replaceState(null, '', cleanUrl);
    }
    addLog('warn', 'You left the room');

    if (!leavingRoomId) return;
    try {
      const roomRef = doc(db, 'rooms', leavingRoomId);
      const data = (await getDoc(roomRef)).data();
      if (!data) return;
      const remaining = data.status === 'setup'
        ? data.players.filter((p: Player) => p.id !== myPlayerId)
        : data.players.map((p: Player) => (p.id === myPlayerId ? { ...p, isBot: true } : p));
      await updateDoc(roomRef, { players: remaining, updatedAt: new Date().toISOString() });
    } catch (err) {
      console.error('Could not leave room cleanly', err);
    }

  };

  // Wrapper utilities to keep both state and synchronous refs perfectly in sync:
  const updateDeck = (newDeck: UnoCard[]) => {
    deckRef.current = newDeck;
    setDeck(newDeck);
  };

  const updateDiscardPile = (newDiscard: UnoCard[]) => {
    discardPileRef.current = newDiscard;
    setDiscardPile(newDiscard);
  };

  const updatePlayers = (updater: Player[] | ((prev: Player[]) => Player[])) => {
    if (typeof updater === 'function') {
      setPlayers((prev) => {
        const next = updater(prev);
        playersRef.current = next;
        return next;
      });
    } else {
      playersRef.current = updater;
      setPlayers(updater);
    }
  };

  const updateCurrentPlayerIndex = (newIndex: number) => {
    currentPlayerIndexRef.current = newIndex;
    setCurrentPlayerIndex(newIndex);
    setTurnCounter((prev) => prev + 1);
  };

  const updateActiveColor = (newProto: CardColor) => {
    activeColorRef.current = newProto;
    setActiveColor(newProto);
  };

  const updateGameDirection = (newDir: 'clockwise' | 'counter-clockwise') => {
    gameDirectionRef.current = newDir;
    setGameDirection(newDir);
  };

  // Sound triggering decorator
  const playSound = (type: 'play' | 'draw' | 'uno' | 'warn' | 'success' | 'alert') => {
    if (soundEnabled) {
      synthSound(type);
    }
  };

  // Log appending helper
  const addLog = (type: GameLog['type'], message: string) => {
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
    setLogs((prev) => [
      ...prev,
      {
        id: `log-${Math.random().toString(36).substring(2, 9)}`,
        timestamp: timeStr,
        type,
        message,
      },
    ]);
  };

  // Start a fresh deployment
  const startNewGame = (botsToLoad: number, speed: number, keepScores = false) => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
    }

    if (dealTimerRef.current) clearInterval(dealTimerRef.current);

    const loadedDeck = shuffleDeck(generateDefaultDeck());

    // Initialize players
    const humanPlayer: Player = {
      id: 'human',
      name: localStorage.getItem('url_uno_player_name') || userName || 'Guest',
      isBot: false,
      cards: [],
      avatar: localStorage.getItem('url_uno_player_avatar') || userAvatar || '💻',
      statusMsg: 'Ready',
      analytics: { cardsPlayed: 0, cardsDrawn: 0, skipsReceived: 0 },
    };

    const tempPlayers: Player[] = [humanPlayer];
    for (let i = 0; i < botsToLoad; i++) {
      const identity = BOT_IDENTITIES[i % BOT_IDENTITIES.length];
      tempPlayers.push({
        id: `bot-${i}`,
        name: identity.name,
        isBot: true,
        cards: [],
        avatar: identity.avatar,
        statusMsg: 'Ready',
        analytics: { cardsPlayed: 0, cardsDrawn: 0, skipsReceived: 0 },
      });
    }

    // Prepare all players in the sandbox with empty hand buffers for proper round-robin deal
    const currentDeck = [...loadedDeck];
    const initialPlayers = tempPlayers.map((player) => ({
      ...player,
      cards: [],
      statusMsg: 'Awaiting hand... ⏳',
    }));

    const startCard = currentDeck.splice(currentDeck.findIndex((c) => c.type !== 'wild4'), 1)[0];
    const opening = openingTurn(startCard, initialPlayers.length);
    
    updateDeck(currentDeck);
    updateDiscardPile([startCard]);
    updatePlayers(initialPlayers);
    updateCurrentPlayerIndex(opening.currentPlayerIndex);
    updatePendingDraw(opening.pendingDraw);
    updateGameDirection(opening.gameDirection);
    updateActiveColor(opening.activeColor);
    updateChallenge(null);
    updateUnoTarget(null);
    if (!keepScores) updateScores({});
    setGameStatus('playing');
    setWinner(null);
    setUnoDeclared({});
    setDrawnPlayableCard(null);
    setPendingWildCard(null);
    setIsColorChooserOpen(false);
    setIsBotThinking(false);
    setSecondsElapsed(0);
    setTimeLimitMinutes(0);
    setGameStartedAt(null);
    setActiveSpeech({});

    // Initial Logs
    setLogs([]);
    addLog('info', `First card: ${startCard.color} ${startCard.value}`);
    playSound('success');

    // EXQUISITE CARD SHUFFLING & ROUND-ROBIN DISTRIBUTION PIPELINE
    setIsDealing(true);
    addLog('system', 'Dealing cards...');

    const cardsToDeal: { playerIdx: number; card: UnoCard }[] = [];
    // Deal 7 cards per player in round-robin fashion (Player 0, Player 1, Player 2, Player 3, Player 0, ...)
    for (let round = 0; round < 7; round++) {
      for (let pIdx = 0; pIdx < initialPlayers.length; pIdx++) {
        const nextCard = currentDeck.shift();
        if (nextCard) {
          cardsToDeal.push({ playerIdx: pIdx, card: nextCard });
        }
      }
    }

    // Sequentially distribute cards step-by-step
    let currentStep = 0;
    const dealTimer = dealTimerRef.current = setInterval(() => {
      if (currentStep >= cardsToDeal.length) {
        clearInterval(dealTimer);
        setIsDealing(false);
        updateDeck(currentDeck); // final deck sync
        addLog('success', 'Cards dealt. Game on!');
        return;
      }

      const { playerIdx, card } = cardsToDeal[currentStep];

      // Mutate the player list to append the newly received card to the target player
      setPlayers((prevPlayers) => {
        return prevPlayers.map((p, pIdx) => {
          if (pIdx === playerIdx) {
            return {
              ...p,
              cards: [...p.cards, card],
              statusMsg: 'Getting cards...',
            };
          }
          return p;
        });
      });

      // Play soft mechanical card drawing chime sound for tactile immersion!
      playSound('draw');

      currentStep++;
    }, 150); // 150ms delay per packet deal
  };

  // The round winner scores the cards left in the other hands
  const scoreRound = (winnerId: string) => {
    const points = handPoints(playersRef.current.filter((p) => p.id !== winnerId).flatMap((p) => p.cards));
    const next = { ...scoresRef.current, [winnerId]: (scoresRef.current[winnerId] ?? 0) + points };
    updateScores(next);
    return next;
  };

  const handleTimeoutGameOver = async () => {
    const currentPlayers = playersRef.current;
    if (!currentPlayers || currentPlayers.length === 0) return;

    // Find the player with fewest cards remaining
    let bestPlayer = currentPlayers[0];
    let minCards = currentPlayers[0].cards ? currentPlayers[0].cards.length : 99;
    
    currentPlayers.forEach((p) => {
      const count = p.cards ? p.cards.length : 99;
      if (count < minCards) {
        minCards = count;
        bestPlayer = p;
      }
    });

    const msg = `🏆 Time up! ${bestPlayer.name} wins with the fewest cards (${minCards}).`;
    addLog('success', msg);
    const nextScores = scoreRound(bestPlayer.id);
    setWinner(bestPlayer.id);
    setGameStatus('game-over');
    playSound('success');

    if (isMultiplayerRef.current && roomIdRef.current) {
      const nextLogItem = {
        id: `log-${Math.random().toString(36).substring(2, 9)}`,
        timestamp: new Date().toLocaleTimeString(),
        type: 'success' as const,
        message: msg
      };
      
      writeRoomSync({
        winnerId: bestPlayer.id,
        scores: nextScores,
        status: 'game-over',
        logs: [...logsRef.current, nextLogItem]
      });
    }
  };

  // Timer Tick Trigger
  useEffect(() => {
    if (gameStatus !== 'playing' || isDealing) return;
    const interval = setInterval(() => {
      let nextSeconds = secondsElapsed + 1;
      
      if (isMultiplayer && gameStartedAt) {
        const elapsed = Math.floor((Date.now() - new Date(gameStartedAt).getTime()) / 1000);
        nextSeconds = elapsed >= 0 ? elapsed : 0;
        setSecondsElapsed(nextSeconds);
      } else {
        setSecondsElapsed((prev) => {
          nextSeconds = prev + 1;
          return nextSeconds;
        });
      }

      // Check timeout
      if (timeLimitMinutes > 0) {
        const secondsLimit = timeLimitMinutes * 60;
        if (nextSeconds >= secondsLimit) {
          clearInterval(interval);
          
          // Check if we are host or off-line
          const isHost = !isMultiplayer || hostIdOf(playersRef.current) === myPlayerId;
          if (isHost) {
            handleTimeoutGameOver();
          }
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [gameStatus, isMultiplayer, gameStartedAt, timeLimitMinutes, myPlayerId, isDealing]);

  // Speech helper
  const triggerSpeech = (playerId: string, msg: string) => {
    setActiveSpeech((prev) => ({ ...prev, [playerId]: msg }));
    playSound('play');

    if (isMultiplayerRef.current) {
      writeRoomSync({
        speechBubbles: { [playerId]: msg }
      });
      setTimeout(() => {
        writeRoomSync({
          speechBubbles: {}
        });
      }, 3000);
    } else {
      setTimeout(() => {
        setActiveSpeech((prev) => {
          const copy = { ...prev };
          delete copy[playerId];
          return copy;
        });
      }, 3000);
    }
  };

  const sendChat = (text: string) => {
    if (!text) return;
    triggerSpeech(players[isMultiplayer ? myIndex : 0]?.id ?? 'human', text);
    setIsChatOpen(false);
    // A computer player answers
    const bots = players.filter((p) => p.isBot);
    const bot = bots[Math.floor(Math.random() * bots.length)];
    if (bot) setTimeout(() => triggerSpeech(bot.id, BOT_REPLIES[Math.floor(Math.random() * BOT_REPLIES.length)]), 1200);
  };

  // Stop any pending bot move on unmount
  useEffect(() => {
    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
    };
  }, []);

  // Compute next turn index
  const getNextTurnIndex = (direction: 'clockwise' | 'counter-clockwise', currentIndex: number, totalPlayers: number) => {
    const step = direction === 'clockwise' ? 1 : -1;
    return (currentIndex + step + totalPlayers) % totalPlayers;
  };

  // Deck drawing handler
  const drawCardForPlayer = (playerIndex: number, count: number = 1, skipCloudSync: boolean = false): UnoCard[] => {
    let currentDeck = [...deckRef.current];
    let discarded = [...discardPileRef.current];
    
    // If deck is depleted, recycle discard pile (keeping the top card)
    if (currentDeck.length < count) {
      if (discarded.length > 1) {
        const topDiscardCard = discarded.pop()!;
        const recycledCards = shuffleDeck(discarded);
        currentDeck = [...currentDeck, ...recycledCards];
        discarded = [topDiscardCard];
        addLog('warn', `Reshuffled ${recycledCards.length} played cards into the draw pile`);
      }
      if (currentDeck.length < count) {
        currentDeck = [...currentDeck, ...shuffleDeck(generateDefaultDeck())];
        addLog('warn', 'Added a new deck to the draw pile');
      }
    }

    const drawn = currentDeck.splice(0, count);
    
    updateDeck(currentDeck);
    updateDiscardPile(discarded);

    // Give cards to target player
    const updatedPlayers = playersRef.current.map((p, idx) => {
      if (idx === playerIndex) {
        const updatedCards = [...p.cards, ...drawn];
        return {
          ...p,
          cards: updatedCards,
          analytics: {
            ...p.analytics,
            cardsDrawn: p.analytics.cardsDrawn + count,
          },
        };
      }
      return p;
    });

    updatePlayers(updatedPlayers);

    const drawerId = updatedPlayers[playerIndex]?.id;
    if (drawerId && unoDeclaredRef.current[drawerId]) {
      const { [drawerId]: _, ...others } = unoDeclaredRef.current;
      unoDeclaredRef.current = others;
      setUnoDeclared(others);
      writeRoomSync({ unoDeclared: others });
    }

    // Multiplayer Cloud Sync
    if (isMultiplayerRef.current && !skipCloudSync) {
      writeRoomSync({
        deck: currentDeck,
        discardPile: discarded,
        players: updatedPlayers
      });
    }

    // If active card drawn is 1, return it for immediate feedback evaluation
    return drawn;
  };

  // Interactive user call UNO
  const handleDeclareUno = () => {
    const localPlayerIdx = isMultiplayerRef.current ? myIndexRef.current : 0;
    const userCards = players[localPlayerIdx]?.cards || [];
    const activeUser = players[localPlayerIdx];
    if (!activeUser) return;

    if (userCards.length <= 2) {
      const updatedUno = { ...unoDeclared, [activeUser.id]: true };
      setUnoDeclared(updatedUno);
      const detailMsg = `${activeUser.name} called UNO!`;
      addLog('success', detailMsg);
      const stillTarget = unoTargetRef.current === activeUser.id ? null : unoTargetRef.current;
      updateUnoTarget(stillTarget);
      playSound('uno');
      triggerSpeech(activeUser.id, 'UNO! ☝️');

      if (isMultiplayerRef.current) {
        writeRoomSync({
          unoDeclared: updatedUno,
          unoTarget: stillTarget,
          logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'success', message: detailMsg }]
        });
      }
    } else {
      addLog('danger', `Too early to call UNO: you have ${userCards.length} cards`);
      playSound('warn');
    }
  };

  // Whoever forgot to call UNO draws 2, if caught before the next player acts
  const catchUno = () => {
    const targetIndex = playersRef.current.findIndex((p) => p.id === unoTargetRef.current);
    updateUnoTarget(null);
    if (targetIndex === -1 || playersRef.current[targetIndex].cards.length !== 1) return;
    const message = `${playersRef.current[targetIndex].name} forgot to call UNO and draws 2`;
    addLog('danger', message);
    drawCardForPlayer(targetIndex, 2, true);
    playSound('alert');
    writeRoomSync({
      deck: deckRef.current,
      discardPile: discardPileRef.current,
      players: playersRef.current,
      unoTarget: null,
      logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'danger', message }],
    });
  };

  // Challenge the last Wild +4. Returns true if it was a bluff, so the challenger still has the turn.
  const challengeWildFour = (challengerIndex: number) => {
    const open = challengeRef.current;
    if (!open) return false;
    updateChallenge(null);
    const offenderIndex = playersRef.current.findIndex((p) => p.id === open.by);
    const challenger = playersRef.current[challengerIndex]?.name;
    const offender = playersRef.current[offenderIndex]?.name;
    const message = open.bluff
      ? `${challenger} challenged: ${offender} was bluffing and draws 4`
      : `${challenger} challenged and lost: the +4 was legal`;
    addLog('warn', message);
    triggerSpeech(playersRef.current[challengerIndex].id, open.bluff ? 'Bluff caught! 😏' : 'Oh no! 😭');

    if (!open.bluff) {
      takePenalty(challengerIndex, 2);
      return false;
    }
    drawCardForPlayer(offenderIndex, 4, true);
    updatePendingDraw(Math.max(0, pendingDrawRef.current - 4));
    writeRoomSync({
      deck: deckRef.current,
      discardPile: discardPileRef.current,
      players: playersRef.current,
      pendingDraw: pendingDrawRef.current,
      challenge: null,
      logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'warn', message }],
    });
    return true;
  };

  // Execution card playing trigger
  const playCardFromHand = (playerIndex: number, cardId: string, chosenColor?: Exclude<CardColor, 'wild'>) => {
    const localPlayerIdx = isMultiplayerRef.current ? myIndexRef.current : 0;
    const activePlayer = playersRef.current[playerIndex];
    if (!activePlayer || currentPlayerIndexRef.current !== playerIndex) return;

    const cardIndex = activePlayer.cards.findIndex((c) => c.id === cardId);
    if (cardIndex === -1) {
      if (activePlayer.isBot) {
        addLog('warn', `${activePlayer.name} skipped a turn`);
        const nextIndex = getNextTurnIndex(gameDirectionRef.current, playerIndex, playersRef.current.length);
        updateCurrentPlayerIndex(nextIndex);
      }
      return;
    }

    const cardToPlay = activePlayer.cards[cardIndex];
    const topCard = discardPileRef.current[discardPileRef.current.length - 1];

    // Card matching guard (just safety, human is visually guarded)
    if (playerIndex === localPlayerIdx && !canPlayCard(cardToPlay, topCard, activeColorRef.current, pendingDrawRef.current) && !drawnPlayableCard) {
      addLog('danger', 'That card cannot be played now');
      playSound('warn');
      return;
    }

    // Wild cards need a color choice
    const deservesChooser = cardToPlay.color === 'wild';
    if (deservesChooser && !chosenColor) {
      if (playerIndex === localPlayerIdx) {
        // Open the color chooser
        setPendingWildCard({ card: cardToPlay, index: playerIndex });
        setIsColorChooserOpen(true);
        return;
      } else {
        // Computer picks the color it holds most
        chosenColor = selectBotColor(activePlayer);
      }
    }

    const bluff = cardToPlay.type === 'wild4' && isBluff(activePlayer.cards.filter((c) => c.id !== cardId), topCard, activeColorRef.current, pendingDrawRef.current);

    // Proceeding to place card in the pile
    updateDiscardPile([...discardPileRef.current, cardToPlay]);
    
    // Clear temporary play drawn helper
    setDrawnPlayableCard(null);

    // Subtract card from hand
    const nextHand = activePlayer.cards.filter((c) => c.id !== cardId);
    
    const updatedPlayers = playersRef.current.map((p, idx) => {
      if (idx === playerIndex) {
        return {
          ...p,
          cards: nextHand,
          statusMsg: 'Played a card',
          analytics: {
            ...p.analytics,
            cardsPlayed: p.analytics.cardsPlayed + 1,
          },
        };
      }
      return p;
    });

    // Write analytics update
    updatePlayers(updatedPlayers);

    playSound('play');

    // A call made just before playing the next-to-last card still counts
    const nextUnoDeclared = { ...unoDeclaredRef.current };
    if (nextHand.length !== 1) delete nextUnoDeclared[activePlayer.id];
    setUnoDeclared(nextUnoDeclared);

    // Check Win condition instantly
    if (nextHand.length === 0) {
      addLog('success', `🏆 ${activePlayer.name} wins!`);
      // A final +2 / +4 is still drawn by the next player and counts towards the score
      const owed = pendingDrawRef.current + (cardToPlay.type === 'draw2' ? 2 : cardToPlay.type === 'wild4' ? 4 : 0);
      if (owed > 0) drawCardForPlayer(getNextTurnIndex(gameDirectionRef.current, playerIndex, playersRef.current.length), owed, true);
      const nextScores = scoreRound(activePlayer.id);
      updateChallenge(null);
      updateUnoTarget(null);
      setWinner(activePlayer.id);
      updatePendingDraw(0);
      setGameStatus('game-over');
      playSound('success');
      writeRoomSync({
        deck: deckRef.current,
        discardPile: discardPileRef.current,
        players: playersRef.current,
        winnerId: activePlayer.id,
        scores: nextScores,
        pendingDraw: 0,
        challenge: null,
        unoTarget: null,
        status: 'game-over',
      });
      return;
    }

    // Print logs of plays
    const played = cardToPlay.color === 'wild' ? `${cardToPlay.type === 'wild4' ? 'Wild +4' : 'Wild'} (${chosenColor})` : `${cardToPlay.color} ${cardToPlay.value}`;
    const labelInfo = `${activePlayer.name} played ${played}`;
    
    // Log play
    addLog('info', labelInfo);

    // Apply special actions and compute who plays next
    let nextIndex = getNextTurnIndex(gameDirectionRef.current, playerIndex, playersRef.current.length);
    let nextDirection = gameDirectionRef.current;
    let nextColor = cardToPlay.color === 'wild' ? chosenColor || cardToPlay.color : cardToPlay.color;
    let nextPending = pendingDrawRef.current;

    if (cardToPlay.type === 'reverse') {
      if (playersRef.current.length === 2) {
        // In 2 players, reverse is Skip
        nextIndex = playerIndex;
        addLog('warn', 'With 2 players, Reverse works like Skip');
      } else {
        nextDirection = gameDirectionRef.current === 'clockwise' ? 'counter-clockwise' : 'clockwise';
        // Recalculate nextIndex based on the reversed direction
        nextIndex = getNextTurnIndex(nextDirection, playerIndex, playersRef.current.length);
      }
    } else if (cardToPlay.type === 'skip') {
      // Advancing again skips the next player
      nextIndex = getNextTurnIndex(nextDirection, nextIndex, playersRef.current.length);
      addLog('warn', 'Next player skipped');
    } else if (cardToPlay.type === 'draw2' || cardToPlay.type === 'wild4') {
      // Stacks: the next player adds a +2 / +4 or takes the whole total
      nextPending += cardToPlay.type === 'draw2' ? 2 : 4;
    }

    // Set updated operational states
    updateGameDirection(nextDirection);
    updatePendingDraw(nextPending);
    updateActiveColor(nextColor);
    updateCurrentPlayerIndex(nextIndex);

    // A +4 stacked on a +4 had no other choice, so only a fresh one can be challenged
    const nextChallenge = cardToPlay.type === 'wild4' && nextPending === 4 ? { by: activePlayer.id, bluff } : null;
    updateChallenge(nextChallenge);

    let nextTarget: string | null = null;
    if (nextHand.length === 1 && !nextUnoDeclared[activePlayer.id]) {
      // Computers remember to call UNO 85% of the time
      if (activePlayer.isBot && Math.random() < 0.85) {
        nextUnoDeclared[activePlayer.id] = true;
        addLog('warn', `${activePlayer.name}: UNO!`);
        triggerSpeech(activePlayer.id, 'UNO! ☝️');
        playSound('uno');
      } else {
        nextTarget = activePlayer.id;
        if (!activePlayer.isBot) addLog('warn', 'One card left: call UNO!');
      }
    }
    setUnoDeclared(nextUnoDeclared);
    updateUnoTarget(nextTarget);

    // Multiplayer Firestore Synchronization
    if (isMultiplayerRef.current) {
      const nextLogItem = {
        id: `log-${Math.random().toString(36).substring(2, 9)}`,
        timestamp: new Date().toLocaleTimeString(),
        type: 'info' as const,
        message: labelInfo
      };
      
      writeRoomSync({
        deck: deckRef.current,
        discardPile: [...discardPileRef.current],
        players: playersRef.current,
        currentPlayerIndex: nextIndex,
        pendingDraw: nextPending,
        gameDirection: nextDirection,
        activeColor: nextColor,
        unoDeclared: nextUnoDeclared,
        unoTarget: nextTarget,
        challenge: nextChallenge,
        logs: [...logsRef.current, nextLogItem]
      });
    }
  };

  const takePenalty = (playerIndex: number, extra = 0) => {
    const count = pendingDrawRef.current + extra;
    updatePendingDraw(0);
    updateChallenge(null);
    updateUnoTarget(null);
    drawCardForPlayer(playerIndex, count, true);
    playSound('draw');
    const nextIndex = getNextTurnIndex(gameDirectionRef.current, playerIndex, playersRef.current.length);
    updateCurrentPlayerIndex(nextIndex);
    const message = `${playersRef.current[playerIndex]?.name} takes ${count} cards`;
    addLog('warn', message);
    writeRoomSync({
      deck: deckRef.current,
      discardPile: discardPileRef.current,
      players: playersRef.current,
      currentPlayerIndex: nextIndex,
      pendingDraw: 0,
      challenge: null,
      unoTarget: null,
      logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'warn', message }],
    });
  };

  // Play a card for someone whose clock ran out, calling UNO for them
  const playFor = (playerIndex: number, card: UnoCard) => {
    const player = playersRef.current[playerIndex];
    if (player.cards.length === 2) unoDeclaredRef.current = { ...unoDeclaredRef.current, [player.id]: true };
    playCardFromHand(playerIndex, card.id, card.color === 'wild' ? selectBotColor(player) : undefined);
  };

  // Clock ran out: play the best card, else take the penalty or draw one (and play it if it fits)
  const autoPlay = (playerIndex: number) => {
    const player = playersRef.current[playerIndex];
    const topCard = discardPileRef.current[discardPileRef.current.length - 1];
    triggerSpeech(player.id, 'Time up! ⏰');
    addLog('warn', `${player.name} ran out of time`);

    const playable = player.cards.filter((c) => canPlayCard(c, topCard, activeColorRef.current, pendingDrawRef.current));
    const best = pickCard(playable, player.cards);
    if (best) return playFor(playerIndex, best);
    if (pendingDrawRef.current > 0) return takePenalty(playerIndex);

    updateUnoTarget(null);
    const drawn = drawCardForPlayer(playerIndex, 1, true)[0];
    playSound('draw');
    if (drawn && canPlayCard(drawn, topCard, activeColorRef.current)) return playFor(playerIndex, drawn);
    const nextIndex = getNextTurnIndex(gameDirectionRef.current, playerIndex, playersRef.current.length);
    updateCurrentPlayerIndex(nextIndex);
    writeRoomSync({
      deck: deckRef.current,
      discardPile: discardPileRef.current,
      players: playersRef.current,
      currentPlayerIndex: nextIndex,
      unoTarget: null,
      logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'warn', message: `${player.name} ran out of time` }],
    });
  };

  // Human draws card
  const handleHumanDraw = () => {
    const localPlayerIdx = isMultiplayerRef.current ? myIndexRef.current : 0;
    if (currentPlayerIndexRef.current !== localPlayerIdx || gameStatus !== 'playing' || drawnPlayableCard) return;

    if (pendingDrawRef.current > 0) {
      takePenalty(localPlayerIdx);
      return;
    }

    const topCard = discardPileRef.current[discardPileRef.current.length - 1];
    updateUnoTarget(null);
    writeRoomSync({ unoTarget: null });
    const drawn = drawCardForPlayer(localPlayerIdx, 1, true)[0];
    playSound('draw');

    if (drawn) {
      const activeUser = playersRef.current[localPlayerIdx];
      const detailLog = `${activeUser?.name || 'Player'} drew a card`;
      addLog('info', detailLog);
      
      // Standard UNO: If drawn card matches, player can play it immediately!
      if (canPlayCard(drawn, topCard, activeColorRef.current)) {
        setDrawnPlayableCard(drawn);
        addLog('success', 'You can play the card you drew');
        
        if (isMultiplayerRef.current) {
          writeRoomSync({
            deck: deckRef.current,
            discardPile: discardPileRef.current,
            players: playersRef.current,
            logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'info', message: detailLog }]
          });
        }
      } else {
        const nextIndex = getNextTurnIndex(gameDirectionRef.current, localPlayerIdx, playersRef.current.length);
        updateCurrentPlayerIndex(nextIndex);
        
        if (isMultiplayerRef.current) {
          writeRoomSync({
            deck: deckRef.current,
            discardPile: discardPileRef.current,
            players: playersRef.current,
            currentPlayerIndex: nextIndex,
            logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'info', message: detailLog }]
          });
        }
      }
    }
  };

  // Keep drawn card instead of playing it
  const handleKeepDrawnCard = () => {
    setDrawnPlayableCard(null);
    const localPlayerIdx = isMultiplayerRef.current ? myIndexRef.current : 0;
    const activeUser = playersRef.current[localPlayerIdx];
    const detailLog = `${activeUser?.name || 'Player'} kept the card`;
    addLog('info', detailLog);
    const nextIndex = getNextTurnIndex(gameDirectionRef.current, localPlayerIdx, playersRef.current.length);
    updateCurrentPlayerIndex(nextIndex);

    if (isMultiplayerRef.current) {
      writeRoomSync({
        currentPlayerIndex: nextIndex,
        logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'info', message: detailLog }]
      });
    }
  };

  // Wild Selector Resolution
  const resolveWildSelection = (chosen: Exclude<CardColor, 'wild'>) => {
    setIsColorChooserOpen(false);
    if (!pendingWildCard) {
      updateActiveColor(chosen);
      writeRoomSync({ activeColor: chosen });
      return;
    }

    playCardFromHand(pendingWildCard.index, pendingWildCard.card.id, chosen);
    setPendingWildCard(null);
  };

  // Bot Smart Decision: select color suited for hand
  const selectBotColor = (botPlayer: Player): Exclude<CardColor, 'wild'> => {
    const counts: Record<Exclude<CardColor, 'wild'>, number> = {
      red: 0,
      blue: 0,
      green: 0,
      yellow: 0,
    };

    botPlayer.cards.forEach((c) => {
      if (c.color !== 'wild') {
        counts[c.color]++;
      }
    });

    const entries = Object.entries(counts) as [Exclude<CardColor, 'wild'>, number][];
    entries.sort((a, b) => b[1] - a[1]);
    
    return entries[0][0]; // Most abundant protocol color
  };

  // Automated BOT cycle triggers
  useEffect(() => {
    if (gameStatus !== 'playing' || isDealing) return;

    const activePlayer = playersRef.current[currentPlayerIndex];
    if (!activePlayer || !activePlayer.isBot) {
      setIsBotThinking(false);
      return;
    }

    // MULTIPLAYER CONSTRAINT: Only the room host executes bot decisions!
    if (isMultiplayerRef.current) {
      if (myPlayerId !== hostIdOf(playersRef.current)) {
        setIsBotThinking(true);
        return;
      }
    }

    // Bot matches turn - compute delay move
    setIsBotThinking(true);
    const updatedPlayersMsg = playersRef.current.map((p, idx) => {
      if (idx === currentPlayerIndex) {
        return { ...p, statusMsg: 'Thinking...' };
      }
      return p;
    });
    updatePlayers(updatedPlayersMsg);

    botTimerRef.current = setTimeout(() => {
      executeBotMove();
    }, botSpeedMs);

    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
    };
  }, [currentPlayerIndex, gameStatus, turnCounter, botSpeedMs, isMultiplayer, myPlayerId, isDealing, players[currentPlayerIndex]?.isBot, hostIdOf(players)]);

  // Execute bot card mechanics
  const executeBotMove = () => {
    const botIndex = currentPlayerIndexRef.current;
    if (!playersRef.current[botIndex]) return;

    // Catch a missed UNO call before taking the turn
    if (unoTargetRef.current && unoTargetRef.current !== playersRef.current[botIndex].id && Math.random() < 0.7) catchUno();

    if (activeColorRef.current === 'wild') {
      const color = selectBotColor(playersRef.current[botIndex]);
      updateActiveColor(color);
      writeRoomSync({ activeColor: color });
    }

    // With nothing to stack, sometimes call the bluff
    const canStack = playersRef.current[botIndex].cards.some((c) => canPlayCard(c, discardPileRef.current[discardPileRef.current.length - 1], activeColorRef.current, pendingDrawRef.current));
    if (challengeRef.current && !canStack && Math.random() < 0.3 && !challengeWildFour(botIndex)) return;

    const botPlayer = playersRef.current[botIndex];
    const topCard = discardPileRef.current[discardPileRef.current.length - 1];

    // Find playable cards
    const playable = botPlayer.cards.filter((c) => canPlayCard(c, topCard, activeColorRef.current, pendingDrawRef.current));

    if (playable.length > 0) {
      // Bot strategic selection: prioritize action cards to trip others!
      const actionCards = playable.filter((c) => c.type !== 'number');
      const chosenCard = actionCards.length > 0 
        ? actionCards[Math.floor(Math.random() * actionCards.length)] 
        : playable[Math.floor(Math.random() * playable.length)];

      playCardFromHand(botIndex, chosenCard.id);
    } else if (pendingDrawRef.current > 0) {
      takePenalty(botIndex);
    } else {
      // Draw standard card from pile
      addLog('info', `${botPlayer.name} draws a card`);
      updateUnoTarget(null);
      writeRoomSync({ unoTarget: null });
      const drawn = drawCardForPlayer(botIndex, 1, true)[0];
      playSound('draw');

      if (drawn && canPlayCard(drawn, topCard, activeColorRef.current)) {
        // Played immediately!
        addLog('success', `${botPlayer.name} plays the drawn card`);
        
        if (isMultiplayerRef.current) {
          writeRoomSync({
            deck: deckRef.current,
            discardPile: discardPileRef.current,
            players: playersRef.current,
          });
        }

        // Timeout to simulate playing drawn card naturally
        botTimerRef.current = setTimeout(() => {
          playCardFromHand(botIndex, drawn.id);
        }, 800);
      } else {
        // Pass to next server
        addLog('info', `${botPlayer.name} passed`);
        const updatedPlayersPass = playersRef.current.map((p, idx) => {
          if (idx === botIndex) {
            return { ...p, statusMsg: 'Passed' };
          }
          return p;
        });
        updatePlayers(updatedPlayersPass);
        const nextIndex = getNextTurnIndex(gameDirectionRef.current, botIndex, playersRef.current.length);
        updateCurrentPlayerIndex(nextIndex);

        if (isMultiplayerRef.current) {
          writeRoomSync({
            deck: deckRef.current,
            discardPile: discardPileRef.current,
            players: updatedPlayersPass,
            currentPlayerIndex: nextIndex,
            logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'info', message: `${botPlayer.name} passed` }]
          });
        }
      }
    }
    
    setIsBotThinking(false);
  };

  const getColorDetails = (color: CardColor) => {
    const styles = { red: ['text-rose-400', 'bg-rose-500'], blue: ['text-sky-400', 'bg-sky-500'], green: ['text-emerald-400', 'bg-emerald-500'], yellow: ['text-amber-400', 'bg-amber-400'], wild: ['text-white', 'bg-white'] };
    const [textColor, dot] = styles[color];
    return { textColor, icon: <span className={`w-3 h-3 rounded-full ${dot}`} /> };
  };

  const activeColorDetails = getColorDetails(activeColor);
  const topDiscardCard = discardPile[discardPile.length - 1];

  // Format countdown starting from specified limit, or count up if unlimited
  const formatTimerResult = (sec: number) => {
    if (timeLimitMinutes === 0) {
      // Count up (elapsed)
      const mins = Math.floor(sec / 60);
      const secs = sec % 60;
      return `∞ ${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    } else {
      // Count down (remaining)
      const totalTime = timeLimitMinutes * 60;
      const remaining = Math.max(0, totalTime - sec);
      const mins = Math.floor(remaining / 60);
      const secs = remaining % 60;
      return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
  };

  const localPlayerIdx = isMultiplayer ? myIndex : 0;
  const isYourTurn = currentPlayerIndex === localPlayerIdx;

  useEffect(() => {
    if (gameStatus === 'playing' && !isDealing && activeColor === 'wild' && isYourTurn && !players[localPlayerIdx]?.isBot) {
      setIsColorChooserOpen(true);
    }
  }, [gameStatus, isDealing, activeColor, isYourTurn]);

  // What happens at 0: finish the choice in progress, otherwise play the turn for them
  turnTimeoutRef.current = (overdue: number) => {
    const index = currentPlayerIndexRef.current;
    const player = playersRef.current[index];
    if (!player || player.isBot) return;
    const mine = index === localPlayerIdx;
    const isHost = isMultiplayer && hostIdOf(playersRef.current) === myPlayerId;
    if (!mine && !(isHost && overdue >= HOST_GRACE_SECONDS)) return;

    if (mine && pendingWildCard) return resolveWildSelection(selectBotColor(player));
    if (activeColorRef.current === 'wild') {
      const color = selectBotColor(player);
      setIsColorChooserOpen(false);
      updateActiveColor(color);
      writeRoomSync({ activeColor: color });
    }
    setIsColorChooserOpen(false);
    if (mine && drawnPlayableCard) return playFor(index, drawnPlayableCard);
    autoPlay(index);
  };

  // A fresh clock for every turn (a new player, or a new top card when the same player goes again)
  useEffect(() => {
    setTurnLeft(TURN_SECONDS);
    if (gameStatus !== 'playing' || isDealing) return;
    const deadline = Date.now() + TURN_SECONDS * 1000;
    let fired = -1;
    const interval = setInterval(() => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      setTurnLeft(Math.max(0, left));
      // once at 0, and once more after the grace period for the host
      if (left <= 0 && (fired < 0 || (fired < HOST_GRACE_SECONDS && -left >= HOST_GRACE_SECONDS))) {
        fired = -left;
        turnTimeoutRef.current(fired);
      }
    }, 250);
    return () => clearInterval(interval);
  }, [gameStatus, isDealing, currentPlayerIndex, topDiscardCard?.id]);

  useEffect(() => {
    setPopupCardId('');
    if (gameStatus !== 'playing' || discardPile.length < 2 || !topDiscardCard || topDiscardCard.type === 'number') return;
    setPopupCardId(topDiscardCard.id);
    const timer = setTimeout(() => setPopupCardId(''), 1400);
    return () => clearTimeout(timer);
  }, [topDiscardCard?.id]);

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-2 sm:p-4 font-sans text-slate-100 select-none overflow-x-hidden relative">
      <h1 className="sr-only">UNO card game</h1>

      {/* Decorative Widescreen Gaming Console Box Container */}
      <div className="w-full max-w-5xl h-[78vh] sm:h-[82vh] min-h-[640px] sm:min-h-[700px] md:min-h-[770px] max-h-[840px] rounded-3xl relative border-8 border-slate-900 bg-[radial-gradient(ellipse_at_center,#1179c9_0%,#0a4f94_55%,#062a5c_100%)] shadow-[0_25px_50px_-12px_rgba(0,0,0,0.55)] overflow-hidden flex flex-col justify-between">

        {/* Start menu */}
        {gameStatus === 'setup' && !isMultiplayer && (
          <div className="absolute inset-x-0 bottom-0 top-16 z-[38] flex flex-col items-center justify-center gap-4 p-6 bg-[radial-gradient(ellipse_at_center,#1179c9_0%,#0a4f94_55%,transparent_100%)]">
            <p aria-hidden="true" className="text-6xl sm:text-8xl font-black italic text-white -rotate-6 drop-shadow-[4px_6px_0_rgba(0,0,0,0.6)] text-center">
              <span className="text-amber-300">UNO</span>
            </p>
            <div className="flex gap-2 mb-4" aria-hidden="true">
              {['bg-red-600', 'bg-blue-600', 'bg-emerald-600', 'bg-amber-400'].map((c, i) => (
                <span key={c} className={`w-10 h-14 rounded-lg border-2 border-white shadow-lg ${c}`} style={{ transform: `rotate(${(i - 1.5) * 10}deg)` }} />
              ))}
            </div>
            <button
              onClick={() => startNewGame(botCount, botSpeedMs)}
              className="w-64 py-4 rounded-2xl bg-slate-950 border-2 border-white/30 text-white font-black uppercase tracking-wider shadow-xl hover:scale-105 transition-transform cursor-pointer"
            >
              Play vs computer
            </button>
            <button
              onClick={() => setIsRoomDialogOpen(true)}
              className="w-64 py-4 rounded-2xl bg-amber-400 border-2 border-white/60 text-slate-950 font-black uppercase tracking-wider shadow-xl hover:scale-105 transition-transform cursor-pointer"
            >
              Play with friends
            </button>
          </div>
        )}

        {/* ----------------- TOP CONTROLS ----------------- */}
        <div className="w-full p-3 flex justify-between items-center z-30 relative pointer-events-none">
          <div className="flex items-center gap-2 pointer-events-auto">
            {/* Ticking Timer capsule */}
            <div className="bg-gradient-to-b from-amber-300 to-orange-500 border-2 border-slate-900 text-slate-950 rounded-full flex items-center gap-1.5 px-3 py-1 sm:py-1.5 shadow-md select-none">
              <Clock className="w-3.5 h-3.5 text-slate-950 animate-pulse" />
              <span className="text-[10px] sm:text-xs font-black tracking-wider font-sans leading-none">
                {formatTimerResult(secondsElapsed)}
              </span>
            </div>

            {/* Private Room / Multiplayer Trigger Button */}
            <button
              onClick={() => setIsRoomDialogOpen(true)}
              title="Rooms"
              className={`border-2 border-slate-900 border-b-4 border-b-slate-900 hover:brightness-105 active:border-b-2 active:translate-y-[2px] rounded-full flex items-center gap-1 px-3 py-1 text-[10px] sm:text-xs font-black uppercase tracking-wider shadow-md cursor-pointer transition-all ${
                isMultiplayer 
                  ? 'bg-emerald-500 hover:bg-emerald-600 text-slate-950 animate-pulse' 
                  : 'bg-rose-500 hover:bg-rose-600 text-slate-100'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              <span>{isMultiplayer ? `ROOM: ${roomId}` : 'PLAY WITH FRIENDS'}</span>
            </button>
          </div>

          {/* Top Right Utilities buttons */}
          <div className="pointer-events-auto flex items-center gap-2">
            {/* Logs button */}
            <button
              onClick={() => setIsLogsOpen(true)}
              title="Game log"
              className="bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-900 border-b-4 border-b-slate-900 hover:brightness-105 active:border-b-2 active:translate-y-[2px] rounded-xl w-10 h-10 flex items-center justify-center shadow-md cursor-pointer text-slate-900 font-extrabold transition-all"
            >
              <History className="w-5 h-5 text-slate-900" style={{ strokeWidth: 2.5 }} />
            </button>

            {/* Gear config button */}
            <button
              onClick={() => setIsSettingsOpen(true)}
              title="Settings"
              className="bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-900 border-b-4 border-b-slate-900 hover:brightness-105 active:border-b-2 active:translate-y-[2px] rounded-xl w-10 h-10 flex items-center justify-center shadow-md cursor-pointer text-slate-900 font-extrabold transition-all"
            >
              <Sliders className="w-5 h-5 text-slate-900" style={{ strokeWidth: 2.5 }} />
            </button>
          </div>
        </div>


        {/* ================= CENTRAL TABLE ================= */}
        <div className="absolute top-[45%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[200px] h-[170px] sm:w-[300px] sm:h-[220px] rounded-3xl bg-sky-400/10 border-2 border-sky-200/25 shadow-[0_0_60px_rgba(56,189,248,0.25)] z-35 flex items-center justify-center">

              {/* Staggered packet deal status loader overlap panel */}
              {isDealing && (
                <div className="absolute inset-0 bg-slate-950/95 backdrop-blur-md z-45 flex flex-col items-center justify-center text-center p-2 sm:p-4 rounded-3xl border-2 border-amber-500/25">
                  <motion.div 
                    animate={{ rotate: 360 }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }}
                    className="w-10 h-10 rounded-full border-4 border-amber-400/10 border-t-amber-400 mb-3 shadow-[0_0_15px_rgba(245,158,11,0.25)]"
                  />
                  <span className="text-[10px] sm:text-[11px] font-sans text-amber-400 font-extrabold uppercase tracking-widest animate-pulse leading-none">
                    Dealing...
                  </span>
                </div>
              )}

              {gameStatus === 'playing' && (
                <motion.div
                  key={gameDirection}
                  aria-hidden="true"
                  animate={{ rotate: gameDirection === 'clockwise' ? 360 : -360 }}
                  transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
                  className="absolute w-40 h-40 sm:w-52 sm:h-52 rounded-full border-4 border-dashed border-white/15 pointer-events-none"
                />
              )}

              {/* Draw and Discard deck central panel */}
              <div className="flex items-center justify-center gap-3 sm:gap-10 relative z-20">
                
                {/* Draw Stack */}
                <div className="flex flex-col items-center gap-1">
                  <button
                    disabled={!isYourTurn || gameStatus !== 'playing' || !!drawnPlayableCard || isDealing}
                    onClick={handleHumanDraw}
                    className={`group relative outline-none border-0 ${
                      isYourTurn && !drawnPlayableCard && !isDealing
                        ? 'cursor-pointer hover:scale-105 transition-transform'
                        : 'opacity-80'
                    }`}
                  >
                    {/* Visual Cards stack pile underneath */}
                    <div className="absolute -bottom-1 -right-1 w-16 sm:w-24 h-24 sm:h-36 bg-slate-900 border border-slate-700 rounded-lg -z-10 shadow" />
                    <div className="absolute -bottom-2 -right-2 w-16 sm:w-24 h-24 sm:h-36 bg-slate-950 border border-slate-800 rounded-lg -z-20 shadow" />
                    
                    {/* Top draw card */}
                    <UnoCardComponent card={{} as UnoCard} faceDown={true} size="sm" />
                    
                    {isYourTurn && !drawnPlayableCard && (
                      <div className="absolute inset-0 bg-sky-500/10 hover:bg-transparent rounded-lg flex items-center justify-center transition-colors pointer-events-none">
                        <span className="bg-slate-950/95 border border-amber-400 text-amber-400 text-[8px] font-sans px-1.5 py-0.5 rounded font-black uppercase tracking-wider shadow animate-bounce">
                          {pendingDraw > 0 ? `Take ${pendingDraw}` : 'Draw'}
                        </span>
                      </div>
                    )}
                  </button>
                  <span className="text-[10px] font-bold text-white/70 mt-1">
                    {deck.length} left
                  </span>
                </div>

                {/* Discard Pile */}
                <div className="flex flex-col items-center gap-1">
                  {topDiscardCard ? (
                    <div className="relative">
                      {/* Glistening halo in suit color */}
                      <div className={`absolute -inset-1.5 rounded-2xl blur-md opacity-80 -z-10 transition-all duration-500 animate-pulse ${
                        activeColor === 'red' ? 'bg-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.6)]' :
                        activeColor === 'blue' ? 'bg-sky-500 shadow-[0_0_20px_rgba(14,165,233,0.6)]' :
                        activeColor === 'green' ? 'bg-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.6)]' :
                        'bg-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.6)]'
                      }`} />
                      {/* Overlap background layers simulating piles */}
                      <div className="absolute top-1 left-1 w-16 sm:w-24 h-24 sm:h-36 bg-[#090d16]/30 border border-slate-800 rounded-lg -z-10 rotate-3" />
                      <UnoCardComponent card={topDiscardCard} size="sm" disabled={true} />
                    </div>
                  ) : (
                    <div className="w-16 sm:w-24 h-24 sm:h-36 rounded-xl border-2 border-dashed border-slate-400/50 flex items-center justify-center text-slate-850 font-sans text-xs select-none">
                      Empty
                    </div>
                  )}
                </div>

              </div>

              {/* Turn, colour and direction in one place */}
              {gameStatus === 'playing' && players[currentPlayerIndex] && (
                <div role="status" className="absolute -bottom-9 flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/50 border border-white/20 text-xs font-bold text-white whitespace-nowrap">
                  {!players[currentPlayerIndex].isBot && !isDealing && (
                    <span
                      role="timer"
                      aria-label={`${turnLeft} seconds left`}
                      className={`-ml-3 w-9 h-9 rounded-full grid place-items-center ${turnLeft <= 10 ? 'animate-pulse' : ''}`}
                      style={{ background: `conic-gradient(${turnLeft <= 10 ? '#f43f5e' : '#fbbf24'} ${(turnLeft / TURN_SECONDS) * 360}deg, rgba(255,255,255,0.15) 0)` }}
                    >
                      <span className="w-7 h-7 rounded-full bg-slate-950 grid place-items-center text-[11px] tabular-nums">{turnLeft}</span>
                    </span>
                  )}
                  <span className={isYourTurn ? 'text-amber-300' : ''}>
                    {isYourTurn ? 'Your turn' : `${players[currentPlayerIndex].name}'s turn`}
                  </span>
                  <span aria-label={gameDirection}>{gameDirection === 'clockwise' ? '↻' : '↺'}</span>
                  {activeColorDetails.icon}
                  <span className={activeColorDetails.textColor}>{activeColor.toUpperCase()}</span>
                  {pendingDraw > 0 && <span className="bg-rose-600 px-2 rounded-full">+{pendingDraw}</span>}
                </div>
              )}

            </div>

        {/* ================= SIDES PLAYERS CARDS & AVATARS ================= */}
        {(() => {
          const renderedPlayersList = (() => {
            if (players.length === 0) return [];
            const localIdx = isMultiplayer ? myIndex : 0;
            if (localIdx === -1 || localIdx >= players.length) return players;
            return [...players.slice(localIdx), ...players.slice(0, localIdx)];
          })();

          const opponents = renderedPlayersList.slice(1);
          const numOpponents = opponents.length;

          // Distribute opponent count clockwise
          let leftCount = 0;
          let topCount = 0;
          let rightCount = 0;

          for (let i = 0; i < numOpponents; i++) {
            if (i % 3 === 0) leftCount++;
            else if (i % 3 === 1) topCount++;
            else rightCount++;
          }

          let leftIdx = 0;
          let topIdx = 0;
          let rightIdx = 0;

          return opponents.map((oppPlayer, idx) => {
            const originalIndex = players.indexOf(oppPlayer);
            
            let side: 'left' | 'top' | 'right' = 'left';
            let sideIndex = 0;
            let sideTotal = 1;

            if (idx % 3 === 0) {
              side = 'left';
              sideIndex = leftIdx++;
              sideTotal = leftCount;
            } else if (idx % 3 === 1) {
              side = 'top';
              sideIndex = topIdx++;
              sideTotal = topCount;
            } else {
              side = 'right';
              sideIndex = rightIdx++;
              sideTotal = rightCount;
            }

            // Absolute positioning depending on side, with responsive adjustments
            let containerStyle: React.CSSProperties = {};
            const isMobile = windowWidth < 640;
            const bigBacks = !isMobile && numOpponents <= 3;

            if (side === 'left') {
              containerStyle = {
                position: 'absolute',
                left: isMobile ? '8px' : '16px',
                top: `${20 + (sideIndex + 0.5) * (45 / sideTotal)}%`,
                transform: 'translateY(-50%)',
              };
            } else if (side === 'right') {
              containerStyle = {
                position: 'absolute',
                right: isMobile ? '8px' : '16px',
                top: `${20 + (sideIndex + 0.5) * (45 / sideTotal)}%`,
                transform: 'translateY(-50%)',
              };
            } else { // top side
              containerStyle = {
                position: 'absolute',
                top: isMobile ? '8px' : '16px',
                left: `${15 + (sideIndex + 0.5) * (70 / sideTotal)}%`,
                transform: 'translateX(-50%)',
              };
            }

            const isActiveTurn = currentPlayerIndex === originalIndex;

            return (
              <div 
                key={oppPlayer.id} 
                style={containerStyle}
                className="flex flex-col items-center gap-1 z-20"
              >
                {/* Active spoken speech bubble overlay */}
                {activeSpeech[oppPlayer.id] && (
                  <div className="absolute top-full mt-1 left-1/2 -translate-x-1/2 bg-white text-slate-900 font-black text-sm px-3 py-2 rounded-2xl shadow-xl whitespace-nowrap z-50">
                    {activeSpeech[oppPlayer.id]}
                  </div>
                )}
                
                {/* Speech status description */}
                {!activeSpeech[oppPlayer.id] && oppPlayer.statusMsg && isActiveTurn && (
                  <div className="absolute top-full mt-1 left-1/2 z-30 -translate-x-1/2 bg-slate-950/85 border border-slate-700 text-[10px] sm:text-xs px-2 py-0.5 rounded shadow text-slate-300 font-sans whitespace-nowrap max-w-[130px] truncate">
                    {oppPlayer.statusMsg}
                  </div>
                )}

                {/* Opponent hand: overlapping card backs */}
                <div className="flex justify-center">
                  {Array.from({ length: Math.min(7, oppPlayer.cards.length) }).map((_, i) => (
                    <div key={i} className={i ? (bigBacks ? '-ml-14' : '-ml-7') : ''}>
                      <UnoCardComponent card={{} as UnoCard} faceDown={true} size={bigBacks ? 'sm' : 'xs'} disabled={true} />
                    </div>
                  ))}
                </div>

                {/* Name tag */}
                <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full border-2 text-[11px] font-bold whitespace-nowrap ${
                  isActiveTurn ? 'bg-amber-300 border-white text-slate-950' : 'bg-black/40 border-white/15 text-white'
                }`}>
                  <span>{oppPlayer.avatar}</span>
                  <span className="max-w-[90px] truncate">{oppPlayer.name}</span>
                  <span className="opacity-70">{oppPlayer.cards.length}</span>
                  {oppPlayer.cards.length === 1 && !unoDeclared[oppPlayer.id] && (
                    <span className="bg-rose-600 text-white text-[9px] px-1 rounded">UNO?</span>
                  )}
                </div>
              </div>
            );
          });
        })()}


        {gameStatus === 'playing' && !isDealing && unoTarget && unoTarget !== players[localPlayerIdx]?.id && (
          <button
            onClick={catchUno}
            className="absolute right-4 bottom-56 z-40 px-4 py-2 rounded-full bg-rose-600 border-2 border-white text-white text-xs font-black uppercase shadow-lg animate-pulse cursor-pointer"
          >
            Catch!
          </button>
        )}

        <AnimatePresence>
          {topDiscardCard && popupCardId === topDiscardCard.id && (
            <motion.div
              key={popupCardId}
              role="status"
              initial={{ scale: 0.3, opacity: 0, rotate: -20 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              exit={{ scale: 1.4, opacity: 0 }}
              className="absolute inset-0 z-[45] flex flex-col items-center justify-center pointer-events-none"
            >
              <span className={`text-8xl sm:text-9xl font-black italic drop-shadow-[5px_6px_0_rgba(0,0,0,0.7)] ${activeColorDetails.textColor}`}>
                {cardSymbol(topDiscardCard) === 'W' ? '★' : cardSymbol(topDiscardCard)}
              </span>
              <span className="mt-2 px-4 py-1 rounded-full bg-black/70 text-white text-lg font-black uppercase">
                {topDiscardCard.type === 'skip' && 'Skip!'}
                {topDiscardCard.type === 'reverse' && 'Reverse!'}
                {topDiscardCard.type === 'wild' && `Color: ${activeColor}`}
                {(topDiscardCard.type === 'draw2' || topDiscardCard.type === 'wild4') && `Draw ${pendingDraw}!`}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ---------- SPEAKER MUTE AUDIO BUTTON ---------- */}
        <div className="absolute right-3 top-16 z-30">
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            title={soundEnabled ? 'Mute Game' : 'Unmute Game'}
            className="bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-900 border-b-4 border-b-slate-900 hover:brightness-105 active:border-b-2 active:translate-y-[2px] rounded-xl w-10 h-10 flex items-center justify-center shadow-md transition-all cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-5 h-5 text-slate-900 animate-pulse" /> : <VolumeX className="w-5 h-5 text-slate-500" />}
          </button>
        </div>


        {/* ================= LOWER CONTROL CONSOLE ROW ================= */}
        <div className="w-full p-3 sm:p-4 flex justify-between items-end z-30 relative pointer-events-none mt-auto">
          
          {/* Chat button */}
          <button
            onClick={() => setIsChatOpen(!isChatOpen)}
            aria-expanded={isChatOpen}
            aria-label="Chat"
            className={`${gameStatus === 'playing' ? '' : 'invisible'} pointer-events-auto shrink-0 w-14 h-14 rounded-full bg-amber-400 border-4 border-white text-slate-950 flex items-center justify-center shadow-xl hover:scale-110 transition-transform cursor-pointer`}
          >
            <MessageSquare className="w-6 h-6" style={{ strokeWidth: 2.5 }} />
          </button>

          {/* ----- BOTTOM CENTER: VAIBHAV PATIL (YOUR HAND) ----- */}
          {(() => {
            const localPlayerIdx = isMultiplayer ? myIndex : 0;
            const humanPlayerObj = players[localPlayerIdx];
            if (!humanPlayerObj) return null;

            const isYourTurn = currentPlayerIndex === localPlayerIdx;

            return (
              <div className="pointer-events-auto flex flex-col items-center w-full max-w-[300px] sm:max-w-[520px] md:max-w-[880px] min-w-0 mb-0 relative group z-30">
                {/* Actively spoken quote speech bubble overlay */}
                {activeSpeech[humanPlayerObj.id] && (
                  <div className="absolute bottom-full mb-1 left-1/2 -translate-x-1/2 bg-white text-slate-900 font-black text-sm px-4 py-2 rounded-2xl shadow-xl whitespace-nowrap z-50">
                    {activeSpeech[humanPlayerObj.id]}
                  </div>
                )}


                {/* Hand: flat row, every card fully visible; scrolls sideways when it gets long */}
                <div className="w-full overflow-x-auto z-10 select-none">
                  <div className="flex w-max mx-auto gap-1.5 px-2 pt-5 pb-3">
                    {sortUserCards(humanPlayerObj.cards || []).map((card) => {
                      const isPlayable = isYourTurn && !drawnPlayableCard && canPlayCard(card, topDiscardCard, activeColor, pendingDraw) && !isDealing;
                      return (
                        <motion.div
                          key={card.id}
                          className={`flex-shrink-0 transition-[margin] ${isPlayable ? '-mt-3 mb-3' : ''}`}
                          initial={{ y: -220, scale: 0.15, opacity: 0 }}
                          animate={{ y: 0, scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 150, damping: 18 }}
                        >
                          <UnoCardComponent
                            card={card}
                            size="hand"
                            isPlayable={isPlayable}
                            disabled={!isPlayable}
                            onClick={() => playCardFromHand(localPlayerIdx, card.id)}
                          />
                        </motion.div>
                      );
                    })}
                  </div>
                  {humanPlayerObj.cards?.length === 0 && (
                    <div className="w-48 h-20 flex items-center justify-center border border-dashed border-slate-700 rounded-xl text-slate-500 font-sans text-xs mb-3">
                      Awaiting connection...
                    </div>
                  )}
                </div>

                {/* Capsule Name Tag with Active golden ring highlight */}
                <div className={`mt-0 px-4 py-1 rounded-full border-2 relative z-20 ${
                  isYourTurn
                    ? 'bg-amber-300 border-slate-900 text-slate-950 shadow-md'
                    : 'bg-slate-900 border-slate-800 text-slate-100'
                } transition-all duration-200`}>
                  <span className="font-sans font-black text-[11px] uppercase tracking-wider block">
                    {humanPlayerObj.name} · {humanPlayerObj.cards?.length || 0} {humanPlayerObj.cards?.length === 1 ? 'card' : 'cards'}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Keeps the hand centred */}
          <div className="w-12 shrink-0" />

          {gameStatus === 'playing' && !isDealing && (players[localPlayerIdx]?.cards.length === 1 || (players[localPlayerIdx]?.cards.length === 2 && isYourTurn)) && (
            <button
              onClick={handleDeclareUno}
              disabled={!!unoDeclared[players[localPlayerIdx].id]}
              className={`pointer-events-auto absolute right-4 bottom-28 z-40 w-24 h-24 rounded-full border-4 border-white text-white font-black italic text-2xl shadow-2xl ${
                unoDeclared[players[localPlayerIdx].id] ? 'bg-emerald-600' : 'bg-red-600 animate-bounce cursor-pointer'
              }`}
            >
              {unoDeclared[players[localPlayerIdx].id] ? '✓ UNO' : 'UNO!'}
            </button>
          )}
        </div>

        {/* --------------------- POPUP MODALS DIRECT PORTAL CONTROLS --------------------- */}

        {/* 1. CONFIG DIALOG COMPONENT OVERLAY */}
        {isSettingsOpen && (
          <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-md z-50 flex items-center justify-center p-3 animate-fade-in pointer-events-auto">
            <div className="w-full max-w-sm rounded-[24px] border-4 border-slate-800 shadow-2xl relative bg-slate-900 border border-slate-800 p-1">
              <button 
                onClick={() => setIsSettingsOpen(false)}
                className="absolute top-4 right-4 text-slate-400 hover:text-white font-sans text-[10px] font-bold cursor-pointer border border-slate-700/80 rounded-lg px-2 py-1 bg-slate-950/60 z-20"
              >
                ✕ CLOSE
              </button>
              <GameSettingsComponent
                onStartGame={(b, s) => {
                  if (isMultiplayer) handleLeaveRoom();
                  setBotCount(b);
                  setBotSpeedMs(s);
                  startNewGame(b, s);
                  setIsSettingsOpen(false);
                }}
                currentBotCount={botCount}
                currentBotSpeed={botSpeedMs}
              />
            </div>
          </div>
        )}

        {/* 2. HISTORY LOGS PORT DIALOG */}
        {isLogsOpen && (
          <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-md z-50 flex items-center justify-center p-3 animate-fade-in pointer-events-auto">
            <div className="w-full max-w-md rounded-2xl border-4 border-slate-800 shadow-2xl relative bg-slate-950 overflow-hidden flex flex-col p-1">
              <button 
                onClick={() => setIsLogsOpen(false)}
                className="absolute top-3.5 right-4 text-slate-400 hover:text-white font-sans text-[10px] font-bold cursor-pointer border border-slate-800 hover:border-slate-700 rounded-lg px-2 py-1 bg-slate-900 z-50"
              >
                ✕ CLOSE
              </button>
              <div className="p-2 h-full flex flex-col gap-2">
                <GameLogsComponent logs={logs} onClearLogs={() => setLogs([])} />
              </div>
            </div>
          </div>
        )}

        {gameStatus === 'playing' && isYourTurn && challenge && pendingDraw > 0 && (
          <div className="absolute top-[59%] left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 rounded-full bg-black/80 pl-4 pr-1.5 py-1.5 text-white text-sm font-bold whitespace-nowrap">
            Was that +4 a bluff?
            <button onClick={() => challengeWildFour(localPlayerIdx)} className="rounded-full bg-rose-600 px-4 py-1.5 font-black uppercase cursor-pointer">
              Challenge
            </button>
          </div>
        )}

        {/* 3. DRAWN PLAYABLE CARD DRAWER ALERT */}
        {drawnPlayableCard && (
          <div className="absolute top-[50%] -translate-y-1/2 left-1/2 -translate-x-1/2 w-[90%] max-w-sm bg-slate-900/95 backdrop-blur border border-sky-500/50 rounded-2xl p-3 flex flex-col items-center justify-between gap-2.5 z-40 shadow-xl pointer-events-auto">
            <span className="text-sm font-black text-white">You drew a card you can play</span>
            <UnoCardComponent card={drawnPlayableCard} size="sm" disabled />
            <div className="flex gap-2">
              <button
                onClick={() => playCardFromHand(localPlayerIdx, drawnPlayableCard.id)}
                className="px-6 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-black uppercase cursor-pointer"
              >
                Play it
              </button>
              <button
                onClick={handleKeepDrawnCard}
                className="px-6 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-sm font-black uppercase cursor-pointer"
              >
                Keep it
              </button>
            </div>
          </div>
        )}

        {/* 4. CHAT PANEL */}
        {isChatOpen && (
          <div className="absolute bottom-24 left-3 z-50 w-72 max-w-[calc(100%-1.5rem)] rounded-2xl bg-white text-slate-900 shadow-2xl p-3 pointer-events-auto animate-fade-in">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-black uppercase">Chat</span>
              <button onClick={() => setIsChatOpen(false)} aria-label="Close chat" className="px-2 text-slate-500 cursor-pointer">✕</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {QUICK_MESSAGES.map((text) => (
                <button key={text} onClick={() => sendChat(text)} className="rounded-xl bg-slate-100 hover:bg-amber-200 py-2 px-2 text-xs font-bold text-left cursor-pointer">
                  {text}
                </button>
              ))}
            </div>
            <form
              className="flex gap-2 mt-2"
              onSubmit={(e) => {
                e.preventDefault();
                sendChat(String(new FormData(e.currentTarget).get('message') ?? '').trim());
              }}
            >
              <input name="message" maxLength={40} autoComplete="off" aria-label="Message" placeholder="Type a message" className="min-w-0 flex-1 rounded-xl border-2 border-slate-200 px-3 py-2 text-sm select-text focus:outline-none focus:border-amber-400" />
              <button type="submit" className="rounded-xl bg-emerald-500 px-3 text-sm font-black text-white cursor-pointer">Send</button>
            </form>
          </div>
        )}

        {/* INITIAL IDENTITY DISCOVERY PROMPT */}
        {isNamePromptOpen && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-fade-in pointer-events-auto">
            <div className="bg-slate-900 border-2 border-slate-800 rounded-3xl p-6 sm:p-8 w-full max-w-sm shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-sky-500 via-purple-500 to-sky-500" />
              
              <div className="text-center space-y-2 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center mx-auto mb-3">
                  <Network className="w-6 h-6 text-sky-400 animate-pulse" />
                </div>
                <h3 className="text-sm font-sans font-black text-slate-100 uppercase tracking-wider">
                  Who is playing?
                </h3>
                <p className="text-[10px] font-sans text-slate-400">
                  Pick a name and an avatar.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const formData = new FormData(e.currentTarget);
                  const nameVal = (formData.get('operatorCodeName') as string || '').trim();
                  if (!nameVal) return;
                  handleNamePromptSubmit(nameVal, tempAvatar);
                }}
                className="space-y-5"
              >
                <div className="space-y-1.5">
                  <label className="text-[9.5px] font-sans font-bold text-slate-400 block uppercase tracking-wider">
                    Your name
                  </label>
                  <input
                    name="operatorCodeName"
                    type="text"
                    required
                    placeholder="e.g. Vaibhav"
                    maxLength={15}
                    autoFocus
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 text-slate-200 rounded-xl text-xs font-sans focus:outline-none focus:border-sky-500/80 focus:ring-1 focus:ring-sky-500/30 transition-all placeholder:text-slate-600 font-bold"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[9.5px] font-sans font-bold text-slate-400 block uppercase tracking-wider">
                    Avatar
                  </label>
                  <div className="grid grid-cols-5 gap-2 bg-slate-950/50 p-2 rounded-xl border border-slate-905">
                    {['💻', '🛡️', '⚙️', '🚀', '📡', '🌐', '🛸', '👾', '🕵️', '🔒'].map((avatar) => (
                      <button
                        key={avatar}
                        type="button"
                        onClick={() => setTempAvatar(avatar)}
                        className={`w-8 h-8 flex items-center justify-center rounded-lg text-lg transition-all cursor-pointer ${
                          tempAvatar === avatar
                            ? 'bg-sky-500/20 border border-sky-500/50 text-white scale-105'
                            : 'bg-slate-950 border border-slate-850 text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                        }`}
                      >
                        {avatar}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 bg-sky-600 hover:bg-sky-500 active:scale-[0.98] text-white font-sans font-bold text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-lg hover:shadow-sky-500/20 cursor-pointer"
                >
                  Let's play
                </button>
              </form>
            </div>
          </div>
        )}

        {/* 5. POPUP PROTOCOL COLOR CHOICE DIALOG */}
        <ColorChooserDialog isOpen={isColorChooserOpen} onSelect={resolveWildSelection} />

        {/* 5.5 PRIVATE MULTIPLAYER ROOM DIALOG */}
        <PrivateRoomDialog
          isOpen={isRoomDialogOpen}
          onClose={() => setIsRoomDialogOpen(false)}
          myPlayerId={myPlayerId}
          roomId={roomId}
          isMultiplayer={isMultiplayer}
          players={players}
          onJoinRoom={handleJoinRoom}
          onCreateRoom={handleCreateRoom}
          onLaunchGame={handleLaunchRoomGame}
          onLeaveRoom={handleLeaveRoom}
          userName={userName}
          onChangeUserName={handleSetUserName}
          userAvatar={userAvatar}
          onChangeUserAvatar={handleSetUserAvatar}
          timeLimitMinutes={timeLimitMinutes}
        />

        {/* 6. GAME OVER POPUP PANEL */}
        {gameStatus === 'game-over' && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur z-50 flex items-center justify-center p-3 animate-fade-in pointer-events-auto">
            <div className="bg-slate-900 border-4 border-sky-500/50 rounded-2xl p-6 text-center max-w-sm shadow-2xl relative overflow-hidden">
              <div className="absolute -top-12 left-12 w-28 h-28 bg-sky-500/10 rounded-full blur-2xl" />
              
              <div className="w-12 h-12 rounded-full bg-sky-500/20 border border-sky-500/40 flex items-center justify-center mx-auto mb-3 animate-bounce">
                <Award className="w-6 h-6 text-sky-400" />
              </div>

              <h2 className="text-base font-black font-sans tracking-tight text-white mb-1">
                {winner === players[localPlayerIdx]?.id ? 'You win' : `${players.find(p => p.id === winner)?.name} wins`} {matchOver(scores) ? 'the game!' : 'the round!'}
              </h2>
              
              <p className="text-xs text-slate-300 font-sans mb-3">
                +{handPoints(players.filter(p => p.id !== winner).flatMap(p => p.cards))} points · first to {WIN_SCORE} wins
              </p>

              <ul className="bg-slate-950 p-3 border border-slate-800 rounded-xl mb-4 font-sans text-xs text-left space-y-1 min-w-56 max-h-40 overflow-y-auto">
                {[...players].sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0)).map((p) => (
                  <li key={p.id} className={`flex justify-between gap-6 ${p.id === winner ? 'text-amber-300 font-bold' : 'text-slate-300'}`}>
                    <span>{p.name}</span>
                    <span>{scores[p.id] ?? 0}</span>
                  </li>
                ))}
              </ul>

              {isMultiplayer && hostIdOf(players) !== myPlayerId ? (
                <p className="text-xs text-slate-300 mb-2">Waiting for the host to start the next round...</p>
              ) : (
                <button
                  onClick={() => (isMultiplayer ? handleLaunchRoomGame() : startNewGame(botCount, botSpeedMs, !matchOver(scores)))}
                  className="py-2 px-5 bg-gradient-to-r from-sky-600 to-sky-500 text-white font-sans font-bold text-xs rounded-xl cursor-pointer shadow-lg hover:shadow-sky-500/20"
                >
                  {matchOver(scores) ? 'New game' : 'Next round'}
                </button>
              )}
              <button
                onClick={() => (isMultiplayer ? handleLeaveRoom() : resetLocalGame([]))}
                className="block mx-auto mt-2 text-xs text-slate-300 underline cursor-pointer"
              >
                Main menu
              </button>
            </div>
          </div>
        )}

      </div>
      
    </div>
  );
}

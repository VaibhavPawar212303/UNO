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

import { Player, UnoCard, Protocol, GameLog } from './types';
import { generateDefaultDeck, shuffleDeck, canPlayCard, parseUserUrls } from './deckGenerator';
import { UnoCardComponent } from './components/UnoCardComponent';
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
  const protocolOrder: Record<Protocol, number> = { https: 0, http: 1, ftp: 2, ws: 3, wild: 4 };
  const typeOrder: Record<string, number> = { number: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 };
  
  return [...cards].sort((a, b) => {
    const protoA = protocolOrder[a.protocol] ?? 99;
    const protoB = protocolOrder[b.protocol] ?? 99;
    if (protoA !== protoB) {
      return protoA - protoB;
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
  { name: 'Rushikesh', avatar: '👦', description: 'Left server gateway - high-speed routing node.' },
  { name: 'jaydeep joshi', avatar: '🟢', description: 'Top packet proxy - stable protocol responder.' },
  { name: 'guest055985', avatar: '🖥️', description: 'Right socket server - secure transaction pool.' },
  { name: 'LoadBalancer', avatar: '🎛️', description: 'Traffic orchestrator - load distributing node.' },
  { name: 'NginxEdge', avatar: '⚙️', description: 'Edge proxy - raw static throughput.' },
  { name: 'RedisNode', avatar: '🟥', description: 'In-memory socket state - rapid key value.' },
  { name: 'CloudRun', avatar: '☁️', description: 'Serverless container - ephemeral compute.' },
  { name: 'SpannerDB', avatar: '🧱', description: 'Spanning database - horizontal shard leader.' },
  { name: 'WebRTCPeer', avatar: '📡', description: 'Real-time media tunnel - P2P stream.' },
];

// The first human still in the room hosts it: runs the bots, the timer and relaunches
const hostIdOf = (list: Player[]) => list.find((p) => !p.isBot)?.id;

export default function App() {
  const [deck, setDeck] = useState<UnoCard[]>([]);
  const [discardPile, setDiscardPile] = useState<UnoCard[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentPlayerIndex, setCurrentPlayerIndex] = useState<number>(0);
  const [turnCounter, setTurnCounter] = useState<number>(0);
  const [gameDirection, setGameDirection] = useState<'clockwise' | 'counter-clockwise'>('clockwise');
  const [activeProtocol, setActiveProtocol] = useState<Protocol>('https');
  const [gameStatus, setGameStatus] = useState<'setup' | 'playing' | 'game-over'>('setup');
  const [isDealing, setIsDealing] = useState<boolean>(false);
  const [winner, setWinner] = useState<string | null>(null);
  
  // Custom configurations
  const [botCount, setBotCount] = useState<number>(3);
  const [botSpeedMs, setBotSpeedMs] = useState<number>(1800);
  const [customUrlsInput, setCustomUrlsInput] = useState<string>('');
  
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
            addLog('success', `[SYSTEM] Reconnected to active Room ${pendingRoomId} successfully.`);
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
                message: `[JOIN] Player ${enteredName} auto-reconnected on seat ${assignedIndex}.`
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
            
            addLog('success', `[SYSTEM] Reconnected to active Room ${targetRoomId} successfully.`);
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
                  message: `[JOIN] Player ${name} auto-reconnected on seat ${assignedIndex}.`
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

  const activeProtocolRef = useRef<Protocol>(activeProtocol);
  activeProtocolRef.current = activeProtocol;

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
      if (data.activeProtocol) {
        setActiveProtocol(data.activeProtocol);
        activeProtocolRef.current = data.activeProtocol;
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
      if (data.customUrlsInput !== undefined) {
        setCustomUrlsInput(data.customUrlsInput);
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
      activeProtocol: 'https',
      winnerId: null,
      unoDeclared: {},
      timeLimitMinutes: timeLimitMin,
      gameStartedAt: null,
      logs: [{
        id: `log-${Math.random().toString(36).substring(2, 9)}`,
        timestamp: new Date().toLocaleTimeString(),
        type: 'system',
        message: `[ROOM] Private Room ${generatedRoomId} instantiated by Host: ${userName}. Timeout limit: ${timeLimitMin === 0 ? 'Unlimited' : `${timeLimitMin} min`}.`
      }],
      botSpeedMs: speed,
      botCount: totalPlayersCount,
      fillWithBots: fillWithBots,
      customUrlsInput: customUrlsInput || '',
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
      addLog('success', `[SYSTEM] Private Room ${generatedRoomId} instantiated!`);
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
        alert('Room not found! Verify code exists on centralized Firestore database.');
        return;
      }

      const data = docSnapshot.data();
      if (data.status !== 'setup') {
        alert('Active play-session started! Room can no longer accept socket connection.');
        return;
      }

      const activePlayers = data.players || [];
      if (activePlayers.length >= 10) {
        alert('Target server cluster full! Connection limits capped at 10 users.');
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
          message: `[JOIN] Player ${userName} connected as client socket on seat ${assignedIndex}.`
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
            name: `CPU_${identity.name}`,
            isBot: true,
            cards: [],
            avatar: identity.avatar,
            statusMsg: 'Initializing server protocols...',
            analytics: { cardsPlayed: 0, cardsDrawn: 0, skipsReceived: 0 },
          });
        }
      }

      if (activePlayers.length < 2) {
        alert('At least 2 players are needed. Invite a friend, or create a room with bots.');
        return;
      }

      // Base protocol compilation
      let loadedDeck: UnoCard[] = [];
      const urlsText = data.customUrlsInput;
      if (urlsText && urlsText.trim().length > 0) {
        const parsed = parseUserUrls(urlsText);
        if (parsed.length >= 20) {
          loadedDeck = shuffleDeck(parsed);
          while (loadedDeck.length < 50) {
            const duplicated = shuffleDeck(parsed).map((c) => ({
              ...c,
              id: `card-${Math.random().toString(36).substring(2, 11)}`,
            }));
            loadedDeck = [...loadedDeck, ...duplicated];
          }
        } else {
          const defaults = generateDefaultDeck();
          const customParsed = parseUserUrls(urlsText);
          loadedDeck = shuffleDeck([...customParsed, ...defaults]);
        }
      } else {
        loadedDeck = shuffleDeck(generateDefaultDeck());
      }

      // Deal cards
      const currentDeck = [...loadedDeck];
      activePlayers.forEach((player) => {
        player.cards = currentDeck.splice(0, 7);
      });

      let startCardIndex = 0;
      while (startCardIndex < currentDeck.length && currentDeck[startCardIndex].protocol === 'wild') {
        startCardIndex++;
      }
      if (startCardIndex >= currentDeck.length) startCardIndex = 0;
      const startCard = currentDeck.splice(startCardIndex, 1)[0];

      const initialLogs = data.logs || [];
      const playLogs = [
        ...initialLogs,
        {
          id: `log-${Math.random().toString(36).substring(2, 9)}`,
          timestamp: new Date().toLocaleTimeString(),
          type: 'system',
          message: `[LAUNCH] Host transmitted startup signal. Deployed ${activePlayers.length} connection terminals.`
        },
        {
          id: `log-${Math.random().toString(36).substring(2, 9)}`,
          timestamp: new Date().toLocaleTimeString(),
          type: 'info',
          message: `[PORT 8080] First starting packet: ${startCard.url}. Active suit: ${startCard.protocol.toUpperCase()}`
        }
      ];

      await updateDoc(roomRef, {
        status: 'playing',
        players: activePlayers,
        deck: currentDeck,
        discardPile: [startCard],
        currentPlayerIndex: 0,
        gameDirection: 'clockwise',
        activeProtocol: startCard.protocol,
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
    addLog('warn', `[SYSTEM] Disconnected raw socket links. Resumed sandboxed offline CPU terminal.`);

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

  const updateActiveProtocol = (newProto: Protocol) => {
    activeProtocolRef.current = newProto;
    setActiveProtocol(newProto);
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
  const startNewGame = (botsToLoad: number, speed: number, urlsText?: string) => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
    }

    if (dealTimerRef.current) clearInterval(dealTimerRef.current);

    let loadedDeck: UnoCard[] = [];
    let logsStarted: string[] = [];

    // Protocol builder selection
    if (urlsText && urlsText.trim().length > 0) {
      const parsed = parseUserUrls(urlsText);
      if (parsed.length >= 20) {
        // Shuffle and inflate deck if user didn't enter too many, to have enough cards
        loadedDeck = shuffleDeck(parsed);
        // If deck is still too small, duplicate to make playable
        while (loadedDeck.length < 50) {
          const duplicated = shuffleDeck(parsed).map((c) => ({
            ...c,
            id: `card-${Math.random().toString(36).substring(2, 11)}`,
          }));
          loadedDeck = [...loadedDeck, ...duplicated];
        }
        logsStarted.push(`[INFO] Custom URL Sandbox deployed. Compiled ${parsed.length} base endpoints into ${loadedDeck.length} packets.`);
      } else {
        // Fallback or mix if custom URLs are too sparse
        const defaults = generateDefaultDeck();
        const customParsed = parseUserUrls(urlsText);
        loadedDeck = shuffleDeck([...customParsed, ...defaults]);
        logsStarted.push(`[WARN] Custom URLs count (${customParsed.length}) below margin threshold (20). Injected legacy protocol modules to fill deck.`);
      }
    } else {
      loadedDeck = shuffleDeck(generateDefaultDeck());
      logsStarted.push(`[INFO] Server cluster configured. Deployed default 108 URL packets spanning HTTPS, HTTP, FTP, and WS protocols.`);
    }

    // Initialize players
    const humanPlayer: Player = {
      id: 'human',
      name: localStorage.getItem('url_uno_player_name') || userName || 'Guest Client',
      isBot: false,
      cards: [],
      avatar: localStorage.getItem('url_uno_player_avatar') || userAvatar || '💻',
      statusMsg: 'Awaiting connection...',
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
        statusMsg: 'Syncing server protocols...',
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

    // Pick first starting card that is not a wild card
    let startCardIndex = 0;
    while (startCardIndex < currentDeck.length && currentDeck[startCardIndex].protocol === 'wild') {
      startCardIndex++;
    }

    // In case drawing fails
    if (startCardIndex >= currentDeck.length) {
      startCardIndex = 0;
    }

    const startCard = currentDeck.splice(startCardIndex, 1)[0];
    
    updateDeck(currentDeck);
    updateDiscardPile([startCard]);
    updatePlayers(initialPlayers);
    updateCurrentPlayerIndex(0);
    updateGameDirection('clockwise');
    updateActiveProtocol(startCard.protocol);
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
    logsStarted.forEach((msg) => addLog('system', msg));
    addLog('info', `[PORT 8080] First starting packet: ${startCard.url}. Active routing suit: ${startCard.protocol.toUpperCase()}`);
    playSound('success');

    // EXQUISITE CARD SHUFFLING & ROUND-ROBIN DISTRIBUTION PIPELINE
    setIsDealing(true);
    addLog('system', `[SHUFFLER] Mixing security matrices... Starting staggered protocol packet deal.`);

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
        addLog('success', `[SYSTEM] Port connection established! All hand matrices fully distributed. Ready for operations.`);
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
              statusMsg: `Buffered packet ${card.protocol.toUpperCase()} • ${card.value}`,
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

    const msg = `[DEPLOYED] 🏆 Time Limit Exceeded! ${bestPlayer.name} has been declared winner with fewest remaining packets (${minCards} PKTS)!`;
    addLog('success', msg);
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
        addLog('warn', `[SYSTEM] Deck buffer empty! Recycled ${recycledCards.length} played packets from gateway cache.`);
      }
      if (currentDeck.length < count) {
        currentDeck = [...currentDeck, ...shuffleDeck(generateDefaultDeck())];
        addLog('warn', `[SYSTEM] Deck buffer low! Provisioned fallback routing packets.`);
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
      const detailMsg = `[INFO] ${activeUser.name} declared UNO! Host socket ping verified.`;
      addLog('success', detailMsg);
      playSound('uno');

      if (isMultiplayerRef.current) {
        writeRoomSync({
          unoDeclared: updatedUno,
          logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'success', message: detailMsg }]
        });
      }
    } else {
      addLog('danger', `[FAIL] Penalty! Triggering mock headers too early. Hand still hosts ${userCards.length} packets.`);
      playSound('warn');
    }
  };

  // Interactive firewall audit to catch lies (CATCH!)
  const handleCatchUnoLiar = () => {
    let caughtLiar = false;
    let nextUnoDeclared = { ...unoDeclared };
    const me = isMultiplayerRef.current ? myIndexRef.current : 0;

    players.forEach((player, idx) => {
      // Human/User caught an opponent/bot with 1 card who neglected to declare UNO
      if (idx !== me && player.cards.length === 1 && !unoDeclared[player.id]) {
        caughtLiar = true;
        const alertMsg = `[FIREWALL ALERT] Player caught Server ${player.name} leaking open sockets! Injecting 2 packet drops.`;
        addLog('danger', alertMsg);
        
        // Penalize the liar
        drawCardForPlayer(idx, 2, true);
        
        // Reset declaration status
        nextUnoDeclared[player.id] = true;
        setUnoDeclared(nextUnoDeclared);
        playSound('alert');

        if (isMultiplayerRef.current) {
          writeRoomSync({
            deck: deckRef.current,
            discardPile: discardPileRef.current,
            players: playersRef.current,
            unoDeclared: nextUnoDeclared,
            logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'danger', message: alertMsg }]
          });
        }
      }
    });

    if (!caughtLiar) {
      addLog('warn', `[SYSTEM REPORT] Firewall scan successful: All servers authenticated. No missing packets located.`);
      playSound('warn');
    }
  };

  // Execution card playing trigger
  const playCardFromHand = (playerIndex: number, cardId: string, chosenProtocol?: Exclude<Protocol, 'wild'>) => {
    const localPlayerIdx = isMultiplayerRef.current ? myIndexRef.current : 0;
    const activePlayer = playersRef.current[playerIndex];
    if (!activePlayer || currentPlayerIndexRef.current !== playerIndex) return;

    const cardIndex = activePlayer.cards.findIndex((c) => c.id === cardId);
    if (cardIndex === -1) {
      if (activePlayer.isBot) {
        addLog('warn', `[RECOVERY] Server ${activePlayer.name} packet not found in hand buffers. Recovering routing queue.`);
        const nextIndex = getNextTurnIndex(gameDirectionRef.current, playerIndex, playersRef.current.length);
        updateCurrentPlayerIndex(nextIndex);
      }
      return;
    }

    const cardToPlay = activePlayer.cards[cardIndex];
    const topCard = discardPileRef.current[discardPileRef.current.length - 1];

    // Card matching guard (just safety, human is visually guarded)
    if (playerIndex === localPlayerIdx && !canPlayCard(cardToPlay, topCard, activeProtocolRef.current) && !drawnPlayableCard) {
      addLog('danger', `[BLOCKED] Cannot route packet ${cardToPlay.url}. Conflicts with active protocol ${activeProtocolRef.current.toUpperCase()}`);
      playSound('warn');
      return;
    }

    // If wild, +2, or +4 needs protocol choosing (and we haven't selected yet)
    const deservesChooser = cardToPlay.protocol === 'wild' || cardToPlay.type === 'draw2' || cardToPlay.type === 'wild4';
    if (deservesChooser && !chosenProtocol) {
      if (playerIndex === localPlayerIdx) {
        // Human played a wild, +2, or +4 - open color selector dialog
        setPendingWildCard({ card: cardToPlay, index: playerIndex });
        setIsColorChooserOpen(true);
        return;
      } else {
        // Bot played a wild, +2, or +4 - choose protocol bot has the most of
        chosenProtocol = selectBotProtocol(activePlayer);
      }
    }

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
          statusMsg: `Routed ${cardToPlay.type === 'number' ? 'value ' + cardToPlay.value : cardToPlay.type.toUpperCase()}`,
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

    // Reset target UNO warning state if card count remains larger than 1
    const nextUnoDeclared = { ...unoDeclaredRef.current };
    delete nextUnoDeclared[activePlayer.id];
    setUnoDeclared(nextUnoDeclared);

    // Check Win condition instantly
    if (nextHand.length === 0) {
      addLog('success', `[DEPLOYED] 🏆 ${activePlayer.name} has transmitted all packets and closed socket connection! Status: WINNER`);
      setWinner(activePlayer.id);
      setGameStatus('game-over');
      playSound('success');
      writeRoomSync({
        deck: deckRef.current,
        discardPile: discardPileRef.current,
        players: playersRef.current,
        winnerId: activePlayer.id,
        status: 'game-over',
      });
      return;
    }

    // Print logs of plays
    let labelInfo = `${activePlayer.name} requested POST against ${cardToPlay.url}`;
    if (cardToPlay.type === 'skip') {
      labelInfo = `🚫 ${activePlayer.name} deployed 404 Skip on top of ${cardToPlay.domain}. Next gateway cluster skipped!`;
    } else if (cardToPlay.type === 'reverse') {
      labelInfo = `♻️ ${activePlayer.name} loaded 302 Redirect. Server routing queues have reversed course!`;
    } else if (cardToPlay.type === 'draw2') {
      labelInfo = `⚠️ ${activePlayer.name} injected 502 Bad Gateway! Overloading next receiver node with +2 payload. Target routing changed to ${chosenProtocol?.toUpperCase() || cardToPlay.protocol.toUpperCase()}.`;
    } else if (cardToPlay.type === 'wild') {
      labelInfo = `🌐 ${activePlayer.name} triggered DNS REWRITE card to point at ${chosenProtocol?.toUpperCase()}: ${cardToPlay.url}`;
    } else if (cardToPlay.type === 'wild4') {
      labelInfo = `🔥 DDoS ATTACK! ${activePlayer.name} activated ping-flood! Changes route to ${chosenProtocol?.toUpperCase()} and loads +4 payloads.`;
    }
    
    // Log play
    addLog('info', labelInfo);

    // Apply special actions and compute who plays next
    let nextIndex = getNextTurnIndex(gameDirectionRef.current, playerIndex, playersRef.current.length);
    let nextDirection = gameDirectionRef.current;
    let nextProtocol = (cardToPlay.protocol === 'wild' || cardToPlay.type === 'draw2' || cardToPlay.type === 'wild4') ? (chosenProtocol || cardToPlay.protocol) : cardToPlay.protocol;

    if (cardToPlay.type === 'reverse') {
      if (playersRef.current.length === 2) {
        // In 2 players, reverse is Skip
        nextIndex = playerIndex;
        addLog('warn', `[SYSTEM] Only 2 players online. 302 Redirect acts as standard loop skip.`);
      } else {
        nextDirection = gameDirectionRef.current === 'clockwise' ? 'counter-clockwise' : 'clockwise';
        // Recalculate nextIndex based on the reversed direction
        nextIndex = getNextTurnIndex(nextDirection, playerIndex, playersRef.current.length);
      }
    } else if (cardToPlay.type === 'skip') {
      // Advancing again skips the next player
      nextIndex = getNextTurnIndex(nextDirection, nextIndex, playersRef.current.length);
      addLog('warn', `[SYSTEM] Bypassing receiver node index queue.`);
    } else if (cardToPlay.type === 'draw2') {
      // Overload player with 2 cards and skip their turn
      drawCardForPlayer(nextIndex, 2, true);
      nextIndex = getNextTurnIndex(nextDirection, nextIndex, playersRef.current.length);
    } else if (cardToPlay.type === 'wild4') {
      // Overload player with 4 cards and skip their turn
      drawCardForPlayer(nextIndex, 4, true);
      nextIndex = getNextTurnIndex(nextDirection, nextIndex, playersRef.current.length);
    }

    // Set updated operational states
    updateGameDirection(nextDirection);
    updateActiveProtocol(nextProtocol);
    updateCurrentPlayerIndex(nextIndex);

    if (nextHand.length === 1) {
       if (activePlayer.isBot) {
        // 85% chance bot declares UNO instantly
        const success = Math.random() < 0.85;
        if (success) {
          nextUnoDeclared[activePlayer.id] = true;
          setUnoDeclared(nextUnoDeclared);
          addLog('warn', `[ALERT] ${activePlayer.name} yelling: 'UNO!' over websockets.`);
          playSound('uno');
        } else {
          addLog('warn', `[WARNING] ${activePlayer.name} forgot to establish keep-alive declarations. High vulnerability!`);
        }
      } else {
        // Warn human to click the button
        addLog('warn', `[SECURITY CHECK] Local client hand holds 1 card! Quick, declare UNO to bypass server penalties.`);
      }
    }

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
        gameDirection: nextDirection,
        activeProtocol: nextProtocol,
        unoDeclared: nextUnoDeclared,
        logs: [...logsRef.current, nextLogItem]
      });
    }
  };

  // Human draws card
  const handleHumanDraw = () => {
    const localPlayerIdx = isMultiplayerRef.current ? myIndexRef.current : 0;
    if (currentPlayerIndexRef.current !== localPlayerIdx || gameStatus !== 'playing' || drawnPlayableCard) return;

    const topCard = discardPileRef.current[discardPileRef.current.length - 1];
    const drawn = drawCardForPlayer(localPlayerIdx, 1, true)[0];
    playSound('draw');

    if (drawn) {
      const activeUser = playersRef.current[localPlayerIdx];
      const detailLog = `${activeUser?.name || 'Local Client'} GET request: Drew card ${drawn.url}`;
      addLog('info', detailLog);
      
      // Standard UNO: If drawn card matches, player can play it immediately!
      if (canPlayCard(drawn, topCard, activeProtocolRef.current)) {
        setDrawnPlayableCard(drawn);
        addLog('success', `[HOT_MODULE] Drawn card is playable! Decide whether to POST or KEEP.`);
        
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
    const detailLog = `${activeUser?.name || 'Local Client'} decided to cache drawn card hand-buffer.`;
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
  const resolveWildSelection = (chosen: Exclude<Protocol, 'wild'>) => {
    if (!pendingWildCard) return;

    setIsColorChooserOpen(false);
    playCardFromHand(pendingWildCard.index, pendingWildCard.card.id, chosen);
    setPendingWildCard(null);
  };

  // Bot Smart Decision: select color suited for hand
  const selectBotProtocol = (botPlayer: Player): Exclude<Protocol, 'wild'> => {
    const counts: Record<Exclude<Protocol, 'wild'>, number> = {
      https: 0,
      http: 0,
      ftp: 0,
      ws: 0,
    };

    botPlayer.cards.forEach((c) => {
      if (c.protocol !== 'wild') {
        counts[c.protocol]++;
      }
    });

    const entries = Object.entries(counts) as [Exclude<Protocol, 'wild'>, number][];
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
        return { ...p, statusMsg: 'Compiling target headers...' };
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
    const botPlayer = playersRef.current[botIndex];
    const topCard = discardPileRef.current[discardPileRef.current.length - 1];

    if (!botPlayer) return;

    // Find playable cards
    const playable = botPlayer.cards.filter((c) => canPlayCard(c, topCard, activeProtocolRef.current));

    if (playable.length > 0) {
      // Bot strategic selection: prioritize action cards to trip others!
      const actionCards = playable.filter((c) => c.type !== 'number');
      const chosenCard = actionCards.length > 0 
        ? actionCards[Math.floor(Math.random() * actionCards.length)] 
        : playable[Math.floor(Math.random() * playable.length)];

      playCardFromHand(botIndex, chosenCard.id);
    } else {
      // Draw standard card from pile
      addLog('info', `[PENDING] Server ${botPlayer.name} cache miss! Pulling packet from draw buffer.`);
      const drawn = drawCardForPlayer(botIndex, 1, true)[0];
      playSound('draw');

      if (drawn && canPlayCard(drawn, topCard, activeProtocolRef.current)) {
        // Played immediately!
        addLog('success', `[INFO] Server ${botPlayer.name} hot-pushed freshly compiled drawn packet: ${drawn.url}`);
        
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
        addLog('info', `[PASS] Server ${botPlayer.name} passed loop turn.`);
        const updatedPlayersPass = playersRef.current.map((p, idx) => {
          if (idx === botIndex) {
            return { ...p, statusMsg: 'Awaiting port signal...' };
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
            logs: [...logsRef.current, { id: `log-${Math.random().toString(36).substring(2, 9)}`, timestamp: new Date().toLocaleTimeString(), type: 'info', message: `Server ${botPlayer.name} passed loop turn.` }]
          });
        }
      }
    }
    
    setIsBotThinking(false);
  };

  // Determine standard style per protocol
  const getProtocolVisualDetails = (proto: Protocol) => {
    switch (proto) {
      case 'https':
        return {
          textColor: 'text-rose-400',
          borderColor: 'border-rose-500/80',
          bgColor: 'bg-rose-500/10',
          glowText: 'shadow-[0_0_15px_rgba(244,63,94,0.3)]',
          label: 'HTTPS (Red)',
          icon: <Lock className="w-4 h-4 text-rose-400" />
        };
      case 'http':
        return {
          textColor: 'text-sky-400',
          borderColor: 'border-sky-500/80',
          bgColor: 'bg-sky-500/10',
          glowText: 'shadow-[0_0_15px_rgba(14,165,233,0.3)]',
          label: 'HTTP (Blue)',
          icon: <Unlock className="w-4 h-4 text-sky-400" />
        };
      case 'ftp':
        return {
          textColor: 'text-emerald-400',
          borderColor: 'border-emerald-500/80',
          bgColor: 'bg-emerald-500/10',
          glowText: 'shadow-[0_0_15px_rgba(16,185,129,0.3)]',
          label: 'FTP (Green)',
          icon: <FolderSync className="w-4 h-4 text-emerald-400" />
        };
      case 'ws':
        return {
          textColor: 'text-amber-400',
          borderColor: 'border-amber-500/80',
          bgColor: 'bg-amber-500/10',
          glowText: 'shadow-[0_0_15px_rgba(245,158,11,0.3)]',
          label: 'WebSocket (Yellow)',
          icon: <Zap className="w-4 h-4 text-amber-400" />
        };
      default:
        return {
          textColor: 'text-purple-400',
          borderColor: 'border-purple-500/80',
          bgColor: 'bg-purple-500/10',
          glowText: 'shadow-[0_0_15px_rgba(168,85,247,0.3)]',
          label: 'Wild Host',
          icon: <Globe className="w-4 h-4 text-purple-400" />
        };
    }
  };

  const activeProtoDetails = getProtocolVisualDetails(activeProtocol);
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

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-2 sm:p-4 font-sans text-slate-100 select-none overflow-x-hidden relative">
      <h1 className="sr-only">URL UNO - Web Protocol Card Game Console</h1>

      {/* Decorative Widescreen Gaming Console Box Container */}
      <div className="w-full max-w-5xl h-[78vh] sm:h-[82vh] min-h-[640px] sm:min-h-[700px] md:min-h-[770px] max-h-[840px] rounded-3xl relative border-8 border-slate-900 bg-[radial-gradient(ellipse_at_center,#1179c9_0%,#0a4f94_55%,#062a5c_100%)] shadow-[0_25px_50px_-12px_rgba(0,0,0,0.55)] overflow-hidden flex flex-col justify-between">

        {/* Start menu */}
        {gameStatus === 'setup' && !isMultiplayer && (
          <div className="absolute inset-x-0 bottom-0 top-16 z-[38] flex flex-col items-center justify-center gap-4 p-6 bg-[radial-gradient(ellipse_at_center,#1179c9_0%,#0a4f94_55%,transparent_100%)]">
            <p aria-hidden="true" className="text-6xl sm:text-8xl font-black italic text-white -rotate-6 drop-shadow-[4px_6px_0_rgba(0,0,0,0.6)] text-center">
              URL <span className="text-amber-300">UNO</span>
            </p>
            <div className="flex gap-2 mb-4" aria-hidden="true">
              {['bg-red-600', 'bg-blue-600', 'bg-emerald-600', 'bg-amber-400'].map((c, i) => (
                <span key={c} className={`w-10 h-14 rounded-lg border-2 border-white shadow-lg ${c}`} style={{ transform: `rotate(${(i - 1.5) * 10}deg)` }} />
              ))}
            </div>
            <button
              onClick={() => startNewGame(botCount, botSpeedMs, customUrlsInput)}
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
              <span className="text-[10px] sm:text-xs font-black tracking-wider font-mono leading-none">
                {formatTimerResult(secondsElapsed)}
              </span>
            </div>

            {/* Private Room / Multiplayer Trigger Button */}
            <button
              onClick={() => setIsRoomDialogOpen(true)}
              title="Open Private Rooms & Joins Console"
              className={`border-2 border-slate-900 border-b-4 border-b-slate-900 hover:brightness-105 active:border-b-2 active:translate-y-[2px] rounded-full flex items-center gap-1 px-3 py-1 text-[10px] sm:text-xs font-black uppercase tracking-wider shadow-md cursor-pointer transition-all ${
                isMultiplayer 
                  ? 'bg-emerald-500 hover:bg-emerald-600 text-slate-950 animate-pulse' 
                  : 'bg-rose-500 hover:bg-rose-600 text-slate-100'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              <span>{isMultiplayer ? `ROOM: ${roomId}` : 'MULTIPLAYER (10p)'}</span>
            </button>
          </div>

          {/* Top Right Utilities buttons */}
          <div className="pointer-events-auto flex items-center gap-2">
            {/* Logs button */}
            <button
              onClick={() => setIsLogsOpen(true)}
              title="Show Stream Logs"
              className="bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-slate-900 border-b-4 border-b-slate-900 hover:brightness-105 active:border-b-2 active:translate-y-[2px] rounded-xl w-10 h-10 flex items-center justify-center shadow-md cursor-pointer text-slate-900 font-extrabold transition-all"
            >
              <History className="w-5 h-5 text-slate-900" style={{ strokeWidth: 2.5 }} />
            </button>

            {/* Gear config button */}
            <button
              onClick={() => setIsSettingsOpen(true)}
              title="Game Sandbox Configuration"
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
                  <span className="text-[10px] sm:text-[11px] font-mono text-amber-400 font-extrabold uppercase tracking-widest animate-pulse leading-none">
                    SOCKET_CONN_BUILDING
                  </span>
                  <span className="text-[7.5px] sm:text-[8px] font-mono text-slate-400 mt-2 uppercase max-w-[150px] sm:max-w-[200px] leading-relaxed">
                    Syncing 108 protocol packet headers to player hand buffers...
                  </span>
                </div>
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
                      <div className="absolute inset-0 bg-indigo-500/10 hover:bg-transparent rounded-lg flex items-center justify-center transition-colors pointer-events-none">
                        <span className="bg-slate-950/95 border border-amber-400 text-amber-400 text-[8px] font-mono px-1.5 py-0.5 rounded font-black uppercase tracking-wider shadow animate-bounce">
                          DRAW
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
                        activeProtocol === 'https' ? 'bg-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.6)]' :
                        activeProtocol === 'http' ? 'bg-sky-500 shadow-[0_0_20px_rgba(14,165,233,0.6)]' :
                        activeProtocol === 'ftp' ? 'bg-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.6)]' :
                        'bg-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.6)]'
                      }`} />
                      {/* Overlap background layers simulating piles */}
                      <div className="absolute top-1 left-1 w-16 sm:w-24 h-24 sm:h-36 bg-[#090d16]/30 border border-slate-800 rounded-lg -z-10 rotate-3" />
                      <UnoCardComponent card={topDiscardCard} size="sm" disabled={true} />
                    </div>
                  ) : (
                    <div className="w-16 sm:w-24 h-24 sm:h-36 rounded-xl border-2 border-dashed border-slate-400/50 flex items-center justify-center text-slate-850 font-mono text-xs select-none">
                      Empty
                    </div>
                  )}
                </div>

              </div>

              {/* Turn, colour and direction in one place */}
              {gameStatus === 'playing' && players[currentPlayerIndex] && (
                <div role="status" className="absolute -bottom-9 flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/50 border border-white/20 text-xs font-bold text-white whitespace-nowrap">
                  <span className={isYourTurn ? 'text-amber-300' : ''}>
                    {isYourTurn ? 'Your turn' : `${players[currentPlayerIndex].name}'s turn`}
                  </span>
                  <span aria-label={gameDirection}>{gameDirection === 'clockwise' ? '↻' : '↺'}</span>
                  {activeProtoDetails.icon}
                  <span className={activeProtoDetails.textColor}>{activeProtocol.toUpperCase()}</span>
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
                  <div className="absolute top-full mt-1 left-1/2 -translate-x-1/2 bg-black text-white font-sans font-black text-[10px] px-2.5 py-1.5 rounded-xl shadow-xl border-2 border-slate-900 animate-bounce whitespace-nowrap z-50">
                    {activeSpeech[oppPlayer.id]}
                  </div>
                )}
                
                {/* Speech status description */}
                {!activeSpeech[oppPlayer.id] && oppPlayer.statusMsg && isActiveTurn && (
                  <div className="absolute top-full mt-1 left-1/2 z-30 -translate-x-1/2 bg-slate-950/85 border border-slate-700 text-[10px] sm:text-xs px-2 py-0.5 rounded shadow text-slate-300 font-mono whitespace-nowrap max-w-[130px] truncate">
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
                    <span className="bg-rose-600 text-white text-[9px] px-1 rounded">PING!</span>
                  )}
                </div>
              </div>
            );
          });
        })()}


        {gameStatus === 'playing' && !isDealing && players.some((p, i) => i !== localPlayerIdx && p.cards.length === 1 && !unoDeclared[p.id]) && (
          <button
            onClick={handleCatchUnoLiar}
            className="absolute right-3 bottom-24 z-40 px-4 py-2 rounded-full bg-rose-600 border-2 border-white text-white text-xs font-black uppercase shadow-lg animate-pulse cursor-pointer"
          >
            Catch!
          </button>
        )}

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
          
          {/* ----- BOTTOM LEFT: QUICK CHAT smiley FACE BUTTON ----- */}
          <div className="pointer-events-auto flex flex-col items-center">
            <button
              onClick={() => setIsChatOpen(!isChatOpen)}
              title="Quick Network Messages"
              className="bg-gradient-to-b from-slate-900 to-black border-2 border-slate-950 border-b-4 border-b-black hover:brightness-110 active:border-[1.5px] active:translate-y-[2px] text-white rounded-full w-12 h-12 flex items-center justify-center shadow-md cursor-pointer transition-all shrink-0"
            >
              <MessageSquare className="w-5 h-5 text-white animate-pulse" style={{ strokeWidth: 2.5 }} />
            </button>
            <span className="text-[9px] font-mono font-extrabold tracking-wider uppercase text-white mt-1 select-none">
              Chat
            </span>
          </div>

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
                  <div className="absolute bottom-[235px] left-1/2 -translate-x-1/2 bg-black text-white font-sans font-black text-[11px] px-3.5 py-1.5 rounded-xl shadow-xl border-2 border-slate-900 animate-bounce whitespace-nowrap z-50">
                    {activeSpeech[humanPlayerObj.id]}
                    <div className="absolute top-[96%] left-1/2 -translate-x-1/2 w-2.5 h-2.5 bg-black border-r-2 border-b-2 border-slate-900 rotate-45" />
                  </div>
                )}


                {/* Hand: flat row, every card fully visible; scrolls sideways when it gets long */}
                <div className="w-full overflow-x-auto z-10 select-none">
                  <div className="flex w-max mx-auto gap-1.5 px-2 pt-5 pb-3">
                    {sortUserCards(humanPlayerObj.cards || []).map((card) => {
                      const isPlayable = isYourTurn && !drawnPlayableCard && canPlayCard(card, topDiscardCard, activeProtocol) && !isDealing;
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
                    <div className="w-48 h-20 flex items-center justify-center border border-dashed border-slate-700 rounded-xl text-slate-500 font-mono text-xs mb-3">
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
                    {humanPlayerObj.name} · {humanPlayerObj.cards?.length || 0} cards
                  </span>
                </div>
              </div>
            );
          })()}

          {/* ----- BOTTOM RIGHT: THE 3D RED "CALL UNO" PUSH-BUTTON ----- */}
          <div className="pointer-events-auto flex flex-col items-center">
            {(() => {
              const localPlayerIdx = isMultiplayer ? myIndex : 0;
              const humanPlayerObj = players[localPlayerIdx];
              const userCardsCount = humanPlayerObj?.cards?.length || 0;
              
              if (!humanPlayerObj || userCardsCount !== 1) return null;
              
              const hasDeclared = unoDeclared[humanPlayerObj.id];

              return (
                <button
                  onClick={handleDeclareUno}
                  disabled={hasDeclared}
                  title={hasDeclared ? "UNO Declared!" : "Declare UNO - Left with 1 card!"}
                  className={`group flex flex-col items-center justify-center relative select-none cursor-pointer outline-none active:scale-95 transition-all w-22 h-22 shrink-0 rounded-full ${
                    hasDeclared 
                      ? 'shadow-[0_0_15px_rgba(34,197,94,0.6)] cursor-default' 
                      : 'animate-bounce shadow-[0_0_25px_rgba(239,68,68,0.85)]'
                  }`}
                >
                  {/* Bulky Gray Mount Base collar */}
                  <div className={`absolute inset-x-0 inset-y-0 rounded-full border-4 transition-all ${
                    hasDeclared 
                      ? 'bg-emerald-950 border-emerald-900 shadow-[inset_0_4px_3px_rgba(0,0,0,0.5)]' 
                      : 'bg-[#334155] border-slate-800 shadow-[0_6px_0_#1e293b,0_10px_20px_rgba(0,0,0,0.5)]'
                  }`} />
                  
                  {/* Push cherry red/emerald green dome */}
                  <div className={`absolute inset-1 rounded-full flex flex-col items-center justify-center select-none active:translate-y-1.5 active:shadow-inner shadow-[inset_0_4px_3px_rgba(255,255,255,0.4)] border overflow-hidden z-10 transition-all ${
                    hasDeclared
                      ? 'bg-gradient-to-b from-[#10b981] via-[#059669] to-[#047857] border-[#059669]'
                      : 'bg-gradient-to-b from-[#f43f5e] via-[#e11d48] to-[#9f1239] border-[#be123c]'
                  }`}>
                    {/* Visual gloss reflection curve */}
                    <div className="absolute top-1 left-2 w-[70%] h-4 bg-white/20 rounded-[50%] blur-[0.5px]" />
                    <span className="text-[10px] font-sans font-bold text-slate-200 leading-none tracking-tight uppercase">
                      {hasDeclared ? "SAFE" : "CALL"}
                    </span>
                    <span className="text-sm font-sans font-black text-white leading-none uppercase tracking-tighter shadow-sm">
                      UNO
                    </span>
                  </div>
                </button>
              );
            })()}
            <div className="h-4" />
          </div>

        </div>

        {/* --------------------- POPUP MODALS DIRECT PORTAL CONTROLS --------------------- */}

        {/* 1. CONFIG DIALOG COMPONENT OVERLAY */}
        {isSettingsOpen && (
          <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-md z-50 flex items-center justify-center p-3 animate-fade-in pointer-events-auto">
            <div className="w-full max-w-sm rounded-[24px] border-4 border-slate-800 shadow-2xl relative bg-slate-900 border border-slate-800 p-1">
              <button 
                onClick={() => setIsSettingsOpen(false)}
                className="absolute top-4 right-4 text-slate-400 hover:text-white font-mono text-[10px] font-bold cursor-pointer border border-slate-700/80 rounded-lg px-2 py-1 bg-slate-950/60 z-20"
              >
                ✕ CLOSE
              </button>
              <GameSettingsComponent
                onStartGame={(b, s, u) => {
                  if (isMultiplayer) handleLeaveRoom();
                  setBotCount(b);
                  setBotSpeedMs(s);
                  setCustomUrlsInput(u ?? '');
                  startNewGame(b, s, u);
                  setIsSettingsOpen(false);
                }}
                currentBotCount={botCount}
                currentBotSpeed={botSpeedMs}
                currentCustomUrls={customUrlsInput}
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
                className="absolute top-3.5 right-4 text-slate-400 hover:text-white font-mono text-[10px] font-bold cursor-pointer border border-slate-800 hover:border-slate-700 rounded-lg px-2 py-1 bg-slate-900 z-50"
              >
                ✕ CLOSE
              </button>
              <div className="p-2 h-full flex flex-col gap-2">
                <GameLogsComponent logs={logs} onClearLogs={() => setLogs([])} />
              </div>
            </div>
          </div>
        )}

        {/* 3. DRAWN PLAYABLE CARD DRAWER ALERT */}
        {drawnPlayableCard && (
          <div className="absolute top-[62%] left-1/2 -translate-x-1/2 w-[90%] max-w-sm bg-slate-900/95 backdrop-blur border border-indigo-500/50 rounded-2xl p-3 flex flex-col items-center justify-between gap-2.5 z-40 shadow-xl pointer-events-auto">
            <div className="text-center">
              <span className="text-[10px] font-mono text-indigo-300 block mb-0.5">HOT_PACKET COMPILING MATCH</span>
              <span className="text-xs font-sans font-bold text-white truncate max-w-[280px] block leading-snug">{drawnPlayableCard.url}</span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => playCardFromHand(localPlayerIdx, drawnPlayableCard.id)}
                className="px-4 py-1.5 bg-indigo-500 hover:bg-indigo-400 text-white font-mono text-[10px] font-bold rounded-lg cursor-pointer shadow transition-all uppercase"
              >
                Post Card
              </button>
              <button
                onClick={handleKeepDrawnCard}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-[10px] rounded-lg cursor-pointer transition-all uppercase"
              >
                Keep Hand
              </button>
            </div>
          </div>
        )}

        {/* 4. QUICK CHAT POPUP MENU */}
        {isChatOpen && (
          <div className="absolute bottom-[72px] left-3 sm:left-4 bg-black border-2 border-slate-900 p-2 rounded-2xl shadow-2xl z-50 flex flex-col gap-1 w-44 max-h-56 overflow-y-auto pointer-events-auto animate-fade-in">
            <div className="text-[8px] font-mono text-slate-400 uppercase tracking-widest pb-1 border-b border-slate-900 text-center font-bold">Network Ping Commands</div>
            {[
              "ERR_CONNECTION_REFUSED! ❌",
              "302 Temporary Redirect! ♻️",
              "502 Bad Gateway! ⚠️",
              "Incoming DDoS Traffic! 🔥",
              "DNS Wildcard Transfer! 🌐",
              "Access Token Gained! 🔑",
              "Handshake complete! 🤝",
            ].map((txt) => (
              <button
                key={txt}
                onClick={() => {
                  triggerSpeech(players[localPlayerIdx]?.id ?? 'human', txt);
                  setIsChatOpen(false);
                  
                  // Let a random opponent response back over the network handshaking!
                  setTimeout(() => {
                    const bots = players.filter((p) => p.isBot);
                    const randomBot = bots[Math.floor(Math.random() * bots.length)];
                    if (randomBot) {
                      const responses = [
                        "404 Server Not Found! 😂",
                        "Transmission understood! ✅",
                        "Keep-alive socket OK!",
                        "Firewall mitigating attack!",
                        "Buffering overload..."
                      ];
                      triggerSpeech(randomBot.id, responses[Math.floor(Math.random() * responses.length)]);
                    }
                  }, 1200);
                }}
                className="text-[10px] font-sans font-bold text-left py-1 px-1.5 hover:bg-slate-900 rounded text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                {txt}
              </button>
            ))}
          </div>
        )}

        {/* INITIAL IDENTITY DISCOVERY PROMPT */}
        {isNamePromptOpen && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-fade-in pointer-events-auto">
            <div className="bg-slate-900 border-2 border-slate-800 rounded-3xl p-6 sm:p-8 w-full max-w-sm shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-500" />
              
              <div className="text-center space-y-2 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center mx-auto mb-3">
                  <Network className="w-6 h-6 text-indigo-400 animate-pulse" />
                </div>
                <h3 className="text-sm font-sans font-black text-slate-100 uppercase tracking-wider">
                  INITIALIZE OPERATOR IDENTITY
                </h3>
                <p className="text-[10px] font-mono text-slate-400">
                  Authentication is required to route packets and sync dynamic connections.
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
                  <label className="text-[9.5px] font-mono font-bold text-slate-400 block uppercase tracking-wider">
                    Operator Code Name
                  </label>
                  <input
                    name="operatorCodeName"
                    type="text"
                    required
                    placeholder="e.g. Master_Packeteer, Root_Null"
                    maxLength={15}
                    autoFocus
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 text-slate-200 rounded-xl text-xs font-sans focus:outline-none focus:border-indigo-500/80 focus:ring-1 focus:ring-indigo-500/30 transition-all placeholder:text-slate-600 font-bold"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[9.5px] font-mono font-bold text-slate-400 block uppercase tracking-wider">
                    Routing Node Icon (Avatar)
                  </label>
                  <div className="grid grid-cols-5 gap-2 bg-slate-950/50 p-2 rounded-xl border border-slate-905">
                    {['💻', '🛡️', '⚙️', '🚀', '📡', '🌐', '🛸', '👾', '🕵️', '🔒'].map((avatar) => (
                      <button
                        key={avatar}
                        type="button"
                        onClick={() => setTempAvatar(avatar)}
                        className={`w-8 h-8 flex items-center justify-center rounded-lg text-lg transition-all cursor-pointer ${
                          tempAvatar === avatar
                            ? 'bg-indigo-500/20 border border-indigo-500/50 text-white scale-105'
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
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-mono font-bold text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-lg hover:shadow-indigo-500/20 cursor-pointer"
                >
                  ESTABLISH PORT CONNECTION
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
            <div className="bg-slate-900 border-4 border-indigo-500/50 rounded-2xl p-6 text-center max-w-sm shadow-2xl relative overflow-hidden">
              <div className="absolute -top-12 left-12 w-28 h-28 bg-indigo-500/10 rounded-full blur-2xl" />
              
              <div className="w-12 h-12 rounded-full bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center mx-auto mb-3 animate-bounce">
                <Award className="w-6 h-6 text-indigo-400" />
              </div>

              <h2 className="text-base font-black font-mono tracking-tight text-white mb-1">
                GATEWAY_CLOSE_OK ({winner === players[localPlayerIdx]?.id ? 'YOU WON!' : 'SERVER CLUSTER WON!'})
              </h2>
              
              <p className="max-w-md mx-auto text-[10px] text-slate-400 font-mono leading-relaxed mb-4">
                {winner === players[localPlayerIdx]?.id
                  ? 'All local client packets safely routed and resolved through global DNS headers! Excellent deployment!' 
                  : 'A remote server cluster successfully cleared its buffer before local clients could resolve!'}
              </p>

              {/* Stats card */}
              <div className="grid grid-cols-2 gap-2 bg-slate-950 p-3 border border-slate-800 rounded-xl mb-4 font-mono text-[9px] text-slate-400 text-left">
                <div>
                  <span className="text-slate-500">Winner:</span>{' '}
                  <span className="text-indigo-400 font-bold">{players.find(p => p.id === winner)?.name}</span>
                </div>
                <div>
                  <span className="text-slate-500">Your Plays:</span>{' '}
                  <span className="text-slate-200 font-bold">{players[localPlayerIdx]?.analytics?.cardsPlayed || 0} pkts</span>
                </div>
                <div>
                  <span className="text-slate-500">Turn ticks:</span>{' '}
                  <span className="text-slate-200 font-bold">{turnCounter} rounds</span>
                </div>
                <div>
                  <span className="text-slate-500">Remaining Deck:</span>{' '}
                  <span className="text-slate-200 font-bold">{deck.length} pkts</span>
                </div>
              </div>

              {isMultiplayer && hostIdOf(players) !== myPlayerId ? (
                <p className="text-xs text-slate-300 mb-2">Waiting for the host to start the next round...</p>
              ) : (
                <button
                  onClick={() => (isMultiplayer ? handleLaunchRoomGame() : startNewGame(botCount, botSpeedMs, customUrlsInput))}
                  className="py-2 px-5 bg-gradient-to-r from-indigo-600 to-indigo-500 text-white font-mono font-bold text-xs rounded-xl cursor-pointer shadow-lg hover:shadow-indigo-500/20"
                >
                  Play again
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

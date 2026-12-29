export type CardColor = 'red' | 'blue' | 'green' | 'yellow' | 'wild';

export type CardType = 'number' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4';

export interface UnoCard {
  id: string;
  color: CardColor;
  type: CardType;
  value: number | string;
}

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
  cards: UnoCard[];
  avatar: string; // Emoji character/avatar
  statusMsg: string; // Speech bubble or subtext (e.g. "My turn!", "Uno!")
  analytics: {
    cardsPlayed: number;
    cardsDrawn: number;
    skipsReceived: number;
  };
}

export interface GameLog {
  id: string;
  timestamp: string;
  type: 'info' | 'warn' | 'success' | 'danger' | 'system';
  message: string;
}

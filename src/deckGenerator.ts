import { UnoCard, CardType, CardColor } from './types';

export const COLORS = ['red', 'blue', 'green', 'yellow'] as const;

const makeCard = (color: CardColor, type: CardType, value: number | string): UnoCard => ({
  id: `card-${Math.random().toString(36).substring(2, 11)}`,
  color,
  type,
  value,
});

// Official 108-card deck
export function generateDefaultDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  for (const color of COLORS) {
    deck.push(makeCard(color, 'number', 0));
    for (let copy = 0; copy < 2; copy++) {
      for (let n = 1; n <= 9; n++) deck.push(makeCard(color, 'number', n));
      deck.push(makeCard(color, 'skip', 'Skip'), makeCard(color, 'reverse', 'Reverse'), makeCard(color, 'draw2', '+2'));
    }
  }
  for (let i = 0; i < 4; i++) deck.push(makeCard('wild', 'wild', 'Wild'), makeCard('wild', 'wild4', '+4'));
  return deck;
}

// Fisher-Yates shuffle
export function shuffleDeck(deck: UnoCard[]): UnoCard[] {
  const newDeck = [...deck];
  for (let i = newDeck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newDeck[i], newDeck[j]] = [newDeck[j], newDeck[i]];
  }
  return newDeck;
}

// While a penalty is waiting: +2 or +4 can go on a +2, only +4 can go on a +4
export function canPlayCard(card: UnoCard, topCard: UnoCard, activeColor: CardColor, pendingDraw = 0): boolean {
  if (pendingDraw > 0) return card.type === 'wild4' || card.type === topCard.type;
  if (card.color === 'wild' || card.color === activeColor) return true;
  return card.type === topCard.type && card.value === topCard.value;
}

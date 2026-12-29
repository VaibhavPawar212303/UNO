// Rules from Mattel's UNO sheet (service.mattel.com/instruction_sheets/42003.pdf), plus stacking (+2 or +4 on a +2, +4 on a +4) as a house rule
import { UnoCard, CardColor } from './types';
import { canPlayCard } from './deckGenerator';

export const WIN_SCORE = 500;

export const cardPoints = (card: UnoCard) => (card.type === 'number' ? Number(card.value) : card.color === 'wild' ? 50 : 20);
export const handPoints = (hand: UnoCard[]) => hand.reduce((sum, card) => sum + cardPoints(card), 0);
export const matchOver = (scores: Record<string, number>) => Object.values(scores).some((s) => s >= WIN_SCORE);

// Effect of the first face-up card (never a Wild +4). Player 0 sits left of the dealer, who is the last player.
export function openingTurn(card: UnoCard, players: number) {
  return {
    currentPlayerIndex: card.type === 'skip' ? 1 : card.type === 'reverse' ? players - 1 : 0,
    gameDirection: card.type === 'reverse' ? ('counter-clockwise' as const) : ('clockwise' as const),
    pendingDraw: card.type === 'draw2' ? 2 : 0,
    activeColor: card.color, // 'wild' means the first player still has to choose
  };
}

// A Wild +4 is a bluff if a card of the current color could have been played instead
export const isBluff = (rest: UnoCard[], top: UnoCard, color: CardColor, pendingDraw: number) =>
  rest.some((c) => c.color === color && canPlayCard(c, top, color, pendingDraw));

// The best card to play for someone whose clock ran out: keep wilds (the +4 last of all),
// then use action cards, then the color held most, then the most points
export function pickCard(playable: UnoCard[], hand: UnoCard[]): UnoCard | undefined {
  const rank = (c: UnoCard) => [
    c.type === 'wild4' ? 0 : c.color === 'wild' ? 1 : 2,
    c.type === 'number' ? 0 : 1,
    hand.filter((h) => h.color === c.color).length,
    cardPoints(c),
  ];
  return [...playable].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    const i = x.findIndex((v, j) => v !== y[j]);
    return i < 0 ? 0 : y[i] - x[i];
  })[0];
}

// Seats opponents clockwise in turn order: up the left side, across the top, down the right.
// `order` counts from the player after you; `slot` counts from the top (sides) or the left (top row).
export function seatFor(order: number, opponents: number) {
  const perSide = Math.ceil((opponents - 1) / 3);
  const onTop = opponents - 2 * perSide;
  if (order < perSide) return { side: 'left' as const, slot: perSide - 1 - order, of: perSide };
  if (order < perSide + onTop) return { side: 'top' as const, slot: order - perSide, of: onTop };
  return { side: 'right' as const, slot: order - perSide - onTop, of: perSide };
}

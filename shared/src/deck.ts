import type { Card, Rank, Rng, Suit } from './types.js';

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

export const RANKS: readonly Rank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K'
];

/** Creates a standard 52-card deck. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

/** Non-mutating Fisher-Yates shuffle. Index 0 is the top card to be dealt next. */
export function shuffleDeck(deck: readonly Card[], rng: Rng = Math.random): Card[] {
  const result = deck.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const raw = rng();
    const j = Math.floor(raw * (i + 1));
    const clampedJ = Math.max(0, Math.min(i, j));
    const current = result[i]!;
    const target = result[clampedJ]!;
    result[i] = target;
    result[clampedJ] = current;
  }
  return result;
}

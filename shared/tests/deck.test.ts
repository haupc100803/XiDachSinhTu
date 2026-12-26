import { describe, expect, it } from 'vitest';
import { createDeck, RANKS, shuffleDeck, SUITS } from '../src/index.js';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('deck', () => {
  it('creates 52 unique cards covering 4 suits x 13 ranks', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);

    const keys = new Set(deck.map((c) => `${c.rank}-${c.suit}`));
    expect(keys.size).toBe(52);

    for (const suit of SUITS) {
      for (const rank of RANKS) {
        expect(keys.has(`${rank}-${suit}`)).toBe(true);
      }
    }
  });

  it('shuffles without mutating input and preserves all 52 cards', () => {
    const original = createDeck();
    const snapshot = original.map((c) => `${c.rank}-${c.suit}`);
    const shuffled = shuffleDeck(original, createSeededRng(42));

    expect(original.map((c) => `${c.rank}-${c.suit}`)).toEqual(snapshot);
    expect(shuffled).toHaveLength(52);
    expect(new Set(shuffled.map((c) => `${c.rank}-${c.suit}`)).size).toBe(52);
    expect(shuffled.map((c) => `${c.rank}-${c.suit}`)).not.toEqual(snapshot);
  });

  it('produces deterministic output for identical RNG seed', () => {
    const deck = createDeck();
    const s1 = shuffleDeck(deck, createSeededRng(12345));
    const s2 = shuffleDeck(deck, createSeededRng(12345));
    expect(s1).toEqual(s2);
  });
});

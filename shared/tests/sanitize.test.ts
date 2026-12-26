import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createDeck,
  createInitialGameState,
  sanitizeStateForPlayer,
  startMatch,
  type Card,
  type Rank,
  type Suit
} from '../src/index.js';

function c(rank: Rank, suit: Suit = 'spades'): Card {
  return { rank, suit };
}

function deckWithPrefix(prefix: Card[]): Card[] {
  const used = new Set(prefix.map((card) => `${card.rank}-${card.suit}`));
  const rest = createDeck().filter((card) => !used.has(`${card.rank}-${card.suit}`));
  return [...prefix, ...rest];
}

describe('sanitizeStateForPlayer', () => {
  it('hides deck, bulletPosition, and unrevealed opponent hands', () => {
    const lobby = createInitialGameState(
      [
        { id: 'p0', name: 'Mèo', characterId: 'meo-muop' },
        { id: 'p1', name: 'Cún', characterId: 'cun-vang' },
        { id: 'p2', name: 'Vịt', characterId: 'vit-bau' }
      ],
      () => 0.5
    );
    const deck = deckWithPrefix([
      c('10', 'spades'),
      c('10', 'hearts'),
      c('10', 'clubs'),
      c('7', 'spades'), // dealer p0: 17
      c('6', 'hearts'), // p1: 16
      c('8', 'clubs'), // p2: 18
      c('2', 'diamonds') // extra card for dealer hit
    ]);

    const state = startMatch(lobby, () => 0.5, { initialDealerSeatIndex: 0, deck });
    const viewForP1 = sanitizeStateForPlayer(state, 'p1');
    const serialized = JSON.stringify(viewForP1);

    expect(serialized).not.toContain('bulletPosition');
    expect(serialized).not.toContain('"deck":');
    expect(viewForP1.deckCount).toBe(state.deck.length);

    const p0View = viewForP1.players.find((p) => p.id === 'p0')!;
    const p1View = viewForP1.players.find((p) => p.id === 'p1')!;
    const p2View = viewForP1.players.find((p) => p.id === 'p2')!;

    expect(p1View.hand).toEqual([c('10', 'hearts'), c('6', 'hearts')]);
    expect(p1View.evaluation?.score).toBe(16);

    expect(p0View.hand).toEqual([null, null]);
    expect(p0View.evaluation).toBeNull();
    expect(p2View.hand).toEqual([null, null]);
    expect(p2View.evaluation).toBeNull();
  });

  it('reveals only checked dealer cards while newly drawn dealer cards remain hidden', () => {
    const lobby = createInitialGameState(
      [
        { id: 'p0', name: 'Mèo', characterId: 'meo-muop' },
        { id: 'p1', name: 'Cún', characterId: 'cun-vang' },
        { id: 'p2', name: 'Vịt', characterId: 'vit-bau' }
      ],
      () => 0.99
    );
    const deck = deckWithPrefix([
      c('10', 'spades'),
      c('10', 'hearts'),
      c('10', 'clubs'),
      c('6', 'spades'), // dealer p0: 16
      c('7', 'hearts'), // p1: 17
      c('8', 'clubs'), // p2: 18
      c('3', 'diamonds') // dealer draws 3 -> 19 (3rd card hidden until next check)
    ]);

    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = applyAction(state, 'p1', { type: 'STAND' });
    state = applyAction(state, 'p2', { type: 'STAND' });
    state = applyAction(state, 'p0', { type: 'CHECK_PLAYER', targetPlayerId: 'p1' });
    state = applyAction(state, 'p0', { type: 'HIT' });

    const viewForP2 = sanitizeStateForPlayer(state, 'p2');
    const dealerView = viewForP2.players.find((p) => p.id === 'p0')!;
    const p1View = viewForP2.players.find((p) => p.id === 'p1')!;

    expect(p1View.cardsRevealed).toBe(true);
    expect(p1View.hand).toEqual([c('10', 'hearts'), c('7', 'hearts')]);
    // Dealer revealed first 2 cards when checking p1, drew a 3rd card -> hidden!
    expect(dealerView.hand).toEqual([c('10', 'spades'), c('6', 'spades'), null]);
    expect(dealerView.evaluation).toBeNull();
  });

  it('masks all players when viewerId is null (spectator before reveal)', () => {
    const lobby = createInitialGameState(
      [
        { id: 'p0', name: 'Mèo', characterId: 'meo-muop' },
        { id: 'p1', name: 'Cún', characterId: 'cun-vang' }
      ],
      () => 0.5
    );
    const deck = deckWithPrefix([
      c('10', 'spades'),
      c('10', 'hearts'),
      c('7', 'spades'),
      c('6', 'hearts')
    ]);
    const state = startMatch(lobby, () => 0.5, { initialDealerSeatIndex: 0, deck });
    const spectatorView = sanitizeStateForPlayer(state, null);

    expect(spectatorView.players.every((p) => p.hand.every((card) => card === null))).toBe(true);
  });

  it('never leaks a folded raising player cards to dealer or other players', () => {
    const lobby = createInitialGameState(
      [
        { id: 'p0', name: 'Cái', characterId: 'meo-muop' },
        { id: 'p1', name: 'Con1', characterId: 'cun-vang' },
        { id: 'p2', name: 'Con2', characterId: 'vit-bau' }
      ],
      () => 0.99
    );
    const deck = deckWithPrefix([
      c('9', 'spades'),
      c('7', 'hearts'),
      c('10', 'clubs'),
      c('7', 'spades'),
      c('9', 'diamonds'),
      c('8', 'clubs')
    ]);
    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = applyAction(state, 'p1', { type: 'RAISE_STAKES' });
    state = applyAction(state, 'p1', { type: 'STAND' });
    state = applyAction(state, 'p2', { type: 'STAND' });
    state = applyAction(state, 'p0', { type: 'FOLD_PLAYER', targetPlayerId: 'p1' });

    const dealerView = sanitizeStateForPlayer(state, 'p0');
    const p2View = sanitizeStateForPlayer(state, 'p2');
    const p1View = sanitizeStateForPlayer(state, 'p1');

    expect(dealerView.players.find((p) => p.id === 'p1')?.hand).toEqual([null, null]);
    expect(p2View.players.find((p) => p.id === 'p1')?.hand).toEqual([null, null]);
    expect(dealerView.pairResults.find((r) => r.playerId === 'p1')?.playerHand).toBeNull();
    expect(p1View.players.find((p) => p.id === 'p1')?.hand).toEqual([
      c('7', 'hearts'),
      c('9', 'diamonds')
    ]);
  });
});

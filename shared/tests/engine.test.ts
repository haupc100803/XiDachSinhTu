import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createDeck,
  createInitialGameState,
  eliminatePlayer,
  GameRuleError,
  handleTurnTimeout,
  resetToLobby,
  startMatch,
  startNextRound,
  type Card,
  type Rank,
  type Suit
} from '../src/index.js';

function c(rank: Rank, suit: Suit = 'spades'): Card {
  return { rank, suit };
}

/** Builds a valid deck starting with `prefix` cards followed by remaining unused cards. */
function deckWithPrefix(prefix: Card[]): Card[] {
  const used = new Set(prefix.map((card) => `${card.rank}-${card.suit}`));
  const rest = createDeck().filter((card) => !used.has(`${card.rank}-${card.suit}`));
  return [...prefix, ...rest];
}

function makePlayers(count: 2 | 3 | 4 = 3) {
  const base = [
    { id: 'p0', name: 'Mèo', characterId: 'meo-muop' },
    { id: 'p1', name: 'Cún', characterId: 'cun-vang' },
    { id: 'p2', name: 'Vịt', characterId: 'vit-bau' },
    { id: 'p3', name: 'Gấu', characterId: 'gau-map' }
  ];
  return base.slice(0, count);
}

/**
 * Helper for round-robin deal order starting from dealer p0 (seat 0) for 3 players:
 * Card 1: p0, p1, p2
 * Card 2: p0, p1, p2
 * Then remaining cards in order.
 */
function deal3(p0: [Card, Card], p1: [Card, Card], p2: [Card, Card], extras: Card[] = []): Card[] {
  return deckWithPrefix([p0[0], p1[0], p2[0], p0[1], p1[1], p2[1], ...extras]);
}

function deal4(
  p0: [Card, Card],
  p1: [Card, Card],
  p2: [Card, Card],
  p3: [Card, Card],
  extras: Card[] = []
): Card[] {
  return deckWithPrefix([p0[0], p1[0], p2[0], p3[0], p0[1], p1[1], p2[1], p3[1], ...extras]);
}

describe('engine - opening naturals', () => {
  it('dealer XI_BANG beats normal and XI_DACH, draws XI_BANG, skips turns straight to PENALTY', () => {
    const lobby = createInitialGameState(makePlayers(4), () => 0.99);
    const cleanDeck = deal4(
      [c('A', 'spades'), c('A', 'hearts')], // dealer p0: XI_BANG
      [c('A', 'clubs'), c('K', 'clubs')], // p1: XI_DACH (loses)
      [c('10', 'spades'), c('J', 'spades')], // p2: 20 (loses)
      [c('10', 'hearts'), c('9', 'hearts')] // p3: 19 (loses)
    );

    const state = startMatch(lobby, () => 0.99, {
      initialDealerSeatIndex: 0,
      deck: cleanDeck
    });

    expect(state.phase).toBe('PENALTY');
    expect(state.pairResults.every((r) => r.outcome === 'DEALER_WIN')).toBe(true);
    expect(state.penaltyQueue).toEqual(['p1', 'p2', 'p3']);
    expect(state.currentTurnPlayerId).toBe('p1');
    expect(state.players.every((p) => p.cardsRevealed)).toBe(true);
  });

  it('dealer XI_DACH loses to player XI_BANG and beats normal hands', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('A', 'spades'), c('K', 'spades')], // dealer p0: XI_DACH
      [c('A', 'hearts'), c('A', 'clubs')], // p1: XI_BANG (wins!)
      [c('10', 'hearts'), c('9', 'hearts')] // p2: 19 (loses)
    );

    const state = startMatch(lobby, () => 0.99, {
      initialDealerSeatIndex: 0,
      deck
    });

    expect(state.phase).toBe('PENALTY');
    const r1 = state.pairResults.find((r) => r.playerId === 'p1');
    const r2 = state.pairResults.find((r) => r.playerId === 'p2');
    expect(r1?.outcome).toBe('PLAYER_WIN');
    expect(r2?.outcome).toBe('DEALER_WIN');
    // Dealer has 1 win, 1 loss -> tie => dealer is safe!
    expect(state.penaltyQueue).toEqual(['p2']);
  });

  it('non-dealer natural wins immediately while others keep playing, without leaking dealer hand', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('10', 'spades'), c('8', 'spades')], // dealer p0: 18
      [c('A', 'hearts'), c('Q', 'hearts')], // p1: XI_DACH (wins immediately)
      [c('9', 'clubs'), c('8', 'clubs')] // p2: 17 (still plays)
    );

    const state = startMatch(lobby, () => 0.99, {
      initialDealerSeatIndex: 0,
      deck
    });

    expect(state.phase).toBe('PLAYER_TURN');
    expect(state.currentTurnPlayerId).toBe('p2');
    const p1 = state.players.find((p) => p.id === 'p1')!;
    expect(p1.cardsRevealed).toBe(true);
    expect(p1.settled).toBe(true);
    const r1 = state.pairResults.find((r) => r.playerId === 'p1')!;
    expect(r1.outcome).toBe('PLAYER_WIN');
    expect(r1.settledBy).toBe('NATURAL');
    expect(r1.dealerHand).toBeNull();
  });

  it('if all non-dealers get naturals, skips turns and queues dealer penalty', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('10', 'spades'), c('7', 'spades')], // dealer p0: 17
      [c('A', 'hearts'), c('K', 'hearts')], // p1: XI_DACH
      [c('A', 'clubs'), c('A', 'diamonds')] // p2: XI_BANG
    );

    const state = startMatch(lobby, () => 0.99, {
      initialDealerSeatIndex: 0,
      deck
    });

    expect(state.phase).toBe('PENALTY');
    expect(state.penaltyQueue).toEqual(['p0']);
    expect(state.currentTurnPlayerId).toBe('p0');
  });
});

describe('engine - player turn rules', () => {
  it('forbids STAND under 16 and forbids acting out of turn', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('10', 'spades'), c('7', 'spades')],
      [c('10', 'hearts'), c('5', 'hearts')], // p1: 15
      [c('10', 'clubs'), c('8', 'clubs')] // p2: 18
    );

    const state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    expect(state.currentTurnPlayerId).toBe('p1');

    expect(() => applyAction(state, 'p1', { type: 'STAND' })).toThrow(GameRuleError);
    expect(() => applyAction(state, 'p2', { type: 'STAND' })).toThrow(GameRuleError);
  });

  it('allows STAND at >= 16 and keeps player cards hidden', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('10', 'spades'), c('7', 'spades')],
      [c('10', 'hearts'), c('6', 'hearts')], // p1: 16
      [c('10', 'clubs'), c('8', 'clubs')] // p2: 18
    );

    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = applyAction(state, 'p1', { type: 'STAND' });
    expect(state.currentTurnPlayerId).toBe('p2');
    expect(state.players.find((p) => p.id === 'p1')?.cardsRevealed).toBe(false);

    state = applyAction(state, 'p2', { type: 'STAND' });
    expect(state.phase).toBe('DEALER_TURN');
    expect(state.currentTurnPlayerId).toBe('p0');
  });

  it('locks further HIT on BUST, 21, and 5 cards and waits for explicit STAND', () => {
    const lobby = createInitialGameState(makePlayers(4), () => 0.99);
    const deck = deal4(
      [c('10', 'spades'), c('7', 'spades')], // dealer p0
      [c('10', 'hearts'), c('5', 'hearts')], // p1: 15 -> draw 8 = 23 BUST
      [c('9', 'clubs'), c('6', 'clubs')], // p2: 15 -> draw 6 = 21
      [c('2', 'diamonds'), c('2', 'spades')], // p3: 4 -> draw 3, 3, 4 = 14 (5 cards NGU_LINH)
      [c('8', 'hearts'), c('6', 'clubs'), c('3', 'diamonds'), c('3', 'hearts'), c('4', 'diamonds')]
    );

    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = applyAction(state, 'p1', { type: 'HIT' }); // BUST
    expect(state.currentTurnPlayerId).toBe('p1');
    expect(state.players.find((p) => p.id === 'p1')?.cardsRevealed).toBe(false);
    expect(() => applyAction(state, 'p1', { type: 'HIT' })).toThrow(GameRuleError);
    state = applyAction(state, 'p1', { type: 'STAND' });
    expect(state.currentTurnPlayerId).toBe('p2');

    state = applyAction(state, 'p2', { type: 'HIT' }); // 21
    expect(state.currentTurnPlayerId).toBe('p2');
    expect(() => applyAction(state, 'p2', { type: 'HIT' })).toThrow(GameRuleError);
    state = applyAction(state, 'p2', { type: 'STAND' });
    expect(state.currentTurnPlayerId).toBe('p3');
    expect(state.players.find((p) => p.id === 'p2')?.cardsRevealed).toBe(false);

    state = applyAction(state, 'p3', { type: 'HIT' });
    state = applyAction(state, 'p3', { type: 'HIT' });
    expect(state.currentTurnPlayerId).toBe('p3');
    state = applyAction(state, 'p3', { type: 'HIT' }); // 5th card
    expect(state.currentTurnPlayerId).toBe('p3');
    expect(() => applyAction(state, 'p3', { type: 'HIT' })).toThrow(GameRuleError);
    state = applyAction(state, 'p3', { type: 'STAND' });
    expect(state.phase).toBe('DEALER_TURN');
    expect(state.players.find((p) => p.id === 'p3')?.cardsRevealed).toBe(false);
  });
});

describe('engine - dealer turn rules', () => {
  it('enforces >= 15 before checking, allows partial check-then-hit-then-check', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('9', 'spades'), c('5', 'spades')], // dealer p0: 14
      [c('10', 'hearts'), c('7', 'hearts')], // p1: 17
      [c('10', 'clubs'), c('9', 'clubs')], // p2: 19
      [c('4', 'diamonds'), c('2', 'diamonds')] // dealer hits 4 -> 18, then hits 2 -> 20
    );

    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = applyAction(state, 'p1', { type: 'STAND' });
    state = applyAction(state, 'p2', { type: 'STAND' });
    expect(state.phase).toBe('DEALER_TURN');

    // Under 15 cannot check
    expect(() =>
      applyAction(state, 'p0', { type: 'CHECK_PLAYER', targetPlayerId: 'p1' })
    ).toThrow(GameRuleError);
    expect(() => applyAction(state, 'p0', { type: 'CHECK_ALL' })).toThrow(GameRuleError);

    // Hit to 18
    state = applyAction(state, 'p0', { type: 'HIT' });
    const actionsBeforeCheck = state.turnActionCount;
    // Check p1 (17 vs 18 => dealer wins)
    state = applyAction(state, 'p0', { type: 'CHECK_PLAYER', targetPlayerId: 'p1' });
    expect(state.turnActionCount).toBe(actionsBeforeCheck + 1);
    expect(state.dealerRevealedCardCount).toBe(3);
    expect(state.players.find((p) => p.id === 'p1')?.cardsRevealed).toBe(true);
    expect(state.pairResults.find((r) => r.playerId === 'p1')?.outcome).toBe('DEALER_WIN');
    expect(state.phase).toBe('DEALER_TURN');

    // Dealer hits again to 20, then checks p2 (19 vs 20 => dealer wins)
    state = applyAction(state, 'p0', { type: 'HIT' });
    state = applyAction(state, 'p0', { type: 'CHECK_PLAYER', targetPlayerId: 'p2' });
    expect(state.pairResults.find((r) => r.playerId === 'p2')?.outcome).toBe('DEALER_WIN');
    expect(state.pairResults.find((r) => r.playerId === 'p1')?.dealerHand).toHaveLength(3);
    expect(state.pairResults.find((r) => r.playerId === 'p2')?.dealerHand).toHaveLength(4);
    expect(state.phase).toBe('PENALTY');
    expect(state.penaltyQueue).toEqual(['p1', 'p2']);
  });

  it('locks further HIT when dealer busts and waits for explicit CHECK_ALL', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('10', 'spades'), c('4', 'spades')], // dealer p0: 14 -> hits 10 = 24 BUST
      [c('10', 'hearts'), c('8', 'hearts')], // p1: 18
      [c('10', 'clubs'), c('9', 'clubs')], // p2: 19
      [c('10', 'diamonds')]
    );

    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = applyAction(state, 'p1', { type: 'STAND' });
    state = applyAction(state, 'p2', { type: 'STAND' });
    state = applyAction(state, 'p0', { type: 'HIT' });

    expect(state.phase).toBe('DEALER_TURN');
    expect(() => applyAction(state, 'p0', { type: 'HIT' })).toThrow(GameRuleError);

    state = applyAction(state, 'p0', { type: 'CHECK_ALL' });
    expect(state.phase).toBe('PENALTY');
    expect(state.pairResults.every((r) => r.outcome === 'PLAYER_WIN')).toBe(true);
    expect(state.pairResults.every((r) => r.settledBy === 'DEALER_CHECK')).toBe(true);
    expect(state.penaltyQueue).toEqual(['p0']);
  });

  it('does NOT force-stop dealer on 3-card 21', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('A', 'spades'), c('5', 'spades')], // dealer p0: 16 -> hits 6 -> 3-card 21
      [c('10', 'hearts'), c('8', 'hearts')],
      [c('10', 'clubs'), c('9', 'clubs')],
      [c('6', 'diamonds')]
    );

    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = applyAction(state, 'p1', { type: 'STAND' });
    state = applyAction(state, 'p2', { type: 'STAND' });
    state = applyAction(state, 'p0', { type: 'HIT' });

    expect(state.phase).toBe('DEALER_TURN');
    state = applyAction(state, 'p0', { type: 'CHECK_ALL' });
    expect(state.phase).toBe('PENALTY');
    expect(state.penaltyQueue).toEqual(['p1', 'p2']);
  });
});

describe('engine - timeouts', () => {
  it('auto-hits player < 16 until >= 16 and auto-stands >= 16', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('10', 'spades'), c('8', 'spades')], // dealer p0: 18
      [c('2', 'hearts'), c('3', 'hearts')], // p1: 5 -> draw 4 (9), draw 8 (17) -> stops
      [c('10', 'clubs'), c('7', 'clubs')], // p2: 17 -> stands
      [c('4', 'diamonds'), c('8', 'diamonds')]
    );

    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = handleTurnTimeout(state); // p1 timeout
    expect(state.players.find((p) => p.id === 'p1')?.hand).toHaveLength(4);
    expect(state.currentTurnPlayerId).toBe('p2');

    state = handleTurnTimeout(state); // p2 timeout
    expect(state.phase).toBe('DEALER_TURN');
  });

  it('auto-hits dealer < 15 then checks all remaining; auto-pulls in PENALTY', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('2', 'spades'), c('3', 'spades')], // dealer p0: 5 -> draw 5 (10), draw 6 (16) -> CHECK_ALL
      [c('10', 'hearts'), c('9', 'hearts')], // p1: 19 (wins)
      [c('10', 'clubs'), c('8', 'clubs')], // p2: 18 (wins)
      [c('5', 'diamonds'), c('6', 'diamonds')]
    );

    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = applyAction(state, 'p1', { type: 'STAND' });
    state = applyAction(state, 'p2', { type: 'STAND' });
    state = handleTurnTimeout(state); // dealer timeout

    expect(state.phase).toBe('PENALTY');
    expect(state.penaltyQueue).toEqual(['p0']);
    expect(state.players.find((p) => p.id === 'p0')?.hand).toHaveLength(4);

    state = handleTurnTimeout(state); // penalty timeout
    expect(state.phase).toBe('ROUND_END');
    expect(state.players.find((p) => p.id === 'p0')?.revolver.chambersFired).toBe(1);
  });
});

describe('engine - penalties, rotation, match end, and disconnects', () => {
  it('persists revolver chambers across rounds and ends match immediately when 1 survivor remains', () => {
    // bulletPosition = 1 (fires on 2nd pull) for every player (floor(0.2 * 6) = 1)
    const lobby = createInitialGameState(makePlayers(2), () => 0.2);
    const deck1 = deckWithPrefix([
      c('10', 'spades'),
      c('10', 'hearts'),
      c('9', 'spades'), // dealer p0: 19
      c('7', 'hearts') // p1: 17 (loses)
    ]);

    let state = startMatch(lobby, () => 0.2, { initialDealerSeatIndex: 0, deck: deck1 });
    state = applyAction(state, 'p1', { type: 'STAND' });
    state = applyAction(state, 'p0', { type: 'CHECK_ALL' });
    expect(state.phase).toBe('PENALTY');
    expect(state.penaltyQueue).toEqual(['p1']);
    state = applyAction(state, 'p1', { type: 'PULL_TRIGGER' });
    expect(state.phase).toBe('ROUND_END');
    expect(state.players.find((p) => p.id === 'p1')?.revolver.chambersFired).toBe(1);

    // Round 2: dealer rotates to p1!
    const deck2 = deckWithPrefix([
      c('10', 'spades'),
      c('10', 'hearts'),
      c('7', 'spades'), // dealer p1: 17 (loses)
      c('9', 'hearts') // p0: 19
    ]);
    state = startNextRound(state, () => 0.2, { deck: deck2 });
    expect(state.dealerId).toBe('p1');
    expect(state.players.find((p) => p.id === 'p1')?.revolver.chambersFired).toBe(1);

    state = applyAction(state, 'p0', { type: 'STAND' });
    state = applyAction(state, 'p1', { type: 'CHECK_ALL' });
    state = applyAction(state, 'p1', { type: 'PULL_TRIGGER' }); // 2nd pull -> BOOM!

    expect(state.phase).toBe('MATCH_END');
    expect(state.winnerId).toBe('p0');
    expect(state.players.find((p) => p.id === 'p1')?.alive).toBe(false);
    expect(state.roundHistory).toHaveLength(2);

    // Resetting to lobby revives everyone with fresh revolvers
    const reset = resetToLobby(state, () => 0.5);
    expect(reset.phase).toBe('LOBBY');
    expect(reset.players.every((p) => p.alive && p.revolver.chambersFired === 0)).toBe(true);
  });

  it('cancels remaining penalty queue immediately if only 1 player survives mid-penalty', () => {
    // bulletPosition = 0 (fires on 1st pull)
    const lobby = createInitialGameState(makePlayers(3), () => 0);
    const deck = deal3(
      [c('10', 'spades'), c('9', 'spades')], // dealer p0: 19
      [c('10', 'hearts'), c('6', 'hearts')], // p1: 16 (loses)
      [c('10', 'clubs'), c('7', 'clubs')] // p2: 17 (loses)
    );
    let state = startMatch(lobby, () => 0, { initialDealerSeatIndex: 0, deck });
    state = applyAction(state, 'p1', { type: 'STAND' });
    state = applyAction(state, 'p2', { type: 'STAND' });
    state = applyAction(state, 'p0', { type: 'CHECK_ALL' });
    expect(state.penaltyQueue).toEqual(['p1', 'p2']);

    // p1 dies -> p2 and p0 still alive, so p2 must still pull
    state = applyAction(state, 'p1', { type: 'PULL_TRIGGER' });
    expect(state.phase).toBe('PENALTY');
    expect(state.currentTurnPlayerId).toBe('p2');

    // p2 dies -> only p0 left => MATCH_END
    state = applyAction(state, 'p2', { type: 'PULL_TRIGGER' });
    expect(state.phase).toBe('MATCH_END');
    expect(state.winnerId).toBe('p0');
  });

  it('skips eliminated players when rotating dealer and handles disconnect elimination safely', () => {
    const lobby = createInitialGameState(makePlayers(3), () => 0.99);
    const deck = deal3(
      [c('10', 'spades'), c('9', 'spades')], // dealer p0: 19
      [c('10', 'hearts'), c('6', 'hearts')], // p1: 16
      [c('10', 'clubs'), c('7', 'clubs')] // p2: 17
    );
    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    // Eliminate active player p1 mid-turn
    state = eliminatePlayer(state, 'p1');
    expect(state.currentTurnPlayerId).toBe('p2');
    expect(state.players.find((p) => p.id === 'p1')?.alive).toBe(false);

    // Eliminate active dealer p0 mid-turn -> p2 settled as DRAW -> ROUND_END
    state = eliminatePlayer(state, 'p0');
    expect(state.phase).toBe('MATCH_END'); // only p2 left alive
    expect(state.winnerId).toBe('p2');
  });

  it('skips eliminated middle seat when rotating dealer in a 3-player game', () => {
    const lobby = createInitialGameState(makePlayers(4), () => 0.99);
    const deck = deal4(
      [c('10', 'spades'), c('9', 'spades')],
      [c('10', 'hearts'), c('9', 'hearts')],
      [c('10', 'clubs'), c('9', 'clubs')],
      [c('10', 'diamonds'), c('9', 'diamonds')]
    );
    let state = startMatch(lobby, () => 0.99, { initialDealerSeatIndex: 0, deck });
    state = eliminatePlayer(state, 'p1'); // eliminate seat 1
    state = applyAction(state, 'p2', { type: 'STAND' });
    state = applyAction(state, 'p3', { type: 'STAND' });
    state = applyAction(state, 'p0', { type: 'CHECK_ALL' });
    expect(state.phase).toBe('ROUND_END');

    const round2 = startNextRound(state, () => 0.99);
    expect(round2.dealerId).toBe('p2'); // skipped eliminated p1
  });

  it('supports a full 10-player table (rejects 11) and deals 50 cards cleanly', () => {
    const tenPlayers = Array.from({ length: 10 }, (_, idx) => ({
      id: `p${idx}`,
      name: `Player ${idx}`,
      characterId: 'meo-muop'
    }));
    const elevenPlayers = [
      ...tenPlayers,
      { id: 'p10', name: 'Player 10', characterId: 'meo-muop' }
    ];

    expect(() => createInitialGameState(elevenPlayers, () => 0.99)).toThrow(GameRuleError);

    // Build a deck where everyone gets 2+2 initially (4 pts) and next 30 cards are low/2/3/4/5
    // so every player can hit to 5 cards (50 cards total <= 52 cards in deck!)
    const lowCards: Card[] = [
      ...(['2', '3', '4', '5', '6', '7'] as const).flatMap((rank) =>
        (['spades', 'hearts', 'diamonds', 'clubs'] as const).map((suit) => c(rank, suit))
      )
    ];
    // That's 24 low cards; pad with remaining cards using deckWithPrefix
    const tenDeck = deckWithPrefix(lowCards);
    const lobby = createInitialGameState(tenPlayers, () => 0.99);
    let state = startMatch(lobby, () => 0.99, {
      initialDealerSeatIndex: 0,
      deck: tenDeck
    });

    expect(state.players).toHaveLength(10);
    expect(state.dealerId).toBe('p0');
    expect(state.deck).toHaveLength(32); // 52 - 20 dealt

    // Resolve all 9 non-dealers using timeout until dealer turn
    let guard = 0;
    while (state.phase === 'PLAYER_TURN' && guard < 15) {
      state = handleTurnTimeout(state);
      guard += 1;
    }
    expect(state.phase).toBe('DEALER_TURN');
    expect(state.currentTurnPlayerId).toBe('p0');

    // Dealer checks all via timeout
    state = handleTurnTimeout(state);
    expect(['PENALTY', 'ROUND_END']).toContain(state.phase);
    expect(state.pairResults).toHaveLength(9);

    // Complete any queued penalties and verify dealer rotates clockwise to p1
    while (state.phase === 'PENALTY') {
      state = applyAction(state, state.currentTurnPlayerId!, { type: 'PULL_TRIGGER' });
    }
    expect(state.phase).toBe('ROUND_END');
    const round2 = startNextRound(state, () => 0.99);
    expect(round2.dealerId).toBe('p1');
  });
});

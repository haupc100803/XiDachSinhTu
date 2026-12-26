import {
  DEALER_MIN_CHECK,
  MAX_HAND_SIZE,
  MAX_PAIR_STAKES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_MIN_STAND
} from './constants.js';
import { createDeck, shuffleDeck } from './deck.js';
import {
  canDealerCheck,
  canDealerHit,
  canPlayerHit,
  canPlayerStand,
  compareHands,
  evaluateHand,
  isNatural
} from './hand.js';
import { createRevolver, pullTrigger } from './revolver.js';
import type {
  Card,
  GameAction,
  GameState,
  PairResult,
  PairSettledBy,
  PenaltyRecord,
  PlayerGameState,
  PlayerInit,
  Rng,
  RoundSummary
} from './types.js';

export type GameRuleErrorCode =
  | 'INVALID_PLAYER_COUNT'
  | 'INVALID_PHASE'
  | 'PLAYER_NOT_FOUND'
  | 'PLAYER_ELIMINATED'
  | 'NOT_YOUR_TURN'
  | 'INVALID_ACTION'
  | 'MUST_HIT_UNDER_MIN'
  | 'MAX_HAND_REACHED'
  | 'INVALID_TARGET'
  | 'TARGET_ALREADY_SETTLED'
  | 'DECK_EMPTY';

export class GameRuleError extends Error {
  readonly code: GameRuleErrorCode;

  constructor(code: GameRuleErrorCode, message: string) {
    super(message);
    this.name = 'GameRuleError';
    this.code = code;
  }
}

function getPlayerById(state: GameState, playerId: string): PlayerGameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    throw new GameRuleError('PLAYER_NOT_FOUND', `Không tìm thấy người chơi: ${playerId}`);
  }
  return player;
}

function getAlivePlayers(players: readonly PlayerGameState[]): PlayerGameState[] {
  return players.filter((p) => p.alive);
}

/**
 * Orders players clockwise starting strictly after `startSeatIndex`.
 * Wraps around seatIndex modulo `players.length`.
 */
function getPlayersClockwiseAfter(
  players: readonly PlayerGameState[],
  startSeatIndex: number
): PlayerGameState[] {
  const sorted = players.slice().sort((a, b) => a.seatIndex - b.seatIndex);
  const count = sorted.length;
  const startPos = sorted.findIndex((p) => p.seatIndex === startSeatIndex);
  if (startPos === -1) {
    return sorted;
  }
  const ordered: PlayerGameState[] = [];
  for (let offset = 1; offset < count; offset += 1) {
    const p = sorted[(startPos + offset) % count];
    if (p) {
      ordered.push(p);
    }
  }
  return ordered;
}

function getAlivePlayersClockwiseFrom(
  players: readonly PlayerGameState[],
  startSeatIndex: number
): PlayerGameState[] {
  const startPlayer = players.find((p) => p.seatIndex === startSeatIndex);
  const after = getPlayersClockwiseAfter(players, startSeatIndex);
  const ordered = startPlayer ? [startPlayer, ...after] : after;
  return ordered.filter((p) => p.alive);
}

function findNextAliveDealerSeat(
  players: readonly PlayerGameState[],
  currentDealerSeatIndex: number
): number {
  const candidates = getPlayersClockwiseAfter(players, currentDealerSeatIndex).filter(
    (p) => p.alive
  );
  const next = candidates[0];
  if (!next) {
    throw new GameRuleError('INVALID_PLAYER_COUNT', 'Không còn đủ người sống để chuyển cái.');
  }
  return next.seatIndex;
}

function drawCard(deck: readonly Card[]): { card: Card; remainingDeck: Card[] } {
  const card = deck[0];
  if (!card) {
    throw new GameRuleError('DECK_EMPTY', 'Bộ bài đã hết lá.');
  }
  return { card, remainingDeck: deck.slice(1) };
}

function updatePlayer(
  players: readonly PlayerGameState[],
  playerId: string,
  updater: (p: PlayerGameState) => PlayerGameState
): PlayerGameState[] {
  return players.map((p) => (p.id === playerId ? updater(p) : p));
}

function buildPairResult(
  player: PlayerGameState,
  dealer: PlayerGameState,
  settledBy: PairSettledBy
): PairResult {
  const playerHand = player.hand.slice();
  const dealerHand = dealer.hand.slice();
  return {
    playerId: player.id,
    outcome: compareHands(playerHand, dealerHand),
    stakes: player.stakes,
    playerHand,
    dealerHand,
    playerEval: evaluateHand(playerHand),
    dealerEval: evaluateHand(dealerHand),
    settledBy
  };
}

function buildRoundSummary(state: GameState): RoundSummary {
  const eliminatedIds = state.players
    .filter((p) => p.eliminatedAtRound === state.roundNumber)
    .map((p) => p.id);

  return {
    roundNumber: state.roundNumber,
    dealerId: state.dealerId ?? '',
    pairResults: state.pairResults.slice(),
    penalties: state.roundPenalties.slice(),
    eliminatedIds
  };
}

function enterPenaltyOrRoundEnd(state: GameState): GameState {
  const dealerId = state.dealerId;
  const dealerSeatIndex = state.dealerSeatIndex;
  if (dealerId === null || dealerSeatIndex === null) {
    throw new GameRuleError('INVALID_PHASE', 'Thiếu thông tin nhà cái.');
  }

  const orderedNonDealers = getPlayersClockwiseAfter(state.players, dealerSeatIndex);
  const queue: string[] = [];
  for (const p of orderedNonDealers) {
    if (!p.alive) continue;
    const pair = state.pairResults.find(
      (r) => r.playerId === p.id && r.outcome === 'DEALER_WIN'
    );
    if (!pair) continue;
    const pulls = Math.max(1, Math.min(MAX_PAIR_STAKES, pair.stakes));
    for (let i = 0; i < pulls; i += 1) {
      queue.push(p.id);
    }
  }

  // Weighted dealer win/loss tally using stakes raised on each pair.
  let dealerWins = 0;
  let dealerLosses = 0;
  for (const r of state.pairResults) {
    if (r.settledBy === 'DISCONNECT_FORFEIT') {
      continue;
    }
    const weight = Math.max(1, r.stakes);
    if (r.outcome === 'DEALER_WIN') {
      dealerWins += weight;
    } else if (r.outcome === 'PLAYER_WIN') {
      dealerLosses += weight;
    }
  }

  const dealer = state.players.find((p) => p.id === dealerId);
  if (dealer && dealer.alive && dealerLosses > dealerWins) {
    const dealerPulls = Math.min(MAX_PAIR_STAKES, dealerLosses - dealerWins);
    for (let i = 0; i < dealerPulls; i += 1) {
      queue.push(dealerId);
    }
  }

  if (queue.length === 0) {
    const summary = buildRoundSummary(state);
    return {
      ...state,
      phase: 'ROUND_END',
      currentTurnPlayerId: null,
      penaltyQueue: [],
      currentPenaltyIndex: 0,
      roundHistory: [...state.roundHistory, summary]
    };
  }

  return {
    ...state,
    phase: 'PENALTY',
    currentTurnPlayerId: queue[0]!,
    penaltyQueue: queue,
    currentPenaltyIndex: 0
  };
}

function settleAllRemaining(state: GameState, settledBy: PairSettledBy): GameState {
  const dealerId = state.dealerId;
  const dealerSeatIndex = state.dealerSeatIndex;
  if (dealerId === null || dealerSeatIndex === null) {
    throw new GameRuleError('INVALID_PHASE', 'Thiếu thông tin nhà cái.');
  }

  const dealer = getPlayerById(state, dealerId);
  const unsettledClockwise = getPlayersClockwiseAfter(state.players, dealerSeatIndex).filter(
    (p) => p.alive && !p.settled
  );

  const newPairResults = state.pairResults.slice();
  let players = state.players.slice();

  for (const target of unsettledClockwise) {
    newPairResults.push(buildPairResult(target, dealer, settledBy));
    players = updatePlayer(players, target.id, (p) => ({
      ...p,
      cardsRevealed: true,
      turnDone: true,
      settled: true
    }));
  }

  players = updatePlayer(players, dealerId, (p) => ({
    ...p,
    cardsRevealed: true,
    turnDone: true,
    settled: true
  }));

  return enterPenaltyOrRoundEnd({
    ...state,
    players,
    dealerRevealedCardCount: dealer.hand.length,
    pairResults: newPairResults
  });
}

function advanceAfterPlayerTurn(state: GameState): GameState {
  const dealerId = state.dealerId;
  const dealerSeatIndex = state.dealerSeatIndex;
  if (dealerId === null || dealerSeatIndex === null) {
    throw new GameRuleError('INVALID_PHASE', 'Thiếu thông tin nhà cái.');
  }

  const orderedNonDealers = getPlayersClockwiseAfter(state.players, dealerSeatIndex);
  const nextPlayer = orderedNonDealers.find((p) => p.alive && !p.settled && !p.turnDone);

  if (nextPlayer) {
    return {
      ...state,
      phase: 'PLAYER_TURN',
      currentTurnPlayerId: nextPlayer.id
    };
  }

  const anyUnsettled = orderedNonDealers.some((p) => p.alive && !p.settled);
  if (!anyUnsettled) {
    const dealer = getPlayerById(state, dealerId);
    const players = updatePlayer(state.players, dealerId, (p) => ({
      ...p,
      cardsRevealed: true,
      turnDone: true,
      settled: true
    }));
    return enterPenaltyOrRoundEnd({
      ...state,
      players,
      dealerRevealedCardCount: dealer.hand.length
    });
  }

  return {
    ...state,
    phase: 'DEALER_TURN',
    currentTurnPlayerId: dealerId
  };
}

function startRoundInternal(
  state: GameState,
  dealerSeatIndex: number,
  rng: Rng,
  deckOverride?: readonly Card[]
): GameState {
  const dealer = state.players.find((p) => p.seatIndex === dealerSeatIndex && p.alive);
  if (!dealer) {
    throw new GameRuleError('PLAYER_NOT_FOUND', 'Nhà cái không tồn tại hoặc đã bị loại.');
  }

  const nextRoundNumber = state.roundNumber + 1;
  let deck: Card[] = deckOverride ? deckOverride.slice() : shuffleDeck(createDeck(), rng);

  // Deal 2 cards round-robin to alive players starting from the dealer clockwise.
  const dealOrder = getAlivePlayersClockwiseFrom(state.players, dealerSeatIndex);
  const dealtHands = new Map<string, Card[]>();
  for (const p of dealOrder) {
    dealtHands.set(p.id, []);
  }
  for (let cardNum = 0; cardNum < 2; cardNum += 1) {
    for (const p of dealOrder) {
      const draw = drawCard(deck);
      deck = draw.remainingDeck;
      dealtHands.get(p.id)!.push(draw.card);
    }
  }

  let players: PlayerGameState[] = state.players.map((p) => ({
    ...p,
    hand: p.alive ? (dealtHands.get(p.id) ?? []) : [],
    cardsRevealed: false,
    turnDone: !p.alive,
    settled: !p.alive,
    stakes: 1
  }));

  const roundDealer = players.find((p) => p.id === dealer.id)!;
  const nonDealersClockwise = getPlayersClockwiseAfter(players, dealerSeatIndex).filter(
    (p) => p.alive
  );

  const pairResults: PairResult[] = [];

  // Step 2: Check naturals (Xi Bang / Xi Dach) on opening 2 cards.
  if (isNatural(roundDealer.hand)) {
    for (const p of nonDealersClockwise) {
      pairResults.push(buildPairResult(p, roundDealer, 'NATURAL'));
    }
    players = players.map((p) =>
      p.alive
        ? {
            ...p,
            cardsRevealed: true,
            turnDone: true,
            settled: true
          }
        : p
    );
    const settledState: GameState = {
      ...state,
      phase: 'ROUND_END',
      roundNumber: nextRoundNumber,
      dealerId: roundDealer.id,
      dealerSeatIndex,
      currentTurnPlayerId: null,
      turnActionCount: 0,
      deck,
      dealerRevealedCardCount: roundDealer.hand.length,
      players,
      pairResults,
      penaltyQueue: [],
      currentPenaltyIndex: 0,
      roundPenalties: []
    };
    return enterPenaltyOrRoundEnd(settledState);
  }

  // Dealer has no natural; any non-dealer with a natural reveals & wins immediately.
  for (const p of nonDealersClockwise) {
    if (isNatural(p.hand)) {
      pairResults.push({
        playerId: p.id,
        outcome: 'PLAYER_WIN',
        stakes: p.stakes,
        playerHand: p.hand.slice(),
        dealerHand: null,
        playerEval: evaluateHand(p.hand),
        dealerEval: null,
        settledBy: 'NATURAL'
      });
      players = updatePlayer(players, p.id, (pl) => ({
        ...pl,
        cardsRevealed: true,
        turnDone: true,
        settled: true
      }));
    }
  }

  const baseState: GameState = {
    ...state,
    phase: 'PLAYER_TURN',
    roundNumber: nextRoundNumber,
    dealerId: roundDealer.id,
    dealerSeatIndex,
    currentTurnPlayerId: null,
    turnActionCount: 0,
    deck,
    dealerRevealedCardCount: 0,
    players,
    pairResults,
    penaltyQueue: [],
    currentPenaltyIndex: 0,
    roundPenalties: []
  };

  return advanceAfterPlayerTurn(baseState);
}

/** Creates a fresh lobby game state with 2–4 players. */
export function createInitialGameState(
  playerInits: readonly PlayerInit[],
  rng: Rng = Math.random
): GameState {
  if (playerInits.length < MIN_PLAYERS || playerInits.length > MAX_PLAYERS) {
    throw new GameRuleError(
      'INVALID_PLAYER_COUNT',
      `Số người chơi phải từ ${MIN_PLAYERS} đến ${MAX_PLAYERS}.`
    );
  }

  const players: PlayerGameState[] = playerInits.map((init, seatIndex) => ({
    id: init.id,
    name: init.name,
    characterId: init.characterId,
    seatIndex,
    alive: true,
    hand: [],
    cardsRevealed: false,
    turnDone: false,
    settled: false,
    stakes: 1,
    revolver: createRevolver(rng),
    eliminatedAtRound: null
  }));

  return {
    phase: 'LOBBY',
    roundNumber: 0,
    dealerId: null,
    dealerSeatIndex: null,
    currentTurnPlayerId: null,
    turnActionCount: 0,
    deck: [],
    dealerRevealedCardCount: 0,
    players,
    pairResults: [],
    penaltyQueue: [],
    currentPenaltyIndex: 0,
    roundPenalties: [],
    roundHistory: [],
    winnerId: null
  };
}

/**
 * Starts a brand-new match: revives all players, issues fresh 6-chamber revolvers,
 * clears round history, selects a random initial dealer, and deals round 1.
 */
export function startMatch(
  state: GameState,
  rng: Rng = Math.random,
  options?: { deck?: readonly Card[]; initialDealerSeatIndex?: number }
): GameState {
  if (state.phase !== 'LOBBY' && state.phase !== 'MATCH_END') {
    throw new GameRuleError(
      'INVALID_PHASE',
      'Chỉ có thể bắt đầu trận mới từ sảnh chờ hoặc khi trận trước đã kết thúc.'
    );
  }
  if (state.players.length < MIN_PLAYERS || state.players.length > MAX_PLAYERS) {
    throw new GameRuleError(
      'INVALID_PLAYER_COUNT',
      `Số người chơi phải từ ${MIN_PLAYERS} đến ${MAX_PLAYERS}.`
    );
  }

  const resetPlayers: PlayerGameState[] = state.players.map((p) => ({
    ...p,
    alive: true,
    hand: [],
    cardsRevealed: false,
    turnDone: false,
    settled: false,
    stakes: 1,
    revolver: createRevolver(rng),
    eliminatedAtRound: null
  }));

  const dealerSeatIndex =
    options?.initialDealerSeatIndex !== undefined
      ? options.initialDealerSeatIndex
      : Math.max(
          0,
          Math.min(resetPlayers.length - 1, Math.floor(rng() * resetPlayers.length))
        );

  const freshState: GameState = {
    phase: 'LOBBY',
    roundNumber: 0,
    dealerId: null,
    dealerSeatIndex: null,
    currentTurnPlayerId: null,
    turnActionCount: 0,
    deck: [],
    dealerRevealedCardCount: 0,
    players: resetPlayers,
    pairResults: [],
    penaltyQueue: [],
    currentPenaltyIndex: 0,
    roundPenalties: [],
    roundHistory: [],
    winnerId: null
  };

  return startRoundInternal(freshState, dealerSeatIndex, rng, options?.deck);
}

/** Rotates dealer clockwise to the next alive player and starts the next round (preserving revolvers). */
export function startNextRound(
  state: GameState,
  rng: Rng = Math.random,
  options?: { deck?: readonly Card[] }
): GameState {
  if (state.phase !== 'ROUND_END') {
    throw new GameRuleError('INVALID_PHASE', 'Chỉ có thể sang ván mới khi ván hiện tại đã kết thúc.');
  }

  const alive = getAlivePlayers(state.players);
  if (alive.length <= 1) {
    return {
      ...state,
      phase: 'MATCH_END',
      winnerId: alive[0]?.id ?? null,
      currentTurnPlayerId: null
    };
  }

  const nextDealerSeat =
    state.dealerSeatIndex !== null
      ? findNextAliveDealerSeat(state.players, state.dealerSeatIndex)
      : alive[0]!.seatIndex;

  return startRoundInternal(state, nextDealerSeat, rng, options?.deck);
}

/** Returns all players back to lobby with fresh revolvers and alive status. */
export function resetToLobby(state: GameState, rng: Rng = Math.random): GameState {
  return {
    phase: 'LOBBY',
    roundNumber: 0,
    dealerId: null,
    dealerSeatIndex: null,
    currentTurnPlayerId: null,
    turnActionCount: 0,
    deck: [],
    dealerRevealedCardCount: 0,
    players: state.players.map((p) => ({
      ...p,
      alive: true,
      hand: [],
      cardsRevealed: false,
      turnDone: false,
      settled: false,
      revolver: createRevolver(rng),
      eliminatedAtRound: null
    })),
    pairResults: [],
    penaltyQueue: [],
    currentPenaltyIndex: 0,
    roundPenalties: [],
    roundHistory: [],
    winnerId: null
  };
}

/** Applies a validated player action to the current game state. */
export function applyAction(
  state: GameState,
  playerId: string,
  action: GameAction
): GameState {
  const player = getPlayerById(state, playerId);
  if (!player.alive) {
    throw new GameRuleError('PLAYER_ELIMINATED', 'Người chơi đã bị loại.');
  }

  if (state.phase === 'PLAYER_TURN') {
    if (state.currentTurnPlayerId !== playerId) {
      throw new GameRuleError('NOT_YOUR_TURN', 'Chưa đến lượt của bạn.');
    }

    if (action.type === 'HIT') {
      if (player.hand.length >= MAX_HAND_SIZE) {
        throw new GameRuleError('MAX_HAND_REACHED', 'Đã đạt tối đa 5 lá bài.');
      }
      if (!canPlayerHit(player.hand)) {
        throw new GameRuleError('INVALID_ACTION', 'Bài đã quắc hoặc đủ điểm, không thể rút thêm.');
      }
      const draw = drawCard(state.deck);
      const newHand = [...player.hand, draw.card];
      const players = updatePlayer(state.players, playerId, (p) => ({
        ...p,
        hand: newHand
      }));
      // Keep the turn on this player even if busted/21/5 cards so they can flip and react
      // before explicitly passing to the next player via STAND.
      return {
        ...state,
        deck: draw.remainingDeck,
        players,
        turnActionCount: state.turnActionCount + 1
      };
    }

    if (action.type === 'STAND') {
      if (!canPlayerStand(player.hand)) {
        throw new GameRuleError(
          'MUST_HIT_UNDER_MIN',
          `Nhà con dưới ${PLAYER_MIN_STAND} điểm bắt buộc phải rút.`
        );
      }
      const players = updatePlayer(state.players, playerId, (p) => ({
        ...p,
        turnDone: true
      }));
      return advanceAfterPlayerTurn({
        ...state,
        players,
        turnActionCount: state.turnActionCount + 1
      });
    }

    if (action.type === 'RAISE_STAKES') {
      if (player.stakes >= MAX_PAIR_STAKES) {
        throw new GameRuleError(
          'INVALID_ACTION',
          `Đã đạt mức tố tối đa ${MAX_PAIR_STAKES} phát.`
        );
      }
      const players = updatePlayer(state.players, playerId, (p) => ({
        ...p,
        stakes: p.stakes + 1
      }));
      return {
        ...state,
        players,
        turnActionCount: state.turnActionCount + 1
      };
    }

    throw new GameRuleError('INVALID_ACTION', 'Hành động không hợp lệ trong lượt nhà con.');
  }

  if (state.phase === 'DEALER_TURN') {
    if (state.dealerId !== playerId || state.currentTurnPlayerId !== playerId) {
      throw new GameRuleError('NOT_YOUR_TURN', 'Chỉ nhà cái được thao tác trong lượt này.');
    }

    if (action.type === 'HIT') {
      if (player.hand.length >= MAX_HAND_SIZE) {
        throw new GameRuleError('MAX_HAND_REACHED', 'Đã đạt tối đa 5 lá bài.');
      }
      if (!canDealerHit(player.hand)) {
        throw new GameRuleError('INVALID_ACTION', 'Bài nhà cái đã quắc, hãy xét bài để kết thúc ván.');
      }
      const draw = drawCard(state.deck);
      const newHand = [...player.hand, draw.card];
      const players = updatePlayer(state.players, playerId, (p) => ({
        ...p,
        hand: newHand
      }));
      // Keep the turn on dealer even after bust/5 cards so they can flip their card
      // and explicitly press CHECK_ALL / CHECK_PLAYER.
      return {
        ...state,
        deck: draw.remainingDeck,
        players,
        turnActionCount: state.turnActionCount + 1
      };
    }

    if (action.type === 'CHECK_PLAYER') {
      if (!canDealerCheck(player.hand)) {
        throw new GameRuleError(
          'MUST_HIT_UNDER_MIN',
          `Nhà cái dưới ${DEALER_MIN_CHECK} điểm bắt buộc phải rút trước khi xét bài.`
        );
      }
      if (action.targetPlayerId === state.dealerId) {
        throw new GameRuleError('INVALID_TARGET', 'Nhà cái không thể tự xét chính mình.');
      }
      const target = getPlayerById(state, action.targetPlayerId);
      if (!target.alive) {
        throw new GameRuleError('INVALID_TARGET', 'Không thể xét người chơi đã bị loại.');
      }
      if (target.settled) {
        throw new GameRuleError('TARGET_ALREADY_SETTLED', 'Người chơi này đã được xét bài.');
      }

      const result = buildPairResult(target, player, 'DEALER_CHECK');
      let players = updatePlayer(state.players, target.id, (p) => ({
        ...p,
        cardsRevealed: true,
        settled: true,
        turnDone: true
      }));
      const dealerRevealedCardCount = Math.max(state.dealerRevealedCardCount, player.hand.length);
      const pairResults = [...state.pairResults, result];

      const stillUnsettled = players.some(
        (p) => p.id !== state.dealerId && p.alive && !p.settled
      );
      const nextState: GameState = {
        ...state,
        players,
        dealerRevealedCardCount,
        pairResults,
        turnActionCount: state.turnActionCount + 1
      };

      if (!stillUnsettled) {
        players = updatePlayer(players, playerId, (p) => ({
          ...p,
          cardsRevealed: true,
          turnDone: true,
          settled: true
        }));
        return enterPenaltyOrRoundEnd({
          ...nextState,
          players
        });
      }

      return nextState;
    }

    if (action.type === 'FOLD_PLAYER') {
      if (player.hand.length > 2) {
        throw new GameRuleError(
          'INVALID_ACTION',
          'Nhà cái đã rút bài nên không thể bỏ kèo nữa.'
        );
      }
      if (!action.targetPlayerId || action.targetPlayerId === state.dealerId) {
        throw new GameRuleError('INVALID_TARGET', 'Nhà cái không thể tự bỏ kèo chính mình.');
      }
      const target = getPlayerById(state, action.targetPlayerId);
      if (!target.alive) {
        throw new GameRuleError('INVALID_TARGET', 'Không thể bỏ kèo người chơi đã bị loại.');
      }
      if (target.settled) {
        throw new GameRuleError('TARGET_ALREADY_SETTLED', 'Người chơi này đã được xử lý rồi.');
      }
      if (target.stakes <= 1) {
        throw new GameRuleError(
          'INVALID_ACTION',
          'Chỉ có thể bỏ kèo với người chơi đã tố thêm đạn.'
        );
      }

      // Dealer concedes the pair at base weight (1 shot) and does NOT see the raising player's cards!
      const result: PairResult = {
        playerId: target.id,
        outcome: 'PLAYER_WIN',
        stakes: 1,
        playerHand: null,
        dealerHand: null,
        playerEval: null,
        dealerEval: null,
        settledBy: 'DEALER_FOLD'
      };
      let players = updatePlayer(state.players, target.id, (p) => ({
        ...p,
        cardsRevealed: false,
        settled: true,
        turnDone: true
      }));
      const pairResults = [...state.pairResults, result];

      const stillUnsettled = players.some(
        (p) => p.id !== state.dealerId && p.alive && !p.settled
      );
      const nextState: GameState = {
        ...state,
        players,
        pairResults,
        turnActionCount: state.turnActionCount + 1
      };

      if (!stillUnsettled) {
        const revealedAny = pairResults.some(
          (r) => r.settledBy === 'DEALER_CHECK' || r.settledBy === 'DEALER_AUTO'
        );
        players = updatePlayer(players, playerId, (p) => ({
          ...p,
          cardsRevealed: revealedAny,
          turnDone: true,
          settled: true
        }));
        return enterPenaltyOrRoundEnd({
          ...nextState,
          players,
          dealerRevealedCardCount: revealedAny
            ? Math.max(state.dealerRevealedCardCount, player.hand.length)
            : state.dealerRevealedCardCount
        });
      }

      return nextState;
    }

    if (action.type === 'CHECK_ALL') {
      if (!canDealerCheck(player.hand)) {
        throw new GameRuleError(
          'MUST_HIT_UNDER_MIN',
          `Nhà cái dưới ${DEALER_MIN_CHECK} điểm bắt buộc phải rút trước khi xét bài.`
        );
      }
      return settleAllRemaining(
        {
          ...state,
          turnActionCount: state.turnActionCount + 1
        },
        'DEALER_CHECK'
      );
    }

    if (action.type === 'RAISE_STAKES') {
      if (!action.targetPlayerId || action.targetPlayerId === state.dealerId) {
        throw new GameRuleError('INVALID_TARGET', 'Chọn một nhà con hợp lệ để tố thêm đạn.');
      }
      const target = getPlayerById(state, action.targetPlayerId);
      if (!target.alive) {
        throw new GameRuleError('INVALID_TARGET', 'Không thể tố người chơi đã bị loại.');
      }
      if (target.settled) {
        throw new GameRuleError('TARGET_ALREADY_SETTLED', 'Người chơi này đã được xét bài.');
      }
      if (target.stakes >= MAX_PAIR_STAKES) {
        throw new GameRuleError(
          'INVALID_ACTION',
          `Cặp này đã đạt mức tố tối đa ${MAX_PAIR_STAKES} phát.`
        );
      }
      const players = updatePlayer(state.players, target.id, (p) => ({
        ...p,
        stakes: p.stakes + 1
      }));
      return {
        ...state,
        players,
        turnActionCount: state.turnActionCount + 1
      };
    }

    throw new GameRuleError('INVALID_ACTION', 'Hành động không hợp lệ trong lượt nhà cái.');
  }

  if (state.phase === 'PENALTY') {
    if (action.type !== 'PULL_TRIGGER') {
      throw new GameRuleError('INVALID_ACTION', 'Trong giai đoạn phạt chỉ được bóp cò.');
    }
    const expectedPlayerId = state.penaltyQueue[state.currentPenaltyIndex];
    if (expectedPlayerId !== playerId || state.currentTurnPlayerId !== playerId) {
      throw new GameRuleError('NOT_YOUR_TURN', 'Chưa đến lượt bóp cò của bạn.');
    }

    const pull = pullTrigger(player.revolver);
    const record: PenaltyRecord = {
      playerId,
      fired: pull.fired,
      chambersFired: pull.revolver.chambersFired,
      chambersTotal: pull.revolver.chambersTotal
    };

    const players = updatePlayer(state.players, playerId, (p) => ({
      ...p,
      revolver: pull.revolver,
      alive: pull.fired ? false : p.alive,
      eliminatedAtRound: pull.fired ? state.roundNumber : p.eliminatedAtRound
    }));

    const roundPenalties = [...state.roundPenalties, record];
    const nextBase: GameState = {
      ...state,
      players,
      roundPenalties,
      turnActionCount: state.turnActionCount + 1
    };

    const alive = getAlivePlayers(players);
    if (alive.length <= 1) {
      const summary = buildRoundSummary(nextBase);
      return {
        ...nextBase,
        phase: 'MATCH_END',
        currentTurnPlayerId: null,
        winnerId: alive[0]?.id ?? null,
        currentPenaltyIndex: state.penaltyQueue.length,
        roundHistory: [...state.roundHistory, summary]
      };
    }

    // Advance to the next alive player in the penalty queue.
    let nextIndex = state.currentPenaltyIndex + 1;
    while (nextIndex < state.penaltyQueue.length) {
      const candidateId = state.penaltyQueue[nextIndex];
      const candidate = players.find((p) => p.id === candidateId);
      if (candidate && candidate.alive) {
        return {
          ...nextBase,
          currentPenaltyIndex: nextIndex,
          currentTurnPlayerId: candidate.id
        };
      }
      nextIndex += 1;
    }

    const summary = buildRoundSummary(nextBase);
    return {
      ...nextBase,
      phase: 'ROUND_END',
      currentPenaltyIndex: state.penaltyQueue.length,
      currentTurnPlayerId: null,
      roundHistory: [...state.roundHistory, summary]
    };
  }

  throw new GameRuleError('INVALID_PHASE', `Không thể thực hiện hành động ở giai đoạn ${state.phase}.`);
}

/**
 * Resolves a turn timeout according to the agreed rules:
 * - PLAYER_TURN: hit continuously while < 16 and not auto-stopped; then stand.
 * - DEALER_TURN: hit continuously while < 15 and not auto-stopped; then CHECK_ALL.
 * - PENALTY: pull trigger for current queued player.
 */
export function handleTurnTimeout(state: GameState): GameState {
  if (state.phase === 'PLAYER_TURN' && state.currentTurnPlayerId) {
    const activeId = state.currentTurnPlayerId;
    let next = state;
    while (next.phase === 'PLAYER_TURN' && next.currentTurnPlayerId === activeId) {
      const player = getPlayerById(next, activeId);
      if (canPlayerStand(player.hand) || !canPlayerHit(player.hand)) {
        next = applyAction(next, activeId, { type: 'STAND' });
        break;
      }
      next = applyAction(next, activeId, { type: 'HIT' });
    }
    return next;
  }

  if (state.phase === 'DEALER_TURN' && state.currentTurnPlayerId) {
    const dealerId = state.currentTurnPlayerId;
    let next = state;
    while (next.phase === 'DEALER_TURN' && next.currentTurnPlayerId === dealerId) {
      const dealer = getPlayerById(next, dealerId);
      if (canDealerCheck(dealer.hand) || !canDealerHit(dealer.hand)) {
        next = applyAction(next, dealerId, { type: 'CHECK_ALL' });
        break;
      }
      next = applyAction(next, dealerId, { type: 'HIT' });
    }
    return next;
  }

  if (state.phase === 'PENALTY' && state.currentTurnPlayerId) {
    return applyAction(state, state.currentTurnPlayerId, { type: 'PULL_TRIGGER' });
  }

  return state;
}

/**
 * Eliminates a player (e.g., after >60s disconnect timeout) and keeps the game progressing
 * without deadlocks. Ends the match immediately if <= 1 alive player remains.
 */
export function eliminatePlayer(state: GameState, playerId: string): GameState {
  if (state.phase === 'LOBBY' || state.phase === 'MATCH_END') {
    throw new GameRuleError(
      'INVALID_PHASE',
      'Chỉ có thể loại người chơi trong khi trận đấu đang diễn ra.'
    );
  }

  const target = getPlayerById(state, playerId);
  if (!target.alive) {
    return state;
  }

  const playersAfterElim = updatePlayer(state.players, playerId, (p) => ({
    ...p,
    alive: false,
    cardsRevealed: true,
    turnDone: true,
    settled: true,
    eliminatedAtRound: state.roundNumber
  }));

  const aliveAfter = getAlivePlayers(playersAfterElim);
  if (aliveAfter.length <= 1) {
    const endBase: GameState = {
      ...state,
      players: playersAfterElim,
      currentTurnPlayerId: null
    };
    const shouldAppendSummary = state.phase !== 'ROUND_END';
    const roundHistory = shouldAppendSummary
      ? [...state.roundHistory, buildRoundSummary(endBase)]
      : state.roundHistory;
    return {
      ...endBase,
      phase: 'MATCH_END',
      winnerId: aliveAfter[0]?.id ?? null,
      currentPenaltyIndex: state.penaltyQueue.length,
      roundHistory
    };
  }

  if (state.phase === 'ROUND_END') {
    return {
      ...state,
      players: playersAfterElim
    };
  }

  if (state.phase === 'PLAYER_TURN') {
    const dealer = state.dealerId ? getPlayerById(state, state.dealerId) : null;
    const alreadyPaired = state.pairResults.some((r) => r.playerId === playerId);
    const pairResults =
      dealer && target.id !== state.dealerId && !alreadyPaired
        ? [
            ...state.pairResults,
            {
              playerId: target.id,
              outcome: 'DRAW' as const,
              stakes: target.stakes,
              playerHand: target.hand.slice(),
              dealerHand: null,
              playerEval: evaluateHand(target.hand),
              dealerEval: null,
              settledBy: 'DISCONNECT_FORFEIT' as const
            }
          ]
        : state.pairResults;

    const updated: GameState = {
      ...state,
      players: playersAfterElim,
      pairResults
    };

    if (target.id === state.dealerId) {
      // Dealer disconnected during player turns -> settle remaining alive players as DRAW.
      const unsettled = getPlayersClockwiseAfter(playersAfterElim, state.dealerSeatIndex ?? 0).filter(
        (p) => p.alive && !p.settled
      );
      let nextPlayers = playersAfterElim;
      const drawResults = pairResults.slice();
      for (const p of unsettled) {
        drawResults.push({
          playerId: p.id,
          outcome: 'DRAW',
          stakes: p.stakes,
          playerHand: p.hand.slice(),
          dealerHand: target.hand.slice(),
          playerEval: evaluateHand(p.hand),
          dealerEval: evaluateHand(target.hand),
          settledBy: 'DISCONNECT_FORFEIT'
        });
        nextPlayers = updatePlayer(nextPlayers, p.id, (pl) => ({
          ...pl,
          cardsRevealed: true,
          turnDone: true,
          settled: true
        }));
      }
      return enterPenaltyOrRoundEnd({
        ...updated,
        players: nextPlayers,
        pairResults: drawResults,
        dealerRevealedCardCount: target.hand.length
      });
    }

    if (state.currentTurnPlayerId === playerId) {
      return advanceAfterPlayerTurn(updated);
    }
    return updated;
  }

  if (state.phase === 'DEALER_TURN') {
    if (target.id === state.dealerId) {
      const unsettled = getPlayersClockwiseAfter(
        playersAfterElim,
        state.dealerSeatIndex ?? 0
      ).filter((p) => p.alive && !p.settled);
      let nextPlayers = playersAfterElim;
      const pairResults = state.pairResults.slice();
      for (const p of unsettled) {
        pairResults.push({
          playerId: p.id,
          outcome: 'DRAW',
          stakes: p.stakes,
          playerHand: p.hand.slice(),
          dealerHand: target.hand.slice(),
          playerEval: evaluateHand(p.hand),
          dealerEval: evaluateHand(target.hand),
          settledBy: 'DISCONNECT_FORFEIT'
        });
        nextPlayers = updatePlayer(nextPlayers, p.id, (pl) => ({
          ...pl,
          cardsRevealed: true,
          turnDone: true,
          settled: true
        }));
      }
      return enterPenaltyOrRoundEnd({
        ...state,
        players: nextPlayers,
        pairResults,
        dealerRevealedCardCount: target.hand.length
      });
    }

    const dealer = state.dealerId ? getPlayerById(state, state.dealerId) : null;
    const alreadyPaired = state.pairResults.some((r) => r.playerId === playerId);
    const pairResults =
      dealer && !alreadyPaired
        ? [
            ...state.pairResults,
            {
              playerId: target.id,
              outcome: 'DRAW' as const,
              stakes: target.stakes,
              playerHand: target.hand.slice(),
              dealerHand: null,
              playerEval: evaluateHand(target.hand),
              dealerEval: null,
              settledBy: 'DISCONNECT_FORFEIT' as const
            }
          ]
        : state.pairResults;

    const anyUnsettled = playersAfterElim.some(
      (p) => p.id !== state.dealerId && p.alive && !p.settled
    );
    const nextState: GameState = {
      ...state,
      players: playersAfterElim,
      pairResults
    };
    if (!anyUnsettled && state.dealerId) {
      const d = getPlayerById(nextState, state.dealerId);
      const revealedPlayers = updatePlayer(playersAfterElim, state.dealerId, (p) => ({
        ...p,
        cardsRevealed: true,
        turnDone: true,
        settled: true
      }));
      return enterPenaltyOrRoundEnd({
        ...nextState,
        players: revealedPlayers,
        dealerRevealedCardCount: d.hand.length
      });
    }
    return nextState;
  }

  // PENALTY phase
  const remainingQueue = state.penaltyQueue.filter((id, idx) => {
    if (idx < state.currentPenaltyIndex) {
      return true;
    }
    return id !== playerId;
  });

  if (state.currentTurnPlayerId === playerId) {
    let nextIndex = state.currentPenaltyIndex;
    while (nextIndex < remainingQueue.length) {
      const candidateId = remainingQueue[nextIndex];
      const candidate = playersAfterElim.find((p) => p.id === candidateId);
      if (candidate && candidate.alive) {
        return {
          ...state,
          players: playersAfterElim,
          penaltyQueue: remainingQueue,
          currentPenaltyIndex: nextIndex,
          currentTurnPlayerId: candidate.id
        };
      }
      nextIndex += 1;
    }
    const doneBase: GameState = {
      ...state,
      players: playersAfterElim,
      penaltyQueue: remainingQueue,
      currentPenaltyIndex: remainingQueue.length,
      currentTurnPlayerId: null
    };
    return {
      ...doneBase,
      phase: 'ROUND_END',
      roundHistory: [...state.roundHistory, buildRoundSummary(doneBase)]
    };
  }

  return {
    ...state,
    players: playersAfterElim,
    penaltyQueue: remainingQueue
  };
}

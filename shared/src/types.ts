export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

export type Rank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K';

export interface Card {
  readonly suit: Suit;
  readonly rank: Rank;
}

/** Random number generator returning a number in [0, 1). */
export type Rng = () => number;

export type HandCategory = 'XI_BANG' | 'XI_DACH' | 'NGU_LINH' | 'NORMAL' | 'BUST';

export interface HandEvaluation {
  readonly category: HandCategory;
  readonly score: number;
  readonly cardCount: number;
}

export type PairOutcome = 'PLAYER_WIN' | 'DEALER_WIN' | 'DRAW';

export type PairSettledBy =
  | 'NATURAL'
  | 'DEALER_CHECK'
  | 'DEALER_AUTO'
  | 'DEALER_FOLD'
  | 'DISCONNECT_FORFEIT';

export interface RevolverState {
  readonly bulletPosition: number;
  readonly chambersFired: number;
  readonly chambersTotal: number;
  readonly exploded: boolean;
}

export interface PublicRevolverState {
  readonly chambersFired: number;
  readonly chambersTotal: number;
  readonly exploded: boolean;
}

export interface PairResult {
  readonly playerId: string;
  readonly outcome: PairOutcome;
  readonly stakes: number;
  readonly playerHand: readonly Card[] | null;
  readonly dealerHand: readonly Card[] | null;
  readonly playerEval: HandEvaluation | null;
  readonly dealerEval: HandEvaluation | null;
  readonly settledBy: PairSettledBy;
}

export interface PenaltyRecord {
  readonly playerId: string;
  readonly fired: boolean;
  readonly chambersFired: number;
  readonly chambersTotal: number;
}

export interface RoundSummary {
  readonly roundNumber: number;
  readonly dealerId: string;
  readonly pairResults: readonly PairResult[];
  readonly penalties: readonly PenaltyRecord[];
  readonly eliminatedIds: readonly string[];
}

export type RoundPhase =
  | 'LOBBY'
  | 'PLAYER_TURN'
  | 'DEALER_TURN'
  | 'PENALTY'
  | 'ROUND_END'
  | 'MATCH_END';

export interface PlayerInit {
  readonly id: string;
  readonly name: string;
  readonly characterId: string;
}

export interface PlayerGameState {
  readonly id: string;
  readonly name: string;
  readonly characterId: string;
  readonly seatIndex: number;
  readonly alive: boolean;
  readonly hand: readonly Card[];
  readonly cardsRevealed: boolean;
  readonly turnDone: boolean;
  readonly settled: boolean;
  readonly stakes: number;
  readonly revolver: RevolverState;
  readonly eliminatedAtRound: number | null;
}

export interface GameState {
  readonly phase: RoundPhase;
  readonly roundNumber: number;
  readonly dealerId: string | null;
  readonly dealerSeatIndex: number | null;
  readonly currentTurnPlayerId: string | null;
  readonly turnActionCount: number;
  readonly deck: readonly Card[];
  readonly dealerRevealedCardCount: number;
  readonly players: readonly PlayerGameState[];
  readonly pairResults: readonly PairResult[];
  readonly penaltyQueue: readonly string[];
  readonly currentPenaltyIndex: number;
  readonly roundPenalties: readonly PenaltyRecord[];
  readonly roundHistory: readonly RoundSummary[];
  readonly winnerId: string | null;
}

export interface SanitizedPlayerState {
  readonly id: string;
  readonly name: string;
  readonly characterId: string;
  readonly seatIndex: number;
  readonly alive: boolean;
  readonly hand: readonly (Card | null)[];
  readonly cardCount: number;
  readonly evaluation: HandEvaluation | null;
  readonly cardsRevealed: boolean;
  readonly turnDone: boolean;
  readonly settled: boolean;
  readonly stakes: number;
  readonly revolver: PublicRevolverState;
  readonly eliminatedAtRound: number | null;
}

export interface SanitizedGameState {
  readonly phase: RoundPhase;
  readonly roundNumber: number;
  readonly dealerId: string | null;
  readonly dealerSeatIndex: number | null;
  readonly currentTurnPlayerId: string | null;
  readonly turnActionCount: number;
  readonly deckCount: number;
  readonly dealerRevealedCardCount: number;
  readonly players: readonly SanitizedPlayerState[];
  readonly pairResults: readonly PairResult[];
  readonly penaltyQueue: readonly string[];
  readonly currentPenaltyIndex: number;
  readonly roundPenalties: readonly PenaltyRecord[];
  readonly roundHistory: readonly RoundSummary[];
  readonly winnerId: string | null;
}

export type GameAction =
  | { readonly type: 'HIT' }
  | { readonly type: 'STAND' }
  | { readonly type: 'RAISE_STAKES'; readonly targetPlayerId?: string }
  | { readonly type: 'FOLD_PLAYER'; readonly targetPlayerId: string }
  | { readonly type: 'CHECK_PLAYER'; readonly targetPlayerId: string }
  | { readonly type: 'CHECK_ALL' }
  | { readonly type: 'PULL_TRIGGER' };

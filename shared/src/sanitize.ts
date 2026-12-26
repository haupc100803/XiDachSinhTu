import { evaluateHand } from './hand.js';
import { toPublicRevolver } from './revolver.js';
import type {
  Card,
  GameState,
  PlayerGameState,
  SanitizedGameState,
  SanitizedPlayerState
} from './types.js';

function sanitizePlayerHand(
  player: PlayerGameState,
  state: GameState,
  viewerId: string | null
): { hand: readonly (Card | null)[]; evaluation: ReturnType<typeof evaluateHand> | null } {
  const isViewer = viewerId !== null && player.id === viewerId;
  const isDealer = player.id === state.dealerId;
  const allVisible = isViewer || player.cardsRevealed;

  if (allVisible) {
    return {
      hand: player.hand.slice(),
      evaluation: player.hand.length > 0 ? evaluateHand(player.hand) : null
    };
  }

  if (isDealer && state.dealerRevealedCardCount > 0) {
    const visibleCount = Math.min(state.dealerRevealedCardCount, player.hand.length);
    const masked: (Card | null)[] = player.hand.map((card, idx) =>
      idx < visibleCount ? card : null
    );
    const fullyVisible = visibleCount === player.hand.length;
    return {
      hand: masked,
      evaluation: fullyVisible && player.hand.length > 0 ? evaluateHand(player.hand) : null
    };
  }

  return {
    hand: player.hand.map(() => null),
    evaluation: null
  };
}

/**
 * Strips all secret information before sending game state to a specific client:
 * - Removes `deck` (exposes only `deckCount`)
 * - Removes `revolver.bulletPosition` for ALL players (including viewer)
 * - Masks unrevealed opponent cards as `null`
 * - Respects `dealerRevealedCardCount` for partially revealed dealer hands
 */
export function sanitizeStateForPlayer(
  state: GameState,
  viewerId: string | null
): SanitizedGameState {
  const players: SanitizedPlayerState[] = state.players.map((player) => {
    const { hand, evaluation } = sanitizePlayerHand(player, state, viewerId);
    return {
      id: player.id,
      name: player.name,
      characterId: player.characterId,
      seatIndex: player.seatIndex,
      alive: player.alive,
      hand,
      cardCount: player.hand.length,
      evaluation,
      cardsRevealed: player.cardsRevealed,
      turnDone: player.turnDone,
      settled: player.settled,
      stakes: player.stakes,
      revolver: toPublicRevolver(player.revolver),
      eliminatedAtRound: player.eliminatedAtRound
    };
  });

  const dealer = state.dealerId ? state.players.find((p) => p.id === state.dealerId) : undefined;
  const canSeeFullDealerHistory =
    dealer === undefined || viewerId === dealer.id || dealer.cardsRevealed;

  const pairResults = state.pairResults.map((result) => {
    if (
      result.dealerHand !== null &&
      !canSeeFullDealerHistory &&
      result.dealerHand.length > state.dealerRevealedCardCount
    ) {
      return {
        ...result,
        dealerHand: null,
        dealerEval: null
      };
    }
    return result;
  });

  return {
    phase: state.phase,
    roundNumber: state.roundNumber,
    dealerId: state.dealerId,
    dealerSeatIndex: state.dealerSeatIndex,
    currentTurnPlayerId: state.currentTurnPlayerId,
    turnActionCount: state.turnActionCount,
    deckCount: state.deck.length,
    dealerRevealedCardCount: state.dealerRevealedCardCount,
    players,
    pairResults,
    penaltyQueue: state.penaltyQueue.slice(),
    currentPenaltyIndex: state.currentPenaltyIndex,
    roundPenalties: state.roundPenalties.slice(),
    roundHistory: state.roundHistory.slice(),
    winnerId: state.winnerId
  };
}

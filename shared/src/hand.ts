import {
  BLACKJACK_LIMIT,
  DEALER_MIN_CHECK,
  HAND_CATEGORY_RANK,
  MAX_HAND_SIZE,
  PLAYER_MIN_STAND
} from './constants.js';
import type { Card, HandEvaluation, PairOutcome } from './types.js';

function getNonAceValue(card: Card): number {
  if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') {
    return 10;
  }
  return Number(card.rank);
}

/**
 * Evaluates a Vietnamese Xi Dach hand according to the agreed rules:
 * - 2-10 face value, J/Q/K = 10
 * - 2-card hand: A = 10 or 11 (A+A = XI_BANG, A+10/J/Q/K = XI_DACH)
 * - 3-card hand: each A independently = 1 or 10
 * - 4-5-card hand: A = 1
 * - 5-card hand <= 21: NGU_LINH
 * - > 21: BUST
 */
export function evaluateHand(cards: readonly Card[]): HandEvaluation {
  const cardCount = cards.length;
  if (cardCount === 0) {
    return { category: 'NORMAL', score: 0, cardCount: 0 };
  }

  let aceCount = 0;
  let nonAceSum = 0;
  for (const card of cards) {
    if (card.rank === 'A') {
      aceCount += 1;
    } else {
      nonAceSum += getNonAceValue(card);
    }
  }

  if (cardCount === 2) {
    if (aceCount === 2) {
      return { category: 'XI_BANG', score: BLACKJACK_LIMIT, cardCount };
    }
    if (aceCount === 1 && nonAceSum === 10) {
      return { category: 'XI_DACH', score: BLACKJACK_LIMIT, cardCount };
    }
    if (aceCount === 1) {
      const score11 = nonAceSum + 11;
      const score10 = nonAceSum + 10;
      const best = score11 <= BLACKJACK_LIMIT ? score11 : score10;
      return {
        category: best > BLACKJACK_LIMIT ? 'BUST' : 'NORMAL',
        score: best,
        cardCount
      };
    }
    return {
      category: nonAceSum > BLACKJACK_LIMIT ? 'BUST' : 'NORMAL',
      score: nonAceSum,
      cardCount
    };
  }

  if (cardCount === 3 && aceCount > 0) {
    let bestValid: number | null = null;
    let minSum = Number.POSITIVE_INFINITY;

    for (let tensCount = 0; tensCount <= aceCount; tensCount += 1) {
      const onesCount = aceCount - tensCount;
      const sum = nonAceSum + tensCount * 10 + onesCount;
      if (sum < minSum) {
        minSum = sum;
      }
      if (sum <= BLACKJACK_LIMIT && (bestValid === null || sum > bestValid)) {
        bestValid = sum;
      }
    }

    if (bestValid !== null) {
      return { category: 'NORMAL', score: bestValid, cardCount };
    }
    return { category: 'BUST', score: minSum, cardCount };
  }

  // 1-card edge case or 4-5-card hand (A = 1 for 4-5 cards; A = 11 for 1 card)
  const total = cardCount === 1 && aceCount === 1 ? 11 : nonAceSum + aceCount;

  if (total > BLACKJACK_LIMIT) {
    return { category: 'BUST', score: total, cardCount };
  }

  if (cardCount === MAX_HAND_SIZE) {
    return { category: 'NGU_LINH', score: total, cardCount };
  }

  return { category: 'NORMAL', score: total, cardCount };
}

export function isNatural(cards: readonly Card[]): boolean {
  const { category } = evaluateHand(cards);
  return category === 'XI_BANG' || category === 'XI_DACH';
}

export function canPlayerStand(cards: readonly Card[]): boolean {
  const evalResult = evaluateHand(cards);
  return evalResult.score >= PLAYER_MIN_STAND || evalResult.category === 'NGU_LINH' || evalResult.category === 'BUST';
}

export function canDealerCheck(cards: readonly Card[]): boolean {
  const evalResult = evaluateHand(cards);
  return evalResult.score >= DEALER_MIN_CHECK || evalResult.category === 'NGU_LINH' || evalResult.category === 'BUST';
}

/** Whether a player can draw another card (not busted, not 21, and < 5 cards). */
export function canPlayerHit(cards: readonly Card[]): boolean {
  const evalResult = evaluateHand(cards);
  return (
    cards.length < MAX_HAND_SIZE &&
    evalResult.category !== 'BUST' &&
    evalResult.category !== 'NGU_LINH' &&
    evalResult.score < BLACKJACK_LIMIT
  );
}

/** Whether the dealer can draw another card (not busted and < 5 cards). */
export function canDealerHit(cards: readonly Card[]): boolean {
  const evalResult = evaluateHand(cards);
  return cards.length < MAX_HAND_SIZE && evalResult.category !== 'BUST';
}

/** Player turn stop conditions (BUST, exact 21, or reaching 5 cards). */
export function isPlayerHandAutoStop(cards: readonly Card[]): boolean {
  return !canPlayerHit(cards);
}

/** Dealer turn stop conditions (BUST or reaching 5 cards). */
export function isDealerHandAutoStop(cards: readonly Card[]): boolean {
  return !canDealerHit(cards);
}

/**
 * Compares a non-dealer hand against the dealer hand.
 * Ranking: XI_BANG > XI_DACH > NGU_LINH > NORMAL (21 > 20 > ...) > BUST.
 * - Both BUST => DRAW
 * - Same NGU_LINH => lower sum wins
 * - Same NORMAL => higher sum wins
 * - Same XI_BANG or XI_DACH => DRAW
 */
export function compareHands(
  playerCards: readonly Card[],
  dealerCards: readonly Card[]
): PairOutcome {
  const playerEval = evaluateHand(playerCards);
  const dealerEval = evaluateHand(dealerCards);

  if (playerEval.category === 'BUST' && dealerEval.category === 'BUST') {
    return 'DRAW';
  }
  if (playerEval.category === 'BUST') {
    return 'DEALER_WIN';
  }
  if (dealerEval.category === 'BUST') {
    return 'PLAYER_WIN';
  }

  const playerRank = HAND_CATEGORY_RANK[playerEval.category];
  const dealerRank = HAND_CATEGORY_RANK[dealerEval.category];

  if (playerRank > dealerRank) {
    return 'PLAYER_WIN';
  }
  if (playerRank < dealerRank) {
    return 'DEALER_WIN';
  }

  if (playerEval.category === 'XI_BANG' || playerEval.category === 'XI_DACH') {
    return 'DRAW';
  }

  if (playerEval.category === 'NGU_LINH') {
    if (playerEval.score < dealerEval.score) {
      return 'PLAYER_WIN';
    }
    if (playerEval.score > dealerEval.score) {
      return 'DEALER_WIN';
    }
    return 'DRAW';
  }

  if (playerEval.score > dealerEval.score) {
    return 'PLAYER_WIN';
  }
  if (playerEval.score < dealerEval.score) {
    return 'DEALER_WIN';
  }
  return 'DRAW';
}

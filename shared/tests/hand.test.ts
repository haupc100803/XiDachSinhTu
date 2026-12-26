import { describe, expect, it } from 'vitest';
import {
  canDealerCheck,
  canPlayerStand,
  compareHands,
  evaluateHand,
  isDealerHandAutoStop,
  isNatural,
  isPlayerHandAutoStop,
  type Card,
  type Rank,
  type Suit
} from '../src/index.js';

function c(rank: Rank, suit: Suit = 'spades'): Card {
  return { rank, suit };
}

describe('evaluateHand', () => {
  it('scores numeric and face cards correctly', () => {
    expect(evaluateHand([c('2'), c('9')])).toEqual({
      category: 'NORMAL',
      score: 11,
      cardCount: 2
    });
    expect(evaluateHand([c('J'), c('Q')])).toEqual({
      category: 'NORMAL',
      score: 20,
      cardCount: 2
    });
    expect(evaluateHand([c('K'), c('7')])).toEqual({
      category: 'NORMAL',
      score: 17,
      cardCount: 2
    });
  });

  it('evaluates 2-card Ace hands and naturals', () => {
    expect(evaluateHand([c('A', 'spades'), c('A', 'hearts')])).toEqual({
      category: 'XI_BANG',
      score: 21,
      cardCount: 2
    });
    expect(isNatural([c('A'), c('A', 'hearts')])).toBe(true);

    for (const tenCard of ['10', 'J', 'Q', 'K'] as const) {
      expect(evaluateHand([c('A'), c(tenCard)])).toEqual({
        category: 'XI_DACH',
        score: 21,
        cardCount: 2
      });
      expect(isNatural([c('A'), c(tenCard)])).toBe(true);
    }

    expect(evaluateHand([c('A'), c('5')])).toEqual({
      category: 'NORMAL',
      score: 16,
      cardCount: 2
    });
    expect(evaluateHand([c('A'), c('9')])).toEqual({
      category: 'NORMAL',
      score: 20,
      cardCount: 2
    });
    expect(evaluateHand([c('A'), c('4')])).toEqual({
      category: 'NORMAL',
      score: 15,
      cardCount: 2
    });
    expect(isNatural([c('A'), c('9')])).toBe(false);
  });

  it('evaluates 3-card Aces independently as 1 or 10', () => {
    expect(evaluateHand([c('A'), c('5'), c('6')])).toEqual({
      category: 'NORMAL',
      score: 21,
      cardCount: 3
    });
    expect(evaluateHand([c('A'), c('A', 'hearts'), c('9')])).toEqual({
      category: 'NORMAL',
      score: 20,
      cardCount: 3
    });
    expect(evaluateHand([c('A'), c('A', 'hearts'), c('A', 'clubs')])).toEqual({
      category: 'NORMAL',
      score: 21,
      cardCount: 3
    });
    expect(evaluateHand([c('A'), c('9'), c('9')])).toEqual({
      category: 'NORMAL',
      score: 19,
      cardCount: 3
    });
    expect(evaluateHand([c('A'), c('10'), c('Q')])).toEqual({
      category: 'NORMAL',
      score: 21,
      cardCount: 3
    });
    expect(evaluateHand([c('10'), c('J'), c('5')])).toEqual({
      category: 'BUST',
      score: 25,
      cardCount: 3
    });
    expect(evaluateHand([c('A'), c('10'), c('2')])).toEqual({
      category: 'NORMAL',
      score: 13,
      cardCount: 3
    });
    expect(evaluateHand([c('A'), c('A', 'hearts'), c('10')])).toEqual({
      category: 'NORMAL',
      score: 21,
      cardCount: 3
    });
    expect(isNatural([c('A'), c('10'), c('K')])).toBe(false);
  });

  it('evaluates 4-card and 5-card hands with Ace always equal to 1', () => {
    expect(evaluateHand([c('A'), c('2'), c('3'), c('4')])).toEqual({
      category: 'NORMAL',
      score: 10,
      cardCount: 4
    });
    expect(evaluateHand([c('A'), c('5'), c('5'), c('10')])).toEqual({
      category: 'NORMAL',
      score: 21,
      cardCount: 4
    });
    expect(evaluateHand([c('A'), c('2'), c('3'), c('4'), c('5')])).toEqual({
      category: 'NGU_LINH',
      score: 15,
      cardCount: 5
    });
    expect(
      evaluateHand([c('A', 'spades'), c('A', 'hearts'), c('A', 'clubs'), c('A', 'diamonds'), c('2')])
    ).toEqual({
      category: 'NGU_LINH',
      score: 6,
      cardCount: 5
    });
    expect(evaluateHand([c('A'), c('6'), c('6'), c('6'), c('3')])).toEqual({
      category: 'BUST',
      score: 22,
      cardCount: 5
    });
  });
});

describe('compareHands', () => {
  const xiBang = [c('A', 'spades'), c('A', 'hearts')];
  const xiDach = [c('A', 'spades'), c('K', 'hearts')];
  const nguLinh14 = [c('2'), c('2', 'hearts'), c('3'), c('3', 'hearts'), c('4')];
  const nguLinh18 = [c('3'), c('3', 'hearts'), c('4'), c('4', 'hearts'), c('4', 'clubs')];
  const normal21 = [c('7'), c('7', 'hearts'), c('7', 'clubs')];
  const normal18 = [c('10'), c('8')];
  const normal16 = [c('10'), c('6')];
  const bust24 = [c('10'), c('8'), c('6')];
  const bust28 = [c('10'), c('10', 'hearts'), c('8')];

  it('enforces strict category precedence', () => {
    expect(compareHands(xiBang, xiDach)).toBe('PLAYER_WIN');
    expect(compareHands(xiDach, xiBang)).toBe('DEALER_WIN');
    expect(compareHands(xiDach, nguLinh14)).toBe('PLAYER_WIN');
    expect(compareHands(nguLinh18, normal21)).toBe('PLAYER_WIN');
    expect(compareHands(normal16, bust24)).toBe('PLAYER_WIN');
    expect(compareHands(bust24, normal16)).toBe('DEALER_WIN');
  });

  it('breaks ties correctly for naturals, ngu linh, normal, and bust', () => {
    expect(compareHands(xiBang, [c('A', 'clubs'), c('A', 'diamonds')])).toBe('DRAW');
    expect(compareHands(xiDach, [c('A', 'clubs'), c('10', 'diamonds')])).toBe('DRAW');
    expect(compareHands(nguLinh14, nguLinh18)).toBe('PLAYER_WIN');
    expect(compareHands(nguLinh18, nguLinh14)).toBe('DEALER_WIN');
    expect(compareHands(nguLinh14, [c('A'), c('3'), c('3', 'hearts'), c('3', 'clubs'), c('4')])).toBe('DRAW');
    expect(compareHands(normal21, normal18)).toBe('PLAYER_WIN');
    expect(compareHands(normal16, normal18)).toBe('DEALER_WIN');
    expect(compareHands(normal18, [c('J'), c('8', 'hearts')])).toBe('DRAW');
    expect(compareHands(bust24, bust28)).toBe('DRAW');
  });
});

describe('eligibility helpers', () => {
  it('checks player stand (>= 16) and dealer check (>= 15)', () => {
    expect(canPlayerStand([c('10'), c('5')])).toBe(false);
    expect(canPlayerStand([c('10'), c('6')])).toBe(true);
    expect(canDealerCheck([c('10'), c('4')])).toBe(false);
    expect(canDealerCheck([c('10'), c('5')])).toBe(true);
  });

  it('checks auto-stop conditions for player and dealer', () => {
    expect(isPlayerHandAutoStop([c('10'), c('10', 'hearts')])).toBe(false);
    expect(isPlayerHandAutoStop([c('A'), c('5'), c('6')])).toBe(true);
    expect(isPlayerHandAutoStop([c('10'), c('10', 'hearts'), c('5')])).toBe(true);
    expect(isPlayerHandAutoStop([c('2'), c('3'), c('4'), c('5'), c('6')])).toBe(true);

    expect(isDealerHandAutoStop([c('A'), c('5'), c('6')])).toBe(false);
    expect(isDealerHandAutoStop([c('10'), c('10', 'hearts'), c('5')])).toBe(true);
    expect(isDealerHandAutoStop([c('2'), c('3'), c('4'), c('5'), c('6')])).toBe(true);
  });
});

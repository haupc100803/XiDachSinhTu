import {
  CHIBI_CHARACTERS,
  EMOTES,
  type HandEvaluation,
  type PairOutcome,
  type RoundPhase,
  type SanitizedPlayerState,
  type Suit
} from '@xidach/shared';

export function getSuitSymbol(suit: Suit): string {
  switch (suit) {
    case 'spades':
      return '♠';
    case 'hearts':
      return '♥';
    case 'diamonds':
      return '♦';
    case 'clubs':
      return '♣';
  }
}

export function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

export function formatEvaluation(evalResult: HandEvaluation | null): string {
  if (!evalResult || evalResult.cardCount === 0) {
    return '—';
  }
  switch (evalResult.category) {
    case 'XI_BANG':
      return 'Xì Bàng!';
    case 'XI_DACH':
      return 'Xì Dách!';
    case 'NGU_LINH':
      return `Ngũ Linh (${evalResult.score})`;
    case 'BUST':
      return `Quắc (${evalResult.score})`;
    case 'NORMAL':
      return `${evalResult.score} điểm`;
  }
}

export function formatOutcome(outcome: PairOutcome): {
  label: string;
  symbol: string;
  badgeClass: string;
} {
  switch (outcome) {
    case 'PLAYER_WIN':
      return { label: 'Thắng', symbol: '▲', badgeClass: 'badge-win' };
    case 'DEALER_WIN':
      return { label: 'Thua', symbol: '▼', badgeClass: 'badge-lose' };
    case 'DRAW':
      return { label: 'Hòa', symbol: '◆', badgeClass: 'badge-draw' };
  }
}

export function formatPhase(phase: RoundPhase): string {
  switch (phase) {
    case 'LOBBY':
      return 'Đang chờ';
    case 'PLAYER_TURN':
      return 'Lượt nhà con';
    case 'DEALER_TURN':
      return 'Lượt nhà cái';
    case 'PENALTY':
      return 'Cò quay sinh tử';
    case 'ROUND_END':
      return 'Tổng kết ván';
    case 'MATCH_END':
      return 'Trận kết thúc';
  }
}

export function getCharacterName(characterId: string): string {
  return CHIBI_CHARACTERS.find((c) => c.id === characterId)?.name ?? 'Bạn nhậu';
}

export function getEmoteSymbol(emoteId: string): string {
  return EMOTES.find((e) => e.id === emoteId)?.symbol ?? '🍻';
}

export interface TableOpponentGroups {
  readonly left: readonly SanitizedPlayerState[];
  readonly top: readonly SanitizedPlayerState[];
  readonly right: readonly SanitizedPlayerState[];
  readonly clockwise: readonly SanitizedPlayerState[];
}

/**
 * Arranges 1–9 opponents clockwise around the table starting from the player's
 * bottom seat: lower-left -> upper-left -> top (left-to-right) -> upper-right -> lower-right.
 */
export function groupOpponentsForTable(
  players: readonly SanitizedPlayerState[],
  selfId: string
): TableOpponentGroups {
  const sorted = players.slice().sort((a, b) => a.seatIndex - b.seatIndex);
  const selfIdx = sorted.findIndex((p) => p.id === selfId);
  const clockwise: SanitizedPlayerState[] = [];

  if (selfIdx === -1) {
    clockwise.push(...sorted);
  } else {
    for (let offset = 1; offset < sorted.length; offset += 1) {
      const p = sorted[(selfIdx + offset) % sorted.length];
      if (p) clockwise.push(p);
    }
  }

  const count = clockwise.length;
  if (count === 0) {
    return { left: [], top: [], right: [], clockwise };
  }
  if (count === 1) {
    return { left: [], top: clockwise, right: [], clockwise };
  }
  if (count === 2) {
    return { left: [clockwise[0]!], top: [], right: [clockwise[1]!], clockwise };
  }
  if (count <= 5) {
    // 1 on left, 1 on right, remaining (1..3) centered on top
    return {
      left: [clockwise[0]!],
      top: clockwise.slice(1, count - 1),
      right: [clockwise[count - 1]!],
      clockwise
    };
  }
  // 6..9 opponents: 2 on left (bottom-to-top clockwise), 2 on right (top-to-bottom clockwise),
  // remaining (2..5) along the top arc.
  return {
    left: [clockwise[1]!, clockwise[0]!],
    top: clockwise.slice(2, count - 2),
    right: clockwise.slice(count - 2),
    clockwise
  };
}

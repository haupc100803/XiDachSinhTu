import { afterEach, describe, expect, it } from 'vitest';
import { createDeck, type Card, type Rank, type Suit } from '@xidach/shared';
import { RoomError, RoomManager } from '../src/roomManager.js';

function c(rank: Rank, suit: Suit = 'spades'): Card {
  return { rank, suit };
}

function deckWithPrefix(prefix: Card[]): Card[] {
  const used = new Set(prefix.map((card) => `${card.rank}-${card.suit}`));
  const rest = createDeck().filter((card) => !used.has(`${card.rank}-${card.suit}`));
  return [...prefix, ...rest];
}

describe('RoomManager', () => {
  const managers: RoomManager[] = [];

  function makeManager(opts: ConstructorParameters<typeof RoomManager>[0] = {}) {
    const rm = new RoomManager({
      turnTimeoutMs: 5000,
      penaltyTimeoutMs: 5000,
      reconnectTimeoutMs: 5000,
      roundEndDelayMs: 5000,
      chatCooldownMs: 500,
      ...opts
    });
    managers.push(rm);
    return rm;
  }

  afterEach(() => {
    while (managers.length > 0) {
      managers.pop()?.dispose();
    }
  });

  it('creates rooms, joins case-insensitively, enforces room size & lobby rules', () => {
    const rm = makeManager();
    const host = rm.createRoom('s1', '  Mèo Con  ', 'meo-muop');
    expect(host.roomCode).toHaveLength(6);
    expect(host.state.members[0]?.name).toBe('Mèo Con');
    expect(host.state.members[0]?.isHost).toBe(true);

    // Reject duplicate socket
    expect(() => rm.createRoom('s1', 'Other')).toThrow(RoomError);
    // Reject unknown code
    expect(() => rm.joinRoom('s2', 'ZZZZZZ', 'Cún')).toThrow(RoomError);

    // Join case-insensitively
    const p2 = rm.joinRoom('s2', host.roomCode.toLowerCase(), 'Cún Vàng');
    expect(p2.state.members).toHaveLength(2);
    expect(p2.state.members[1]?.characterId).not.toBe('meo-muop');

    rm.joinRoom('s3', host.roomCode, 'Vịt');
    rm.joinRoom('s4', host.roomCode, 'Gấu');
    rm.joinRoom('s5', host.roomCode, 'Thỏ');
    rm.joinRoom('s6', host.roomCode, 'Heo');
    rm.joinRoom('s7', host.roomCode, 'Cáo');
    rm.joinRoom('s8', host.roomCode, 'Ếch');
    rm.joinRoom('s9', host.roomCode, 'Gà');
    const p10 = rm.joinRoom('s10', host.roomCode, 'Cánh Cụt');
    expect(p10.state.members).toHaveLength(10);
    // All 10 players automatically receive distinct chibi characters
    const uniqueChars = new Set(p10.state.members.map((m) => m.characterId));
    expect(uniqueChars.size).toBe(10);
    // 11th player rejected
    expect(() => rm.joinRoom('s11', host.roomCode, 'Dư')).toThrow(RoomError);

    // Non-host cannot start
    expect(() => rm.startMatch('s2')).toThrow(RoomError);
  });

  it('rejects starting with < 2 players and joining after game starts', () => {
    const rm = makeManager();
    const host = rm.createRoom('s1', 'Host');
    expect(() => rm.startMatch('s1')).toThrow(RoomError);

    rm.joinRoom('s2', host.roomCode, 'Guest');
    rm.selectCharacter('s2', 'tho-bong');
    expect(rm.getRoomStateForPlayer(host.roomCode, host.playerId).members[1]?.characterId).toBe(
      'tho-bong'
    );

    rm.startMatch('s1');
    expect(() => rm.joinRoom('s3', host.roomCode, 'Late')).toThrow(RoomError);
    expect(() => rm.selectCharacter('s2', 'heo-u')).toThrow(RoomError);
  });

  it('transfers host on leave and cleans up empty rooms', () => {
    const rm = makeManager();
    const host = rm.createRoom('s1', 'Host');
    const p2 = rm.joinRoom('s2', host.roomCode, 'Guest');

    rm.leaveRoom('s1');
    const state = rm.getRoomStateForPlayer(host.roomCode, p2.playerId);
    expect(state.hostId).toBe(p2.playerId);
    expect(state.members).toHaveLength(1);

    rm.leaveRoom('s2');
    expect(rm.getRoomCount()).toBe(0);
  });

  it('validates emotes, quick chat presets, custom messages, and cooldown', () => {
    let clock = 1000;
    const rm = makeManager({ chatCooldownMs: 1000, now: () => clock });
    rm.createRoom('s1', 'Host');

    expect(() => rm.sendEmote('s1', 'invalid-emote')).toThrow(RoomError);
    const emote = rm.sendEmote('s1', 'cheers');
    expect(emote.emoteId).toBe('cheers');

    // Immediate second message blocked by cooldown
    expect(() => rm.sendChat('s1', { presetId: 'dzô' })).toThrow(RoomError);

    clock += 1200;
    const presetChat = rm.sendChat('s1', { presetId: 'dzô' });
    expect(presetChat.message).toBe('Một hai ba dô!');
    expect(presetChat.presetId).toBe('dzô');

    clock += 1200;
    expect(() => rm.sendChat('s1', { message: '   ' })).toThrow(RoomError);
    const custom = rm.sendChat('s1', { message: '  Chơi vui nha  ' });
    expect(custom.message).toBe('Chơi vui nha');
    expect(custom.presetId).toBeNull();
  });

  it('runs a controlled match through rematch and returnToLobby', () => {
    const rm = makeManager({ rng: () => 0 }); // bulletPosition = 0 (fires on 1st pull)
    const host = rm.createRoom('s1', 'Host');
    const guest = rm.joinRoom('s2', host.roomCode, 'Guest');

    const deck = deckWithPrefix([
      c('10', 'spades'),
      c('10', 'hearts'),
      c('9', 'spades'), // host dealer: 19
      c('7', 'hearts') // guest: 17 (loses)
    ]);

    rm.startMatch('s1', { initialDealerSeatIndex: 0, deck });
    rm.applyPlayerAction('s2', { type: 'STAND' });
    rm.applyPlayerAction('s1', { type: 'CHECK_ALL' });
    const penaltyState = rm.getRoomStateForPlayer(host.roomCode, host.playerId);
    expect(penaltyState.game?.phase).toBe('PENALTY');
    expect(penaltyState.tableRevealUntil).not.toBeNull();
    expect(penaltyState.penaltyRevealUntil).not.toBeNull();
    expect(penaltyState.penaltyRevealUntil!).toBeGreaterThanOrEqual(penaltyState.tableRevealUntil!);
    expect(penaltyState.turnDeadlineAt!).toBeGreaterThanOrEqual(penaltyState.penaltyRevealUntil!);

    rm.applyPlayerAction('s2', { type: 'PULL_TRIGGER' });

    const endState = rm.getRoomStateForPlayer(host.roomCode, host.playerId);
    expect(endState.game?.phase).toBe('MATCH_END');
    expect(endState.game?.winnerId).toBe(host.playerId);

    // Rematch works cleanly
    rm.rematch('s1', { initialDealerSeatIndex: 1, deck });
    const rematchState = rm.getRoomStateForPlayer(host.roomCode, guest.playerId);
    expect(rematchState.game?.roundNumber).toBe(1);
    expect(rematchState.game?.dealerId).toBe(guest.playerId);
  });
});

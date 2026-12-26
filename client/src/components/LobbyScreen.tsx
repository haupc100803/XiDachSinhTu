import { useState } from 'react';
import {
  CHIBI_CHARACTERS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type ChatBroadcast,
  type EmoteBroadcast,
  type RoomStatePayload
} from '@xidach/shared';
import { ChibiAvatar } from './ChibiAvatar';
import { SocialBar } from './SocialBar';
import { getCharacterName, getEmoteSymbol } from '../utils/format';

interface LobbyScreenProps {
  readonly room: RoomStatePayload;
  readonly activeEmotes: Readonly<Record<string, EmoteBroadcast>>;
  readonly chatMessages: readonly ChatBroadcast[];
  readonly busy: boolean;
  readonly error: string | null;
  readonly onSelectCharacter: (characterId: string) => void;
  readonly onStartMatch: () => void;
  readonly onLeave: () => void;
  readonly onSendEmote: (emoteId: string) => void;
  readonly onSendChat: (payload: { presetId?: string; message?: string }) => void;
}

export function LobbyScreen({
  room,
  activeEmotes,
  chatMessages,
  busy,
  error,
  onSelectCharacter,
  onStartMatch,
  onLeave,
  onSendEmote,
  onSendChat
}: LobbyScreenProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const selfMember = room.members.find((m) => m.id === room.selfId);
  const isHost = room.hostId === room.selfId;
  const canStart = isHost && room.members.length >= MIN_PLAYERS && !busy;

  const inviteUrl = `${window.location.origin}/?room=${room.roomCode}`;

  const copyText = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(type);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      // Fallback: ignore if clipboard blocked
    }
  };

  const sortedMembers = room.members.slice().sort((a, b) => a.seatIndex - b.seatIndex);
  const emptyInviteCount = Math.min(2, Math.max(0, MAX_PLAYERS - sortedMembers.length));

  return (
    <main className="screen-shell">
      <h1 className="brand-title">Phòng chờ Quán Nhậu</h1>
      <section className="panel-card lobby-card" style={{ marginTop: '20px' }}>
        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        <div className="room-code-box">
          <div>
            <div style={{ fontSize: '14px', color: 'var(--text-muted)', fontWeight: 700 }}>
              Mã phòng ({room.members.length}/{MAX_PLAYERS} người)
            </div>
            <div className="room-code-value">{room.roomCode}</div>
          </div>
          <div className="hud-group">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void copyText(room.roomCode, 'code')}
            >
              {copied === 'code' ? 'Đã chép mã!' : 'Sao chép mã'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void copyText(inviteUrl, 'link')}
            >
              {copied === 'link' ? 'Đã chép link!' : 'Sao chép link mời'}
            </button>
          </div>
        </div>

        <div className="lobby-slots">
          {sortedMembers.map((member) => {
            const isSelf = member.id === room.selfId;
            const emote = activeEmotes[member.id];
            return (
              <div
                key={member.id}
                className={`lobby-slot ${isSelf ? 'is-self' : ''}`}
                style={{ position: 'relative' }}
              >
                {emote && (
                  <div className="emote-bubble" style={{ top: '-18px' }}>
                    {getEmoteSymbol(emote.emoteId)}
                  </div>
                )}
                <ChibiAvatar
                  characterId={member.characterId}
                  size={52}
                  mood={member.connected ? 'idle' : 'tense'}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 800,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {member.name} {isSelf ? '(Bạn)' : ''}
                  </div>
                  <div style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
                    {getCharacterName(member.characterId)}
                  </div>
                  <div style={{ display: 'flex', gap: '4px', marginTop: '4px', flexWrap: 'wrap' }}>
                    {member.isHost && <span className="badge badge-dealer">★ Chủ phòng</span>}
                    {!member.connected && (
                      <span className="badge badge-offline">Mất kết nối</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {Array.from({ length: emptyInviteCount }, (_, idx) => (
            <div key={`empty-${idx}`} className="lobby-slot empty">
              Còn trống {MAX_PLAYERS - sortedMembers.length} chỗ — mời thêm bạn nhậu!
            </div>
          ))}
        </div>

        <div>
          <span className="field-label">Đổi linh vật chibi</span>
          <div className="character-grid">
            {CHIBI_CHARACTERS.map((char) => {
              const selected = selfMember?.characterId === char.id;
              return (
                <button
                  key={char.id}
                  type="button"
                  className={`character-option ${selected ? 'selected' : ''}`}
                  style={{ minHeight: '76px' }}
                  onClick={() => onSelectCharacter(char.id)}
                >
                  <ChibiAvatar
                    characterId={char.id}
                    size={42}
                    mood={selected ? 'happy' : 'idle'}
                  />
                  <span className="character-name">{char.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="dock-row">
          <button type="button" className="btn btn-secondary" onClick={onLeave}>
            Rời phòng
          </button>
          {isHost ? (
            <button
              type="button"
              className="btn btn-safe btn-lg"
              disabled={!canStart}
              onClick={onStartMatch}
            >
              {room.members.length < MIN_PLAYERS
                ? `Cần tối thiểu ${MIN_PLAYERS} người`
                : 'Bắt đầu trận'}
            </button>
          ) : (
            <span className="badge badge-turn">Đang chờ chủ phòng bắt đầu...</span>
          )}
        </div>

        <SocialBar
          chatMessages={chatMessages}
          onSendEmote={onSendEmote}
          onSendChat={onSendChat}
        />
      </section>
    </main>
  );
}

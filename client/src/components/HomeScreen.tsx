import { useState, type FormEvent } from 'react';
import { CHIBI_CHARACTERS, MAX_NICKNAME_LENGTH, ROOM_CODE_LENGTH } from '@xidach/shared';
import { ChibiAvatar } from './ChibiAvatar';
import { PlayingCard } from './PlayingCard';

interface HomeScreenProps {
  readonly initialName: string;
  readonly initialCharacterId: string;
  readonly initialRoomCode: string;
  readonly busy: boolean;
  readonly connected: boolean;
  readonly error: string | null;
  readonly onCreateRoom: (name: string, characterId: string) => void;
  readonly onJoinRoom: (roomCode: string, name: string, characterId: string) => void;
}

export function HomeScreen({
  initialName,
  initialCharacterId,
  initialRoomCode,
  busy,
  connected,
  error,
  onCreateRoom,
  onJoinRoom
}: HomeScreenProps) {
  const [name, setName] = useState(initialName);
  const [characterId, setCharacterId] = useState(initialCharacterId);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [showRules, setShowRules] = useState(false);

  const trimmedName = name.trim();
  const canSubmit = connected && !busy && trimmedName.length > 0;

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onJoinRoom(roomCode.trim().toUpperCase(), trimmedName, characterId);
  };

  return (
    <main className="screen-shell">
      <div className="hero-crest">
        <div className="hero-card-fan anim-float" aria-hidden="true">
          <div className="fan-left">
            <PlayingCard card={{ rank: 'A', suit: 'spades' }} compact />
          </div>
          <div className="fan-right">
            <PlayingCard card={{ rank: 'A', suit: 'hearts' }} compact />
          </div>
        </div>
        <h1 className="brand-title">Xì Dách Sinh Tử</h1>
        <p className="brand-subtitle">
          Quán nhậu đêm • 2–10 người • Không tiền, chỉ có tiếng cười và ổ đạn quay!
        </p>
      </div>

      <section className="panel-card home-card" aria-label="Vào bàn chơi">
        {!connected && (
          <div className="error-banner" role="status">
            Đang kết nối tới máy chủ quán nhậu...
          </div>
        )}
        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        <div>
          <label className="field-label" htmlFor="nickname-input">
            Biệt danh của bạn
          </label>
          <input
            id="nickname-input"
            type="text"
            className="input-field"
            placeholder="Ví dụ: Mèo Mướp Say"
            maxLength={MAX_NICKNAME_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="nickname"
          />
        </div>

        <div>
          <span className="field-label">Chọn linh vật chibi</span>
          <div className="character-grid" role="radiogroup" aria-label="Chọn nhân vật chibi">
            {CHIBI_CHARACTERS.map((char) => {
              const selected = characterId === char.id;
              return (
                <button
                  key={char.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`character-option ${selected ? 'selected' : ''}`}
                  onClick={() => setCharacterId(char.id)}
                >
                  <ChibiAvatar
                    characterId={char.id}
                    size={52}
                    mood={selected ? 'happy' : 'idle'}
                  />
                  <span className="character-name">{char.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={!canSubmit}
          onClick={() => onCreateRoom(trimmedName, characterId)}
        >
          {busy ? 'Đang xử lý...' : '🍻 Tạo phòng mới'}
        </button>

        <div className="divider-row">hoặc vào bằng mã phòng</div>

        <form className="join-row" onSubmit={handleJoin}>
          <input
            type="text"
            className="input-field"
            placeholder="MÃ 6 KÝ TỰ"
            aria-label="Mã phòng"
            maxLength={ROOM_CODE_LENGTH}
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
          />
          <button
            type="submit"
            className="btn btn-safe"
            disabled={!canSubmit || roomCode.trim().length !== ROOM_CODE_LENGTH}
          >
            Vào bàn
          </button>
        </form>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setShowRules((v) => !v)}
        >
          {showRules ? 'Ẩn luật chơi' : '📖 Xem nhanh luật chơi'}
        </button>

        {showRules && (
          <div
            style={{
              fontSize: '14px',
              color: 'var(--text-muted)',
              padding: '12px',
              borderRadius: '12px',
              background: 'rgba(5, 12, 20, 0.55)',
              border: '1px solid var(--border-soft)'
            }}
          >
            <p style={{ margin: '0 0 8px' }}>
              <strong>Thứ tự bài:</strong> Xì Bàng (2 lá A) &gt; Xì Dách (A + 10/J/Q/K) &gt; Ngũ
              Linh (5 lá &le; 21, tổng nhỏ thắng) &gt; 21 &gt; 20 &gt; ... &gt; Quắc (&gt; 21).
            </p>
            <p style={{ margin: '0 0 8px' }}>
              <strong>Lá A:</strong> 2 lá = 10/11; 3 lá = từng lá độc lập 1/10; 4–5 lá = 1.
            </p>
            <p style={{ margin: '0 0 8px' }}>
              <strong>Lượt:</strong> Nhà con dưới 16 bắt buộc rút; nhà cái từ 15 trở lên được xét
              từng người rồi rút tiếp. Hết 30s tự rút/dằn hoặc cái tự xét hết.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Hình phạt:</strong> Súng 6 ổ hoạt hình, 1 đạn cố định cả trận. Con thua bóp 1
              lần; cái cuối ván thua nhiều hơn thắng thì bóp 1 lần. Còn 1 người trụ lại sẽ thắng!
            </p>
          </div>
        )}
      </section>
    </main>
  );
}

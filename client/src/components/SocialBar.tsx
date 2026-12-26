import { useState, type FormEvent } from 'react';
import {
  EMOTES,
  MAX_CHAT_LENGTH,
  QUICK_CHAT_PRESETS,
  type ChatBroadcast
} from '@xidach/shared';

interface SocialBarProps {
  readonly mode?: 'inline' | 'compact';
  readonly chatMessages: readonly ChatBroadcast[];
  readonly onSendEmote: (emoteId: string) => void;
  readonly onSendChat: (payload: { presetId?: string; message?: string }) => void;
}

export function SocialBar({
  mode = 'inline',
  chatMessages,
  onSendEmote,
  onSendChat
}: SocialBarProps) {
  const [openPanel, setOpenPanel] = useState<'emote' | 'chat' | null>(null);
  const [draft, setDraft] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendChat({ message: trimmed });
    setDraft('');
  };

  if (mode === 'compact') {
    return (
      <div className="social-popover-anchor">
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          aria-label="Mở biểu cảm"
          aria-expanded={openPanel === 'emote'}
          onClick={() => setOpenPanel((v) => (v === 'emote' ? null : 'emote'))}
        >
          🍻
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          aria-label="Mở chat nhanh"
          aria-expanded={openPanel === 'chat'}
          onClick={() => setOpenPanel((v) => (v === 'chat' ? null : 'chat'))}
        >
          💬 {chatMessages.length > 0 ? chatMessages.length : ''}
        </button>

        {openPanel === 'emote' && (
          <div className="social-popover" role="dialog" aria-label="Chọn biểu cảm">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '14px', color: '#fde68a' }}>Thả biểu cảm</strong>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: '48px', padding: '4px 10px' }}
                onClick={() => setOpenPanel(null)}
              >
                Đóng
              </button>
            </div>
            <div className="emote-picker">
              {EMOTES.map((emote) => (
                <button
                  key={emote.id}
                  type="button"
                  className="emote-btn"
                  title={emote.label}
                  aria-label={`Biểu cảm ${emote.label}`}
                  onClick={() => {
                    onSendEmote(emote.id);
                    setOpenPanel(null);
                  }}
                >
                  {emote.symbol}
                </button>
              ))}
            </div>
          </div>
        )}

        {openPanel === 'chat' && (
          <div className="social-popover" role="dialog" aria-label="Chat nhanh">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '14px', color: '#fde68a' }}>Chat bàn nhậu</strong>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: '48px', padding: '4px 10px' }}
                onClick={() => setOpenPanel(null)}
              >
                Đóng
              </button>
            </div>

            {chatMessages.length > 0 && (
              <div className="chat-feed" aria-live="polite">
                {chatMessages.slice(-20).map((msg, idx) => (
                  <div key={`${msg.sentAt}-${idx}`} className="chat-line">
                    <strong>{msg.playerName}:</strong> {msg.message}
                  </div>
                ))}
              </div>
            )}

            <div className="quick-chat-grid">
              {QUICK_CHAT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="btn btn-secondary"
                  style={{
                    justifyContent: 'flex-start',
                    padding: '6px 10px',
                    fontSize: '14px'
                  }}
                  onClick={() => {
                    onSendChat({ presetId: preset.id });
                    setOpenPanel(null);
                  }}
                >
                  {preset.text}
                </button>
              ))}
            </div>

            <form className="join-row" onSubmit={handleSubmit}>
              <input
                type="text"
                className="input-field"
                style={{ textTransform: 'none', letterSpacing: 0, textAlign: 'left' }}
                placeholder="Nhắn gì đó..."
                maxLength={MAX_CHAT_LENGTH}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>
                Gửi
              </button>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="social-inline">
      <div className="social-wrap">
        <div className="emote-picker" aria-label="Gửi biểu cảm">
          {EMOTES.map((emote) => (
            <button
              key={emote.id}
              type="button"
              className="emote-btn"
              title={emote.label}
              aria-label={`Biểu cảm ${emote.label}`}
              onClick={() => onSendEmote(emote.id)}
            >
              {emote.symbol}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setOpenPanel((v) => (v === 'chat' ? null : 'chat'))}
          aria-expanded={openPanel === 'chat'}
        >
          💬 Chat nhanh {chatMessages.length > 0 ? `(${chatMessages.length})` : ''}
        </button>
      </div>

      {openPanel === 'chat' && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            padding: '10px',
            borderRadius: '14px',
            background: 'rgba(5, 12, 20, 0.55)',
            border: '1.5px solid var(--border-soft)'
          }}
        >
          {chatMessages.length > 0 && (
            <div className="chat-feed" aria-live="polite">
              {chatMessages.slice(-20).map((msg, idx) => (
                <div key={`${msg.sentAt}-${idx}`} className="chat-line">
                  <strong>{msg.playerName}:</strong> {msg.message}
                </div>
              ))}
            </div>
          )}

          <div className="quick-chat-grid">
            {QUICK_CHAT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="btn btn-secondary"
                style={{ justifyContent: 'flex-start', padding: '8px 12px', fontSize: '14px' }}
                onClick={() => onSendChat({ presetId: preset.id })}
              >
                {preset.text}
              </button>
            ))}
          </div>

          <form className="join-row" onSubmit={handleSubmit}>
            <input
              type="text"
              className="input-field"
              style={{ textTransform: 'none', letterSpacing: 0, textAlign: 'left' }}
              placeholder="Nhắn gì đó cho bàn nhậu..."
              maxLength={MAX_CHAT_LENGTH}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>
              Gửi
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

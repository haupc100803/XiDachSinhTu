export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const MAX_HAND_SIZE = 5;
export const MAX_PAIR_STAKES = 3;

export const PLAYER_MIN_STAND = 16;
export const DEALER_MIN_CHECK = 15;
export const BLACKJACK_LIMIT = 21;

export const REVOLVER_CHAMBERS = 6;

export const TURN_TIMEOUT_MS = 30_000;
export const TABLE_REVEAL_DELAY_MS = 5_000;
export const PENALTY_REVEAL_DELAY_MS = 5_000;
export const PENALTY_ANIMATION_DELAY_MS = 6_000;
export const PENALTY_TIMEOUT_MS = 15_000;
export const RECONNECT_TIMEOUT_MS = 60_000;
export const ROUND_END_DELAY_MS = 9_000;
export const CHAT_COOLDOWN_MS = 1_000;
export const ROOM_CODE_LENGTH = 6;
export const MAX_NICKNAME_LENGTH = 20;
export const MAX_CHAT_LENGTH = 120;

export interface EmotePreset {
  readonly id: string;
  readonly label: string;
  readonly symbol: string;
}

export const EMOTES: readonly EmotePreset[] = [
  { id: 'cheers', label: 'Dô!', symbol: '🍻' },
  { id: 'sweat', label: 'Toát mồ hôi', symbol: '😅' },
  { id: 'smirk', label: 'Tự tin', symbol: '😏' },
  { id: 'panic', label: 'Cứu tôi', symbol: '😱' },
  { id: 'laugh', label: 'Cười xỉu', symbol: '🤣' },
  { id: 'clap', label: 'Đỉnh quá', symbol: '👏' }
] as const;

export interface QuickChatPreset {
  readonly id: string;
  readonly text: string;
}

export const QUICK_CHAT_PRESETS: readonly QuickChatPreset[] = [
  { id: 'dzô', text: 'Một hai ba dô!' },
  { id: 'rut-di', text: 'Rút thêm lá nữa đi!' },
  { id: 'non-tay', text: 'Đủ tuổi rồi, dằn thôi!' },
  { id: 'run-tay', text: 'Run tay quá trời ơi!' },
  { id: 'xet-em', text: 'Xét bài mình đi cái ơi!' },
  { id: 'thap-nhang', text: 'Khấn tổ độ qua phát này!' },
  { id: 'xin-nhe', text: 'Nhẹ tay thôi nha!' },
  { id: 'van-sau', text: 'Ván sau gỡ lại!' }
] as const;

export interface ChibiCharacter {
  readonly id: string;
  readonly name: string;
  readonly accentColor: string;
  readonly description: string;
}

export const CHIBI_CHARACTERS: readonly ChibiCharacter[] = [
  {
    id: 'meo-muop',
    name: 'Mèo Mướp',
    accentColor: '#f59e0b',
    description: 'Chú mèo mướp lanh lợi, hay liếc bài bằng ánh mắt ngây thơ.'
  },
  {
    id: 'cun-vang',
    name: 'Cún Vàng',
    accentColor: '#eab308',
    description: 'Cún vàng trung thành, dằn bài cực kỳ kiên định.'
  },
  {
    id: 'vit-bau',
    name: 'Vịt Bầu',
    accentColor: '#38bdf8',
    description: 'Vịt bầu mũm mĩm, nổi tiếng với những pha kéo ngũ linh.'
  },
  {
    id: 'gau-map',
    name: 'Gấu Mập',
    accentColor: '#a855f7',
    description: 'Gấu mập hiền khô nhưng làm cái cực kỳ bản lĩnh.'
  },
  {
    id: 'tho-bong',
    name: 'Thỏ Bông',
    accentColor: '#f472b6',
    description: 'Thỏ bông tai dài, tim đập nhanh mỗi lần nghe tiếng ổ đạn quay.'
  },
  {
    id: 'heo-u',
    name: 'Heo Ú',
    accentColor: '#fb7185',
    description: 'Heo ú lạc quan, nặn bài lúc nào cũng cười tít mắt.'
  },
  {
    id: 'cao-do',
    name: 'Cáo Đỏ',
    accentColor: '#f97316',
    description: 'Cáo đỏ tinh ranh, đọc vị nhà cái không trượt phát nào.'
  },
  {
    id: 'ech-xanh',
    name: 'Ếch Xanh',
    accentColor: '#22c55e',
    description: 'Ếch xanh ngồi góc quán, bình tĩnh đến giây cuối cùng.'
  },
  {
    id: 'ga-con',
    name: 'Gà Con',
    accentColor: '#facc15',
    description: 'Gà con mới ra ràng nhưng rút bài cực kỳ mát tay.'
  },
  {
    id: 'chim-canh-cut',
    name: 'Cánh Cụt',
    accentColor: '#60a5fa',
    description: 'Cánh cụt quàng khăn ấm, luôn giữ cái đầu lạnh trước ổ đạn.'
  }
] as const;

export const HAND_CATEGORY_RANK = {
  BUST: 0,
  NORMAL: 1,
  NGU_LINH: 2,
  XI_DACH: 3,
  XI_BANG: 4
} as const;

export type AvatarMood = 'idle' | 'happy' | 'tense' | 'ko';

interface ChibiAvatarProps {
  readonly characterId: string;
  readonly size?: number;
  readonly mood?: AvatarMood;
  readonly className?: string;
}

function Eyes({ mood, y = 44 }: { mood: AvatarMood; y?: number }) {
  if (mood === 'ko') {
    return (
      <g stroke="#292524" strokeWidth="2.8" strokeLinecap="round" fill="none">
        <path d={`M 27 ${y - 4} L 35 ${y + 4} M 35 ${y - 4} L 27 ${y + 4}`} />
        <path d={`M 45 ${y - 4} L 53 ${y + 4} M 53 ${y - 4} L 45 ${y + 4}`} />
      </g>
    );
  }
  if (mood === 'happy') {
    return (
      <g stroke="#292524" strokeWidth="3" strokeLinecap="round" fill="none">
        <path d={`M 26 ${y + 2} Q 31 ${y - 6} 36 ${y + 2}`} />
        <path d={`M 44 ${y + 2} Q 49 ${y - 6} 54 ${y + 2}`} />
      </g>
    );
  }
  if (mood === 'tense') {
    return (
      <g>
        <circle cx="31" cy={y} r="5.5" fill="#fff" stroke="#292524" strokeWidth="2" />
        <circle cx="49" cy={y} r="5.5" fill="#fff" stroke="#292524" strokeWidth="2" />
        <circle cx="31" cy={y} r="2.2" fill="#1c1917" />
        <circle cx="49" cy={y} r="2.2" fill="#1c1917" />
        <path d="M 60 28 Q 65 36 60 40 Q 55 36 60 28 Z" fill="#38bdf8" />
      </g>
    );
  }
  return (
    <g>
      <circle cx="31" cy={y} r="4.8" fill="#1c1917" />
      <circle cx="49" cy={y} r="4.8" fill="#1c1917" />
      <circle cx="32.5" cy={y - 1.6} r="1.8" fill="#ffffff" />
      <circle cx="50.5" cy={y - 1.6} r="1.8" fill="#ffffff" />
    </g>
  );
}

function Cheeks() {
  return (
    <g fill="#fb7185" opacity="0.55">
      <ellipse cx="22" cy="51" rx="5.5" ry="3.2" />
      <ellipse cx="58" cy="51" rx="5.5" ry="3.2" />
    </g>
  );
}

function Mouth({ mood }: { mood: AvatarMood }) {
  if (mood === 'ko') {
    return <ellipse cx="40" cy="56" rx="4" ry="3" fill="#44403c" />;
  }
  if (mood === 'tense') {
    return (
      <path
        d="M 33 56 Q 36 53 40 56 Q 44 59 47 56"
        stroke="#292524"
        strokeWidth="2.4"
        fill="none"
        strokeLinecap="round"
      />
    );
  }
  if (mood === 'happy') {
    return <path d="M 33 53 Q 40 62 47 53 Z" fill="#e11d48" stroke="#292524" strokeWidth="2" />;
  }
  return (
    <path
      d="M 35 54 Q 37.5 57.5 40 54.5 Q 42.5 57.5 45 54"
      stroke="#292524"
      strokeWidth="2.4"
      fill="none"
      strokeLinecap="round"
    />
  );
}

export function ChibiAvatar({
  characterId,
  size = 56,
  mood = 'idle',
  className = ''
}: ChibiAvatarProps) {
  const renderFace = () => {
    switch (characterId) {
      case 'meo-muop':
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#fef3c7" stroke="#f59e0b" strokeWidth="3.5" />
            <path d="M 18 32 L 15 10 L 34 21 Z" fill="#fb923c" stroke="#7c2d12" strokeWidth="2.2" />
            <path d="M 62 32 L 65 10 L 46 21 Z" fill="#fb923c" stroke="#7c2d12" strokeWidth="2.2" />
            <path d="M 20 26 L 19 16 L 28 22 Z" fill="#fda4af" />
            <path d="M 60 26 L 61 16 L 52 22 Z" fill="#fda4af" />
            <ellipse cx="40" cy="46" rx="26" ry="22" fill="#fdba74" stroke="#7c2d12" strokeWidth="2.4" />
            <path d="M 35 25 L 35 33 M 40 24 L 40 34 M 45 25 L 45 33" stroke="#9a3412" strokeWidth="2.6" strokeLinecap="round" />
            <Cheeks />
            <Eyes mood={mood} />
            <polygon points="37,49 43,49 40,52" fill="#f43f5e" />
            <Mouth mood={mood} />
          </>
        );
      case 'cun-vang':
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#fef9c3" stroke="#eab308" strokeWidth="3.5" />
            <ellipse cx="16" cy="44" rx="9" ry="16" transform="rotate(-18 16 44)" fill="#b45309" stroke="#713f12" strokeWidth="2.2" />
            <ellipse cx="64" cy="44" rx="9" ry="16" transform="rotate(18 64 44)" fill="#b45309" stroke="#713f12" strokeWidth="2.2" />
            <ellipse cx="40" cy="45" rx="26" ry="23" fill="#fde047" stroke="#713f12" strokeWidth="2.4" />
            <ellipse cx="40" cy="52" rx="13" ry="10" fill="#fef9c3" />
            <Cheeks />
            <Eyes mood={mood} y={42} />
            <ellipse cx="40" cy="49" rx="4.6" ry="3.4" fill="#292524" />
            <Mouth mood={mood} />
          </>
        );
      case 'vit-bau':
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="3.5" />
            <path d="M 38 14 Q 34 6 42 8 Q 48 10 44 18" fill="#fde047" stroke="#854d0e" strokeWidth="2" />
            <ellipse cx="40" cy="46" rx="27" ry="23" fill="#ffffff" stroke="#0369a1" strokeWidth="2.4" />
            <Cheeks />
            <Eyes mood={mood} y={41} />
            <ellipse cx="40" cy="52" rx="11" ry="6.5" fill="#fb923c" stroke="#9a3412" strokeWidth="2" />
            {mood === 'ko' ? (
              <ellipse cx="40" cy="53" rx="3.5" ry="2.2" fill="#431407" />
            ) : (
              <path d="M 32 52 Q 40 55 48 52" stroke="#9a3412" strokeWidth="1.8" fill="none" />
            )}
          </>
        );
      case 'gau-map':
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#f3e8ff" stroke="#a855f7" strokeWidth="3.5" />
            <circle cx="20" cy="23" r="10" fill="#92400e" stroke="#451a03" strokeWidth="2.2" />
            <circle cx="60" cy="23" r="10" fill="#92400e" stroke="#451a03" strokeWidth="2.2" />
            <circle cx="20" cy="23" r="5" fill="#fcd34d" />
            <circle cx="60" cy="23" r="5" fill="#fcd34d" />
            <ellipse cx="40" cy="46" rx="27" ry="23" fill="#a16207" stroke="#451a03" strokeWidth="2.4" />
            <ellipse cx="40" cy="53" rx="12" ry="9" fill="#fef3c7" />
            <Cheeks />
            <Eyes mood={mood} y={42} />
            <ellipse cx="40" cy="49" rx="4.5" ry="3.2" fill="#1c1917" />
            <Mouth mood={mood} />
          </>
        );
      case 'tho-bong':
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#fce7f3" stroke="#f472b6" strokeWidth="3.5" />
            <ellipse cx="28" cy="18" rx="7" ry="15" transform="rotate(-10 28 18)" fill="#fff" stroke="#9d174d" strokeWidth="2.2" />
            <ellipse cx="52" cy="18" rx="7" ry="15" transform="rotate(10 52 18)" fill="#fff" stroke="#9d174d" strokeWidth="2.2" />
            <ellipse cx="28" cy="19" rx="3.4" ry="9.5" transform="rotate(-10 28 19)" fill="#f9a8d4" />
            <ellipse cx="52" cy="19" rx="3.4" ry="9.5" transform="rotate(10 52 19)" fill="#f9a8d4" />
            <ellipse cx="40" cy="48" rx="25" ry="21" fill="#ffffff" stroke="#9d174d" strokeWidth="2.4" />
            <Cheeks />
            <Eyes mood={mood} y={45} />
            <polygon points="37,50 43,50 40,53" fill="#f472b6" />
            <Mouth mood={mood} />
          </>
        );
      case 'cao-do':
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#ffedd5" stroke="#f97316" strokeWidth="3.5" />
            <path d="M 16 34 L 13 9 L 33 22 Z" fill="#ea580c" stroke="#7c2d12" strokeWidth="2.2" />
            <path d="M 64 34 L 67 9 L 47 22 Z" fill="#ea580c" stroke="#7c2d12" strokeWidth="2.2" />
            <path d="M 17 18 L 15 11 L 23 16 Z" fill="#fff7ed" />
            <path d="M 63 18 L 65 11 L 57 16 Z" fill="#fff7ed" />
            <ellipse cx="40" cy="46" rx="26" ry="22" fill="#f97316" stroke="#7c2d12" strokeWidth="2.4" />
            <path d="M 15 49 Q 28 45 40 58 Q 52 45 65 49 Q 60 66 40 67 Q 20 66 15 49 Z" fill="#fff7ed" />
            <Cheeks />
            <Eyes mood={mood} y={42} />
            <polygon points="36,51 44,51 40,55" fill="#1c1917" />
            <Mouth mood={mood} />
          </>
        );
      case 'ech-xanh':
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#dcfce7" stroke="#22c55e" strokeWidth="3.5" />
            <circle cx="24" cy="24" r="11" fill="#4ade80" stroke="#14532d" strokeWidth="2.3" />
            <circle cx="56" cy="24" r="11" fill="#4ade80" stroke="#14532d" strokeWidth="2.3" />
            <ellipse cx="40" cy="46" rx="29" ry="22" fill="#4ade80" stroke="#14532d" strokeWidth="2.4" />
            <ellipse cx="40" cy="54" rx="18" ry="10" fill="#bbf7d0" opacity="0.85" />
            <Cheeks />
            <Eyes mood={mood} y={28} />
            <Mouth mood={mood} />
          </>
        );
      case 'ga-con':
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#fef9c3" stroke="#facc15" strokeWidth="3.5" />
            <path d="M 33 17 Q 31 6 39 11 Q 44 5 46 14 Q 51 11 47 19" fill="#facc15" stroke="#854d0e" strokeWidth="2" />
            <ellipse cx="40" cy="46" rx="26" ry="23" fill="#fde047" stroke="#854d0e" strokeWidth="2.4" />
            <Cheeks />
            <Eyes mood={mood} y={42} />
            <polygon points="34,49 46,49 40,57" fill="#f97316" stroke="#9a3412" strokeWidth="1.8" strokeLinejoin="round" />
            <polygon points="35,49 45,49 40,52.5" fill="#fb923c" />
          </>
        );
      case 'chim-canh-cut':
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#dbeafe" stroke="#60a5fa" strokeWidth="3.5" />
            <ellipse cx="40" cy="44" rx="26" ry="25" fill="#1e3a8a" stroke="#0f172a" strokeWidth="2.4" />
            <path d="M 19 46 Q 19 26 32 30 Q 40 34 48 30 Q 61 26 61 46 Q 60 66 40 67 Q 20 66 19 46 Z" fill="#f8fafc" />
            <path d="M 22 61 Q 40 66 58 61" stroke="#facc15" strokeWidth="6" strokeLinecap="round" fill="none" />
            <path d="M 48 63 L 52 72" stroke="#facc15" strokeWidth="5" strokeLinecap="round" />
            <Cheeks />
            <Eyes mood={mood} y={41} />
            <polygon points="35,47 45,47 40,53" fill="#f59e0b" stroke="#9a3412" strokeWidth="1.8" strokeLinejoin="round" />
          </>
        );
      default:
        // heo-u
        return (
          <>
            <circle cx="40" cy="40" r="38" fill="#ffe4e6" stroke="#fb7185" strokeWidth="3.5" />
            <path d="M 16 32 L 18 14 L 32 23 Z" fill="#fda4af" stroke="#9f1239" strokeWidth="2.2" />
            <path d="M 64 32 L 62 14 L 48 23 Z" fill="#fda4af" stroke="#9f1239" strokeWidth="2.2" />
            <ellipse cx="40" cy="46" rx="27" ry="23" fill="#fecdd3" stroke="#9f1239" strokeWidth="2.4" />
            <Cheeks />
            <Eyes mood={mood} y={40} />
            <ellipse cx="40" cy="52" rx="11" ry="7.5" fill="#fb7185" stroke="#9f1239" strokeWidth="2" />
            <circle cx="36" cy="52" r="2.2" fill="#881337" />
            <circle cx="44" cy="52" r="2.2" fill="#881337" />
          </>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      className={className}
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      {renderFace()}
    </svg>
  );
}

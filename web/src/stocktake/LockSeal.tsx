export interface LockSealProps {
  className?: string;
}

// Dấu ấn son khắc gỗ dùng cho phiếu đã chốt ở cả mùa Tết lẫn ngày thường.
export function LockSeal({ className }: LockSealProps) {
  return (
    <svg className={className} viewBox="0 0 104 104" role="img" aria-label="Đã chốt">
      <path
        d="M6 8L52 5L98 7L99 51L97 98L50 99L7 97L5 50Z"
        fill="none"
        stroke="var(--son)"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path
        d="M14 16L90 15L89 89L15 90Z"
        fill="none"
        stroke="var(--son)"
        strokeWidth="1.6"
      />
      <text x="52" y="49">
        ĐÃ
      </text>
      <text x="52" y="79" style={{ fontSize: '26px' }}>
        CHỐT
      </text>
    </svg>
  );
}

import type { ReactNode } from 'react';
import type { StockStatus } from '@shared/catalog';

type UnusualStatus = Exclude<StockStatus, 'in'>;

// Mỗi tình trạng một dáng khác hẳn nhau để không phải nhờ vào màu mới phân biệt được.
const SHAPES: Record<UnusualStatus, ReactNode> = {
  low: (
    <>
      <path d="M6 .8 11.2 6 6 11.2.8 6Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1.2 6h9.6L6 11Z" fill="currentColor" />
    </>
  ),
  held: (
    <path d="M1 1h10v10H1ZM3.2 5.1v1.8h5.6V5.1Z" fill="currentColor" fillRule="evenodd" />
  ),
  incoming: (
    <>
      <path d="M0 6h8M5 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M11.2 1v10" stroke="currentColor" strokeWidth="1.5" />
    </>
  ),
  out: <circle cx="6" cy="6" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" />,
};

export interface StatusIconProps {
  status: StockStatus;
  className?: string | undefined;
}

export function StatusIcon({ status, className }: StatusIconProps) {
  if (status === 'in') return null;
  return (
    <svg className={className} viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      {SHAPES[status]}
    </svg>
  );
}

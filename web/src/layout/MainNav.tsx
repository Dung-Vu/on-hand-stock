import type { MouseEvent } from 'react';
import { serializeUrlState, type AppUrlState, type ScreenKey } from '../url-state';
import styles from './MainNav.module.css';

export interface MainNavProps {
  urlState: AppUrlState;
  /** top: hàng chữ ở header máy tính; bottom: thanh cố định dưới cùng điện thoại. */
  placement: 'top' | 'bottom';
  onScreenChange: (screen: ScreenKey) => void;
}

const SWATCH_ICON = 'M3.5 3.5h13v13h-13ZM3.5 10 10 3.5M3.5 16.5l13-13M10 16.5l6.5-6.5';

/** Nét vẽ trong khung 20x20, chỉ dùng ở thanh dưới của điện thoại. */
const ICONS: Partial<Record<ScreenKey, string>> = {
  stock: 'M10 2.5 17 6v8l-7 3.5L3 14V6ZM3 6l7 3.5L17 6M10 9.5v8',
  stocktake: 'M7 4H4.5v13.5h11V4H13M7 2.5h6v3H7ZM7.5 11.5l2 2 3.5-4',
  arte: SWATCH_ICON,
  sandberg: SWATCH_ICON,
};

const SHARED_ITEMS: readonly { screen: ScreenKey; label: string }[] = [
  { screen: 'stock', label: 'Tồn kho' },
  { screen: 'stocktake', label: 'Kiểm kho' },
];

const BONARIO_ITEMS: typeof SHARED_ITEMS = [
  ...SHARED_ITEMS,
  { screen: 'arte', label: 'ARTE' },
  { screen: 'sandberg', label: 'Sandberg' },
];

export function MainNav({ urlState, placement, onScreenChange }: MainNavProps) {
  const items = urlState.company === 'bonario' ? BONARIO_ITEMS : SHARED_ITEMS;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>, target: ScreenKey) => {
    // Giữ nguyên thói quen mở tab mới bằng Ctrl, Shift, chuột giữa.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onScreenChange(target);
  };

  return (
    <nav className={styles[placement]} aria-label="Mục chính" data-print="hide">
      {items.map(({ screen, label }) => (
        <a
          key={screen}
          href={serializeUrlState({ ...urlState, screen, sheetId: null }) || '/'}
          aria-current={urlState.screen === screen ? 'page' : undefined}
          onClick={(event) => handleClick(event, screen)}
        >
          {placement === 'bottom' ? (
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d={ICONS[screen]} />
            </svg>
          ) : null}
          {label}
        </a>
      ))}
    </nav>
  );
}

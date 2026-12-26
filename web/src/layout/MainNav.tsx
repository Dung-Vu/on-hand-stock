import type { MouseEvent } from 'react';
import { serializeUrlState, type AppUrlState, type ScreenKey } from '../url-state';
import styles from './MainNav.module.css';

export interface MainNavProps {
  urlState: AppUrlState;
  /** top: hàng chữ ở dải đầu máy tính; bottom: thanh cố định dưới cùng điện thoại. */
  placement: 'top' | 'bottom';
  onScreenChange: (screen: ScreenKey) => void;
}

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
          {label}
        </a>
      ))}
    </nav>
  );
}

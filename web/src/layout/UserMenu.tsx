import { useEffect, useRef, useState } from 'react';
import type { User } from '@shared/stocktake';
import styles from './UserMenu.module.css';

export interface UserMenuProps {
  user: User;
  activeAccounts: boolean;
  onOpenAccounts: () => void;
  onLogout: () => void;
}

export function UserMenu({ user, activeAccounts, onOpenAccounts, onLogout }: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={styles.wrap}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className={styles.name}>{user.username}</span>
        <span className={styles.initial} aria-hidden="true">
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <svg className={styles.caret} viewBox="0 0 10 6" aria-hidden="true">
          <path d="m1 1 4 4 4-4" />
        </svg>
      </button>

      {open ? (
        <div className={styles.menu} role="menu" aria-label="Tài khoản đang đăng nhập">
          <div className={styles.roleLine}>
            {user.role === 'admin' ? 'Quản trị' : 'Người đếm'}
          </div>
          {user.role === 'admin' ? (
            <button
              type="button"
              role="menuitem"
              className={activeAccounts ? `${styles.item} ${styles.itemActive}` : styles.item}
              onClick={() => {
                setOpen(false);
                onOpenAccounts();
              }}
            >
              Tài khoản
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className={styles.item}
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
          >
            Đăng xuất
          </button>
        </div>
      ) : null}
    </div>
  );
}

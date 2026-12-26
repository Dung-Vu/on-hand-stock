import { useEffect, useRef } from 'react';
import styles from './SearchBox.module.css';

export interface SearchBoxProps {
  value: string;
  /** Ô tìm có hai bản (dải đầu và thanh dính); chỉ bản đang hiện nhận phím tắt "/". */
  active: boolean;
  onChange: (next: string) => void;
}

export function SearchBox({ value, active, onChange }: SearchBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest('input, textarea, select, dialog[open]')) {
        return;
      }
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  return (
    <div className={styles.search}>
      <label className={styles.field}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="6" strokeWidth="2.4" />
          <path d="m13 13 5.2 5.2" strokeWidth="3" />
        </svg>
        <span className="sr-only">Tìm tên, mã hàng hoặc số lô</span>
        <input
          ref={inputRef}
          type="search"
          value={value}
          placeholder="Tìm tên, mã hàng hoặc số lô"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          data-focus-key="search"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            if (value) {
              event.preventDefault();
              onChange('');
            } else {
              inputRef.current?.blur();
            }
          }}
        />
      </label>
      {value ? (
        <button
          type="button"
          className={styles.clear}
          aria-label="Xoá từ khoá tìm kiếm"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
        >
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="m1.5 1.5 9 9m0-9-9 9" strokeWidth="2" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}

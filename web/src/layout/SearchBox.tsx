import { useEffect, useId, useRef } from 'react';
import styles from './SearchBox.module.css';

export interface SearchBoxProps {
  value: string;
  onChange: (next: string) => void;
}

export function SearchBox({ value, onChange }: SearchBoxProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('dialog[open]'))
      ) {
        return;
      }
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className={styles.search}>
      <label className="sr-only" htmlFor={inputId}>
        Tìm tên, mã hàng hoặc số lô
      </label>
      <svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="6.5" />
        <path d="M13.5 13.5L18.5 18.5" />
      </svg>
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        className={styles.input}
        value={value}
        placeholder="Tìm tên, mã hàng hoặc số lô"
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            if (value) {
              event.preventDefault();
              onChange('');
            } else {
              inputRef.current?.blur();
            }
          }
        }}
      />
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
          ×
        </button>
      ) : null}
    </div>
  );
}

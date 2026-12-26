import ui from '../ui/ui.module.css';
import styles from './CountRow.module.css';

export interface NoteControlProps {
  productName: string;
  note: string;
  draft: string;
  open: boolean;
  /** Món lệch thì nút ghi chú luôn hiện, không cần rê chuột. */
  suggested: boolean;
  onOpen: () => void;
  onChange: (value: string) => void;
  onFocus: () => void;
  onCommit: () => void;
}

export function NoteControl({
  productName,
  note,
  draft,
  open,
  suggested,
  onOpen,
  onChange,
  onFocus,
  onCommit,
}: NoteControlProps) {
  if (open) {
    return (
      <input
        type="text"
        className={ui.input}
        aria-label={`Ghi chú cho ${productName}`}
        placeholder="Nhập ghi chú"
        value={draft}
        autoFocus
        enterKeyHint="done"
        onFocus={onFocus}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onCommit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'Escape') {
            event.preventDefault();
            onCommit();
          }
        }}
      />
    );
  }

  if (note) {
    return (
      <button
        type="button"
        className={styles.noteText}
        aria-label={`Sửa ghi chú: ${note}`}
        onClick={onOpen}
      >
        {note}
      </button>
    );
  }

  return (
    <button
      type="button"
      className={styles.noteAdd}
      data-suggested={suggested}
      data-print="hide"
      aria-label={`Thêm ghi chú cho ${productName}`}
      onClick={onOpen}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M4 3.5h12v9.5H9.5L6 16.5V13H4ZM7 7h6M7 9.7h4" />
      </svg>
      <span>Ghi chú</span>
    </button>
  );
}

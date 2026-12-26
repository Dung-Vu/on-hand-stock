import styles from './CountRow.module.css';

export interface NoteControlProps {
  productName: string;
  note: string;
  noteDraft: string;
  noteOpen: boolean;
  locked: boolean;
  isDiff: boolean;
  hoverFallback: boolean;
  onOpen: () => void;
  onChange: (value: string) => void;
  onFocus: () => void;
  onCommit: () => void;
}

export function NoteControl({
  productName,
  note,
  noteDraft,
  noteOpen,
  locked,
  isDiff,
  hoverFallback,
  onOpen,
  onChange,
  onFocus,
  onCommit,
}: NoteControlProps) {
  if (locked) return <span className={styles.muted}>{note}</span>;

  if (noteOpen) {
    return (
      <input
        type="text"
        className={styles.noteInput}
        aria-label={`Ghi chú cho ${productName}`}
        placeholder="Nhập ghi chú…"
        value={noteDraft}
        autoFocus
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
      <button type="button" className={styles.noteText} onClick={onOpen}>
        {note}
      </button>
    );
  }

  if (isDiff) {
    return (
      <button type="button" className={styles.noteLink} onClick={onOpen}>
        Ghi chú
      </button>
    );
  }

  if (hoverFallback) {
    return (
      <button type="button" className={styles.noteHover} onClick={onOpen}>
        Ghi chú
      </button>
    );
  }

  return null;
}

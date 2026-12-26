import { useEffect, useRef, useState } from 'react';
import type { SheetLine } from '@shared/stocktake';
import { splitItemName, unitLabel } from '../catalog/item-text';
import { formatNumber } from '../catalog/select';
import { NoteControl } from './NoteControl';
import { createEnterBlurGuard } from './save-queue';
import { computeDiff, formatCountInput, parseDecimalInput } from './sheet-select';
import styles from './CountRow.module.css';

export interface CountRowProps {
  line: SheetLine;
  locked: boolean;
  isPending: boolean;
  inputRef: (el: HTMLInputElement | null) => void;
  onSaveCount: (productId: number, countedQty: number | null) => void;
  onSaveNote: (productId: number, note: string) => void;
  onAdvanceNext: () => void;
  onFocusChange: (productId: number, active: boolean) => void;
}

function formatSigned(n: number): string {
  return n > 0 ? `+${formatNumber(n)}` : `\u2212${formatNumber(-n)}`;
}

export function CountRow({
  line,
  locked,
  isPending,
  inputRef,
  onSaveCount,
  onSaveNote,
  onAdvanceNext,
  onFocusChange,
}: CountRowProps) {
  const [draft, setDraft] = useState(() => formatCountInput(line.countedQty));
  const [noteDraft, setNoteDraft] = useState(line.note);
  const [noteOpen, setNoteOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [invalidMsg, setInvalidMsg] = useState('');
  const enterBlurGuardRef = useRef(createEnterBlurGuard());

  useEffect(() => {
    if (!focused) {
      setDraft(formatCountInput(line.countedQty));
      setNoteDraft(line.note);
      setInvalidMsg('');
    }
  }, [line.countedQty, line.note, focused]);

  const parsed = parseDecimalInput(draft);
  const liveQty = parsed.ok ? parsed.value : line.countedQty;
  const liveDiff = computeDiff(liveQty, line.systemQty);
  const isDiff = liveDiff !== null && liveDiff !== 0;

  const setRowFocus = (active: boolean) => {
    setFocused(active);
    onFocusChange(line.productId, active);
  };

  const commitCount = (forceSend: boolean) => {
    if (locked) return false;
    const check = parseDecimalInput(draft);
    if (!check.ok) {
      setInvalidMsg(check.error);
      return false;
    }
    setInvalidMsg('');
    // Rời ô mà giá trị vẫn đúng như số cũ thì không gửi; Enter luôn gửi để lấy lại tồn hệ thống.
    if (!forceSend && check.value === line.countedQty) return true;
    if (forceSend && check.value === null && line.countedQty === null) return true;
    onSaveCount(line.productId, check.value);
    return true;
  };

  const commitNote = () => {
    setRowFocus(false);
    if (locked) return;
    setNoteOpen(false);
    const trimmed = noteDraft.trim();
    if (trimmed !== line.note) onSaveNote(line.productId, trimmed);
  };

  let diffCell = null;
  if (liveDiff !== null) {
    diffCell = isDiff ? <b>{formatSigned(liveDiff)}</b> : <span>Khớp</span>;
  }
  const { prefix, model, spec } = splitItemName(line.name);
  const hasNoteLine = noteOpen || Boolean(line.note);

  return (
    <tr className={styles.row}>
      <td className={styles.name}>
        <span>{prefix}</span>
        <b>{model}</b>
        {spec}
      </td>
      <td className={styles.system}>{formatNumber(line.systemQty)}</td>
      <td className={styles.unit}>{unitLabel(line.unit)}</td>

      <td className={styles.count}>
        {locked ? (
          line.countedQty === null ? (
            <span className={styles.uncounted}>Chưa đếm</span>
          ) : (
            <b>{formatNumber(line.countedQty)}</b>
          )
        ) : (
          <>
            <div className={styles.controls}>
              {line.countedQty === null ? (
                <button
                  type="button"
                  className={styles.okBtn}
                  aria-label={`Đúng ${formatNumber(line.systemQty)}, ${line.name}`}
                  data-print="hide"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    enterBlurGuardRef.current.reset();
                    setDraft(formatCountInput(line.systemQty));
                    setInvalidMsg('');
                    onSaveCount(line.productId, line.systemQty);
                  }}
                >
                  Đúng
                </button>
              ) : null}
              <span className={styles.inputBox} data-pending={isPending}>
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="next"
                  autoComplete="off"
                  aria-label={`Số đếm cho ${line.name}`}
                  aria-invalid={invalidMsg ? true : undefined}
                  value={draft}
                  onFocus={() => {
                    enterBlurGuardRef.current.reset();
                    setRowFocus(true);
                  }}
                  onChange={(event) => {
                    enterBlurGuardRef.current.reset();
                    setDraft(event.target.value);
                    if (invalidMsg) setInvalidMsg('');
                  }}
                  onBlur={() => {
                    setRowFocus(false);
                    if (enterBlurGuardRef.current.consumeBlurSkip()) return;
                    commitCount(false);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    if (commitCount(true)) {
                      enterBlurGuardRef.current.markSubmittedByEnter();
                      onAdvanceNext();
                    }
                  }}
                />
                {isPending ? <span className="sr-only">Chưa lưu</span> : null}
              </span>
            </div>
            {invalidMsg ? (
              <p role="alert" className={styles.invalid}>
                {invalidMsg}
              </p>
            ) : null}
          </>
        )}
      </td>

      <td className={styles.diff}>{diffCell}</td>
      <td className={hasNoteLine ? `${styles.note} ${styles.noteLine}` : styles.note}>
        {locked ? (
          line.note
        ) : (
          <NoteControl
            productName={line.name}
            note={line.note}
            draft={noteDraft}
            open={noteOpen}
            suggested={isDiff}
            onOpen={() => setNoteOpen(true)}
            onChange={setNoteDraft}
            onFocus={() => setRowFocus(true)}
            onCommit={commitNote}
          />
        )}
      </td>
      <td className={styles.countedBy}>{line.countedBy ?? ''}</td>
    </tr>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { SheetLine } from '@shared/stocktake';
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

  const showMobileNoteRow = Boolean(line.note || noteOpen || (isDiff && !locked));
  const noteProps = {
    productName: line.name,
    note: line.note,
    noteDraft,
    noteOpen,
    locked,
    isDiff,
    onOpen: () => setNoteOpen(true),
    onChange: setNoteDraft,
    onFocus: () => setRowFocus(true),
    onCommit: commitNote,
  };

  const renderStatus = (mobile: boolean) => {
    if (liveQty === null) return null;
    if (isPending) return <span className={styles.uns}>Chưa lưu</span>;
    if (isDiff && liveDiff !== null) {
      return (
        <span className={`${styles.df} ${styles.dfNe}`}>
          {mobile ? `Lệch ${formatSigned(liveDiff)}` : formatSigned(liveDiff)}
        </span>
      );
    }
    return <span className={`${styles.df} ${styles.dfOk}`}>Khớp</span>;
  };

  return (
    <tr className={styles.row}>
      <td className={styles.nameCell}>{line.name}</td>
      <td className={`${styles.num} ${styles.desktopOnly}`}>{formatNumber(line.systemQty)}</td>

      <td className={`${styles.mobileInfo} ${styles.onlyMobile}`}>
        <span className={styles.sysLine}>
          Hệ thống {formatNumber(line.systemQty)} {line.unit}
        </span>
        {liveQty !== null ? <span className={styles.mobileStatus}>{renderStatus(true)}</span> : null}
      </td>

      <td className={`${styles.num} ${styles.inputCell}`}>
        {locked ? (
          <span className={styles.finalQty}>
            {line.countedQty === null ? '—' : formatNumber(line.countedQty)}
          </span>
        ) : (
          <>
            <span className={styles.controls}>
              {line.countedQty === null ? (
                <button
                  type="button"
                  className={styles.okBtn}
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
              <input
                ref={inputRef}
                type="text"
                inputMode="decimal"
                className={
                  invalidMsg ? `${styles.countInput} ${styles.countInputInvalid}` : styles.countInput
                }
                aria-label={`Số đếm cho ${line.name}`}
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
            </span>
            {invalidMsg ? <div className={styles.errorHint}>{invalidMsg}</div> : null}
          </>
        )}
      </td>

      <td className={`${styles.num} ${styles.desktopOnly}`}>{renderStatus(false)}</td>
      <td className={`${styles.muted} ${styles.desktopOnly}`}>{line.unit}</td>
      <td className={styles.desktopOnly}>
        <NoteControl {...noteProps} hoverFallback />
      </td>
      <td className={`${styles.muted} ${styles.desktopOnly}`}>{line.countedBy ?? ''}</td>

      {showMobileNoteRow ? (
        <td className={`${styles.mobileNoteCell} ${styles.onlyMobile}`}>
          <NoteControl {...noteProps} hoverFallback={false} />
        </td>
      ) : null}
    </tr>
  );
}

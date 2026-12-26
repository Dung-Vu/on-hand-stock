import { useState } from 'react';
import type { Role, User } from '@shared/stocktake';
import { formatDateVN, formatVietnamTime } from '../theme/tet/season';
import styles from './AccountsPage.module.css';

export interface AccountRowProps {
  account: User;
  isSelf: boolean;
  busy: boolean;
  onPatch: (id: number, patch: { password?: string; role?: Role; active?: boolean }) => Promise<void>;
}

function formatLastLogin(iso: string | null): string {
  if (!iso) return 'Chưa đăng nhập';
  return `${formatDateVN(iso)} ${formatVietnamTime(iso)}`;
}

export function AccountRow({ account, isSelf, busy, onPatch }: AccountRowProps) {
  const [resetOpen, setResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [rowError, setRowError] = useState('');

  const handleSavePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 8) {
      setRowError('Mật khẩu mới cần tối thiểu 8 ký tự.');
      return;
    }
    setRowError('');
    try {
      await onPatch(account.id, { password: newPassword });
      setNewPassword('');
      setResetOpen(false);
    } catch (err: unknown) {
      setRowError(err instanceof Error ? err.message : 'Không đặt lại được mật khẩu.');
    }
  };

  return (
    <tr>
      <td>
        <span className={styles.username}>{account.username}</span>
        {isSelf ? <span className={styles.selfTag}>(Bạn)</span> : null}
      </td>
      <td>{account.role === 'admin' ? 'Quản trị' : 'Người đếm'}</td>
      <td>
        <span className={account.active ? styles.statusActive : styles.statusLocked}>
          {account.active ? 'Đang hoạt động' : 'Đã khoá'}
        </span>
      </td>
      <td className={styles.muted}>{formatLastLogin(account.lastLoginAt)}</td>
      <td>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.btn}
            disabled={busy}
            onClick={() => {
              setResetOpen((prev) => !prev);
              setRowError('');
            }}
          >
            Đặt mật khẩu
          </button>
          <button
            type="button"
            className={styles.btn}
            disabled={busy || isSelf}
            onClick={() =>
              void onPatch(account.id, { role: account.role === 'admin' ? 'counter' : 'admin' })
            }
          >
            {account.role === 'admin' ? 'Chuyển Người đếm' : 'Đặt Quản trị'}
          </button>
          <button
            type="button"
            className={styles.btn}
            disabled={busy || isSelf}
            onClick={() => void onPatch(account.id, { active: !account.active })}
          >
            {account.active ? 'Khoá' : 'Mở khoá'}
          </button>
        </div>

        {resetOpen ? (
          <form className={styles.resetRow} onSubmit={handleSavePassword}>
            <label className="sr-only" htmlFor={`reset-${account.id}`}>
              Mật khẩu mới cho {account.username}
            </label>
            <input
              id={`reset-${account.id}`}
              type="password"
              className={styles.resetInput}
              value={newPassword}
              placeholder="Mật khẩu mới (tối thiểu 8 ký tự)"
              autoComplete="new-password"
              disabled={busy}
              onChange={(event) => setNewPassword(event.target.value)}
            />
            <button type="submit" className={styles.primaryBtn} disabled={busy}>
              Lưu
            </button>
            <button
              type="button"
              className={styles.btn}
              disabled={busy}
              onClick={() => {
                setResetOpen(false);
                setNewPassword('');
                setRowError('');
              }}
            >
              Huỷ
            </button>
          </form>
        ) : null}

        {rowError ? (
          <div role="alert" className={styles.alert}>
            {rowError}
          </div>
        ) : null}
      </td>
    </tr>
  );
}

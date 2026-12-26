import { useId, useState } from 'react';
import type { Role, User } from '@shared/stocktake';
import { formatDateVN, formatVietnamTime } from '../theme/tet/season';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import ui from '../ui/ui.module.css';
import { MIN_PASSWORD } from './CreateAccountForm';
import styles from './AccountsPage.module.css';

export interface AccountPatch {
  password?: string;
  role?: Role;
  active?: boolean;
}

export interface AccountRowProps {
  account: User;
  isSelf: boolean;
  onPatch: (id: number, patch: AccountPatch) => Promise<void>;
}

type Action = 'password' | 'role' | 'active';

function formatLastLogin(iso: string | null): string {
  if (!iso) return 'Chưa đăng nhập';
  return `${formatDateVN(iso)} ${formatVietnamTime(iso)}`;
}

export function AccountRow({ account, isSelf, onPatch }: AccountRowProps) {
  const passId = useId();
  const [action, setAction] = useState<Action | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { username, active } = account;
  const isAdmin = account.role === 'admin';
  const roleTarget = isAdmin ? 'Người đếm' : 'Quản trị';

  const open = (next: Action) => {
    setAction(next);
    setNewPassword('');
    setError('');
  };

  const confirm = async () => {
    if (action === 'password' && newPassword.length < MIN_PASSWORD) {
      setError(`Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`);
      return;
    }
    const patch: AccountPatch =
      action === 'password'
        ? { password: newPassword }
        : action === 'role'
          ? { role: isAdmin ? 'counter' : 'admin' }
          : { active: !active };
    setBusy(true);
    setError('');
    try {
      await onPatch(account.id, patch);
      setAction(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không cập nhật được tài khoản.');
    } finally {
      setBusy(false);
    }
  };

  const dialogs: Record<Action, { title: string; label: string; copy?: string }> = {
    password: { title: `Đặt mật khẩu mới cho ${username}`, label: 'Lưu mật khẩu' },
    role: {
      title: `Đổi ${username} thành ${roleTarget}?`,
      label: 'Đổi vai trò',
      copy: isAdmin
        ? 'Người đếm chỉ nhập số đếm và chốt phiếu, không mở lại phiếu hay quản lý tài khoản.'
        : 'Quản trị được mở lại, xoá phiếu đã chốt và quản lý tài khoản.',
    },
    active: active
      ? {
          title: `Khoá tài khoản ${username}?`,
          label: 'Khoá',
          copy: 'Người này sẽ không đăng nhập kiểm kho được nữa. Số đã đếm vẫn giữ nguyên.',
        }
      : {
          title: `Mở khoá tài khoản ${username}?`,
          label: 'Mở khoá',
          copy: 'Người này sẽ đăng nhập kiểm kho lại được bằng mật khẩu cũ.',
        },
  };
  const dialog = dialogs[action ?? 'password'];

  return (
    <tr>
      <td className={styles.username}>
        {username}
        {isSelf ? ' (bạn)' : ''}
      </td>
      <td className={styles.role}>{isAdmin ? 'Quản trị' : 'Người đếm'}</td>
      <td className={styles.status}>
        <span className={`${ui.badge} ${active ? ui.good : ui.neutral}`}>
          {active ? 'Đang dùng' : 'Đã khoá'}
        </span>
      </td>
      <td className={styles.lastLogin}>{formatLastLogin(account.lastLoginAt)}</td>
      <td className={styles.actions}>
        <div>
          <button type="button" className={ui.btn} onClick={() => open('password')}>
            Đặt mật khẩu
          </button>
          <button type="button" className={ui.btn} disabled={isSelf} onClick={() => open('role')}>
            Đổi vai trò
          </button>
          <button type="button" className={ui.btn} disabled={isSelf} onClick={() => open('active')}>
            {active ? 'Khoá' : 'Mở khoá'}
          </button>
        </div>

        <ConfirmDialog
          open={action !== null}
          title={dialog.title}
          confirmLabel={dialog.label}
          busyLabel="Đang lưu…"
          tone={action === 'active' && active ? 'danger' : 'primary'}
          busy={busy}
          onConfirm={() => void confirm()}
          onClose={() => setAction(null)}
        >
          {dialog.copy ? <p>{dialog.copy}</p> : null}
          {action === 'password' ? (
            <div className={ui.field}>
              <label htmlFor={passId}>Mật khẩu mới, ít nhất {MIN_PASSWORD} ký tự</label>
              <input
                id={passId}
                type="password"
                className={ui.input}
                value={newPassword}
                autoComplete="new-password"
                readOnly={busy}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </div>
          ) : null}
          {error ? (
            <p role="alert" className={ui.alert}>
              {error}
            </p>
          ) : null}
        </ConfirmDialog>
      </td>
    </tr>
  );
}

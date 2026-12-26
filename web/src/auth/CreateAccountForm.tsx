import { useId, useState } from 'react';
import type { Role, User } from '@shared/stocktake';
import ui from '../ui/ui.module.css';
import { createUser } from './session';
import styles from './AccountsPage.module.css';

export const MIN_PASSWORD = 8;

export interface CreateAccountFormProps {
  onCreated: (user: User) => void;
}

export function CreateAccountForm({ onCreated }: CreateAccountFormProps) {
  const userId = useId();
  const passId = useId();
  const roleId = useId();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('counter');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const trimmed = username.trim();
    if (!trimmed || password.length < MIN_PASSWORD) {
      setError(
        trimmed ? `Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.` : 'Nhập tên đăng nhập cho tài khoản mới.'
      );
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const created = await createUser({ username: trimmed, password, role });
      setUsername('');
      setPassword('');
      setRole('counter');
      onCreated(created);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không tạo được tài khoản.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className={`${ui.card} ${styles.create}`} onSubmit={handleSubmit}>
      <div className={ui.field}>
        <label htmlFor={userId}>Tên đăng nhập</label>
        <input
          id={userId}
          type="text"
          className={ui.input}
          value={username}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={submitting}
          onChange={(event) => setUsername(event.target.value)}
        />
      </div>

      <div className={ui.field}>
        <label htmlFor={roleId}>Vai trò</label>
        <select
          id={roleId}
          className={ui.input}
          value={role}
          disabled={submitting}
          onChange={(event) => setRole(event.target.value as Role)}
        >
          <option value="counter">Người đếm</option>
          <option value="admin">Quản trị</option>
        </select>
      </div>

      <div className={ui.field}>
        <label htmlFor={passId}>Mật khẩu, ít nhất {MIN_PASSWORD} ký tự</label>
        <input
          id={passId}
          type="password"
          className={ui.input}
          value={password}
          autoComplete="new-password"
          readOnly={submitting}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>

      <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={submitting}>
        {submitting ? 'Đang tạo…' : 'Tạo tài khoản'}
      </button>

      {error ? (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      ) : null}
    </form>
  );
}

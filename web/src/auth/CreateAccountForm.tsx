import { useId, useState } from 'react';
import type { Role, User } from '@shared/stocktake';
import { createUser } from './session';
import styles from './AccountsPage.module.css';

export interface CreateAccountFormProps {
  onCreated: (user: User) => void;
  onError: (message: string) => void;
}

export function CreateAccountForm({ onCreated, onError }: CreateAccountFormProps) {
  const userId = useId();
  const passId = useId();
  const roleId = useId();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('counter');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = username.trim();
    if (!trimmed) {
      onError('Vui lòng nhập tên đăng nhập.');
      return;
    }
    if (password.length < 8) {
      onError('Mật khẩu tối thiểu 8 ký tự.');
      return;
    }

    setSubmitting(true);
    onError('');
    try {
      const created = await createUser({ username: trimmed, password, role });
      setUsername('');
      setPassword('');
      setRole('counter');
      onCreated(created);
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Không tạo được tài khoản.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className={styles.createForm} onSubmit={handleSubmit}>
      <div className={styles.field}>
        <label className={styles.label} htmlFor={userId}>
          Tên đăng nhập
        </label>
        <input
          id={userId}
          type="text"
          className={styles.input}
          value={username}
          autoComplete="off"
          disabled={submitting}
          onChange={(event) => setUsername(event.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor={passId}>
          Mật khẩu (tối thiểu 8 ký tự)
        </label>
        <input
          id={passId}
          type="password"
          className={styles.input}
          value={password}
          autoComplete="new-password"
          disabled={submitting}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor={roleId}>
          Vai trò
        </label>
        <select
          id={roleId}
          className={styles.select}
          value={role}
          disabled={submitting}
          onChange={(event) => setRole(event.target.value as Role)}
        >
          <option value="counter">Người đếm</option>
          <option value="admin">Quản trị</option>
        </select>
      </div>

      <button type="submit" className={styles.primaryBtn} disabled={submitting}>
        {submitting ? 'Đang tạo…' : 'Tạo tài khoản'}
      </button>
    </form>
  );
}

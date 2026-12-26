import { useId, useState } from 'react';
import type { User } from '@shared/stocktake';
import { login } from './session';
import styles from './LoginForm.module.css';

export interface LoginFormProps {
  title?: string;
  description?: string;
  onSuccess?: (user: User) => void;
}

export function LoginForm({
  title = 'Đăng nhập để kiểm kho',
  description = 'Xem tồn kho thì không cần đăng nhập.',
  onSuccess,
}: LoginFormProps) {
  const userId = useId();
  const passId = useId();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const user = await login(username, password);
      onSuccess?.(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Đăng nhập không thành công.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main id="main-content" className={`wrap ${styles.page}`} tabIndex={-1}>
      <section className={styles.card}>
        <h2 className={styles.heading}>{title}</h2>
        <p className={styles.lead}>{description}</p>

        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={userId}>
              Tên đăng nhập
            </label>
            <input
              id={userId}
              type="text"
              className={styles.input}
              value={username}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              disabled={submitting}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor={passId}>
              Mật khẩu
            </label>
            <input
              id={passId}
              type="password"
              className={styles.input}
              value={password}
              autoComplete="current-password"
              disabled={submitting}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {error ? (
            <div role="alert" className={styles.alert}>
              {error}
            </div>
          ) : null}

          <button type="submit" className={styles.submit} disabled={submitting}>
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </form>
      </section>
    </main>
  );
}

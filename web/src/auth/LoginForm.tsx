import { useId, useRef, useState } from 'react';
import type { CompanyKey } from '@shared/catalog';
import type { User } from '@shared/stocktake';
import { HeaderScene } from '../theme/tet/HeaderScene';
import ui from '../ui/ui.module.css';
import { login } from './session';
import styles from './LoginForm.module.css';

export interface LoginFormProps {
  company: CompanyKey;
  isTet: boolean;
  title: string;
  description: string;
  onSuccess?: (user: User) => void;
}

export function LoginForm({ company, isTet, title, description, onSuccess }: LoginFormProps) {
  const userId = useId();
  const passId = useId();
  const passRef = useRef<HTMLInputElement>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!username.trim() || !password) {
      setError('Nhập đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const user = await login(username, password);
      onSuccess?.(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không đăng nhập được, thử lại nhé.');
      passRef.current?.focus();
      passRef.current?.select();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main id="main-content" className={`wrap ${styles.page}`} tabIndex={-1}>
      <section className={`${ui.card} ${styles.card}`} data-tet={isTet}>
        <div className={styles.side}>
          {isTet ? (
            <div className={styles.flowers} aria-hidden="true">
              <HeaderScene company={company} />
            </div>
          ) : null}
          <div className={styles.sideText}>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
        </div>

        <form className={styles.form} onSubmit={handleSubmit} aria-busy={submitting}>
          <div className={ui.field}>
            <label htmlFor={userId}>Tên đăng nhập</label>
            <input
              id={userId}
              name="username"
              type="text"
              className={ui.input}
              value={username}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              readOnly={submitting}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>

          <div className={ui.field}>
            <label htmlFor={passId}>Mật khẩu</label>
            <input
              ref={passRef}
              id={passId}
              name="password"
              type="password"
              className={ui.input}
              value={password}
              autoComplete="current-password"
              enterKeyHint="go"
              readOnly={submitting}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {error ? (
            <p role="alert" className={ui.alert}>
              {error}
            </p>
          ) : null}

          <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={submitting}>
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </form>
      </section>
    </main>
  );
}

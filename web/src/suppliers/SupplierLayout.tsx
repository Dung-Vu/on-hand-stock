import type { ReactNode } from 'react';
import ui from '../ui/ui.module.css';
import styles from './SupplierPage.module.css';

export interface SupplierFailure {
  message: string;
  /** Có thì hiện nút Thử lại; lỗi do nhập sai thì sửa ô nhập chứ không thử lại. */
  retry: (() => void) | null;
}

export interface SupplierLayoutProps {
  title: string;
  /** Câu hiện khi chưa tra gì. */
  hint: string;
  loadingText: string;
  failure: SupplierFailure | null;
  form: ReactNode;
  /** null khi chưa có kết quả. */
  result: ReactNode;
}

/** Khung chung của màn tra nhà cung cấp: ô nhập bên trái, kết quả bên phải. */
export function SupplierLayout({
  title,
  hint,
  loadingText,
  failure,
  form,
  result,
}: SupplierLayoutProps) {
  const idle = !loadingText && !failure && !result;

  return (
    <main id="main-content" className={`wrap ${ui.page}`} tabIndex={-1}>
      <h2 className={ui.heading}>{title}</h2>
      <div className={styles.columns}>
        <section className={`${ui.card} ${styles.forms}`}>{form}</section>

        <section
          className={`${ui.card} ${styles.result}`}
          data-idle={idle}
          aria-label="Kết quả tra"
          aria-live="polite"
          aria-busy={Boolean(loadingText)}
        >
          {loadingText ? (
            <div className={ui.state}>
              <i className={styles.spinner} aria-hidden="true" />
              <p>{loadingText}</p>
            </div>
          ) : failure ? (
            <div className={ui.state}>
              <p>{failure.message}</p>
              {failure.retry ? (
                <button
                  type="button"
                  className={`${ui.btn} ${ui.primary}`}
                  onClick={failure.retry}
                >
                  Thử lại
                </button>
              ) : null}
            </div>
          ) : (
            (result ?? (
              <div className={ui.state}>
                <p className={styles.hint}>{hint}</p>
              </div>
            ))
          )}
        </section>
      </div>
    </main>
  );
}

export interface SupplierResultProps {
  image: string | undefined;
  title: string;
  children: ReactNode;
}

export function SupplierResult({ image, title, children }: SupplierResultProps) {
  return (
    <div className={image ? `${styles.found} ${styles.withImage}` : styles.found}>
      {image ? (
        <img
          key={image}
          src={image}
          alt=""
          onError={(event) => {
            event.currentTarget.style.visibility = 'hidden';
          }}
        />
      ) : null}
      <div className={styles.facts}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

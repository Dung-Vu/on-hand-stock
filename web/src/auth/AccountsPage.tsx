import { useCallback, useEffect, useState } from 'react';
import type { Role, User } from '@shared/stocktake';
import { AccountRow } from './AccountRow';
import { CreateAccountForm } from './CreateAccountForm';
import { LoginForm } from './LoginForm';
import { fetchUsers, updateUser } from './session';
import styles from './AccountsPage.module.css';

export interface AccountsPageProps {
  currentUser: User | null;
  checkingSession: boolean;
  onGoStocktake: () => void;
}

export function AccountsPage({
  currentUser,
  checkingSession,
  onGoStocktake,
}: AccountsPageProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setUsers(await fetchUsers());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách tài khoản.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser?.role === 'admin') void loadUsers();
  }, [currentUser?.id, currentUser?.role, loadUsers]);

  if (checkingSession) {
    return (
      <main id="main-content" className={`wrap ${styles.page}`} tabIndex={-1}>
        <div className={styles.sheet}>
          <div className={styles.stateBox}>
            <p>Đang kiểm tra phiên đăng nhập…</p>
          </div>
        </div>
      </main>
    );
  }

  if (!currentUser) {
    return (
      <LoginForm
        title="Đăng nhập quản trị tài khoản"
        description="Vui lòng đăng nhập bằng tài khoản quản trị để tiếp tục."
      />
    );
  }

  if (currentUser.role !== 'admin') {
    return (
      <main id="main-content" className={`wrap ${styles.page}`} tabIndex={-1}>
        <div className={styles.sheet}>
          <div className={styles.stateBox}>
            <h2 className={styles.heading}>Không có quyền truy cập</h2>
            <p>Chỉ tài khoản Quản trị mới xem và chỉnh sửa được danh sách tài khoản.</p>
            <button type="button" className={styles.primaryBtn} onClick={onGoStocktake}>
              Về trang kiểm kho
            </button>
          </div>
        </div>
      </main>
    );
  }

  const handlePatch = async (
    id: number,
    patch: { password?: string; role?: Role; active?: boolean }
  ) => {
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      const updated = await updateUser(id, patch);
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setNotice(`Đã cập nhật tài khoản “${updated.username}”.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không cập nhật được tài khoản.');
      throw err;
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main id="main-content" className={`wrap ${styles.page}`} tabIndex={-1}>
      <section className={styles.card}>
        <h2 className={styles.heading}>Quản lý tài khoản</h2>
        <p className={styles.lead}>
          Tạo tài khoản mới, đặt lại mật khẩu hoặc khoá quyền truy cập kiểm kho.
        </p>

        <CreateAccountForm
          onCreated={(created) => {
            setUsers((prev) => [...prev, created]);
            setNotice(`Đã tạo tài khoản “${created.username}”.`);
          }}
          onError={(msg) => {
            setError(msg);
            if (msg) setNotice('');
          }}
        />

        {error ? (
          <div role="alert" className={styles.alert}>
            {error}
          </div>
        ) : null}
        {notice ? (
          <div role="status" className={styles.okNotice}>
            {notice}
          </div>
        ) : null}
      </section>

      <section className={styles.sheet}>
        {loading ? (
          <div className={styles.stateBox}>
            <p>Đang tải danh sách tài khoản…</p>
          </div>
        ) : users.length === 0 ? (
          <div className={styles.stateBox}>
            <p>Chưa có tài khoản nào.</p>
            <button type="button" className={styles.primaryBtn} onClick={() => void loadUsers()}>
              Tải lại
            </button>
          </div>
        ) : (
          <table className={styles.table}>
            <caption className="sr-only">Danh sách tài khoản kiểm kho</caption>
            <thead>
              <tr>
                <th scope="col">Tài khoản</th>
                <th scope="col">Vai trò</th>
                <th scope="col">Tình trạng</th>
                <th scope="col">Đăng nhập gần nhất</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {users.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  isSelf={account.id === currentUser.id}
                  busy={busyId === account.id}
                  onPatch={handlePatch}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

export default AccountsPage;

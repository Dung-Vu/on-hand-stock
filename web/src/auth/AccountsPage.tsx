import { useCallback, useEffect, useState } from 'react';
import type { CompanyKey } from '@shared/catalog';
import type { User } from '@shared/stocktake';
import ui from '../ui/ui.module.css';
import { AccountRow, type AccountPatch } from './AccountRow';
import { CreateAccountForm } from './CreateAccountForm';
import { LoginForm } from './LoginForm';
import { fetchUsers, updateUser } from './session';
import styles from './AccountsPage.module.css';

export interface AccountsPageProps {
  company: CompanyKey;
  isTet: boolean;
  currentUser: User | null;
  checkingSession: boolean;
  onGoStocktake: () => void;
}

export function AccountsPage({
  company,
  isTet,
  currentUser,
  checkingSession,
  onGoStocktake,
}: AccountsPageProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const isAdmin = currentUser?.role === 'admin';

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
    if (isAdmin) void loadUsers();
  }, [currentUser?.id, isAdmin, loadUsers]);

  if (!checkingSession && !currentUser) {
    return (
      <LoginForm
        company={company}
        isTet={isTet}
        title="Quản lý tài khoản"
        description="Đăng nhập bằng tài khoản quản trị để tiếp tục."
      />
    );
  }

  if (checkingSession || !isAdmin) {
    return (
      <main id="main-content" className={`wrap ${ui.page}`} tabIndex={-1}>
        <div className={`${ui.card} ${ui.state}`}>
          <p>{checkingSession ? 'Đang kiểm tra đăng nhập…' : 'Chỉ quản trị mới xem được tài khoản.'}</p>
          {checkingSession ? null : (
            <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onGoStocktake}>
              Về kiểm kho
            </button>
          )}
        </div>
      </main>
    );
  }

  const handlePatch = async (id: number, patch: AccountPatch) => {
    setNotice('');
    const updated = await updateUser(id, patch);
    setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    setNotice(`Đã cập nhật ${updated.username}.`);
  };

  return (
    <main id="main-content" className={`wrap ${ui.page}`} tabIndex={-1}>
      <div className={styles.head}>
        <h2 className={ui.heading}>Tài khoản</h2>
        <p role="status">{notice}</p>
      </div>

      <CreateAccountForm
        onCreated={(created) => {
          setUsers((prev) => [...prev, created]);
          setNotice(`Đã tạo tài khoản ${created.username}.`);
        }}
      />

      <section className={`${ui.card} ${styles.list}`}>
        {loading || error || users.length === 0 ? (
          <div className={ui.state} role={error ? 'alert' : 'status'}>
            <p>{loading ? 'Đang tải tài khoản…' : error || 'Chưa có tài khoản nào.'}</p>
            {loading ? null : (
              <button
                type="button"
                className={`${ui.btn} ${ui.primary}`}
                onClick={() => void loadUsers()}
              >
                Thử lại
              </button>
            )}
          </div>
        ) : (
          <table className={`${ui.table} ${styles.table}`}>
            <caption className="sr-only">Danh sách tài khoản kiểm kho</caption>
            <thead>
              <tr>
                <th scope="col">Tài khoản</th>
                <th scope="col">Vai trò</th>
                <th scope="col">Tình trạng</th>
                <th scope="col">Đăng nhập gần nhất</th>
                <th scope="col">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  isSelf={account.id === currentUser?.id}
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

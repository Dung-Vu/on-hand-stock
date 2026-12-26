import type { CompanyKey } from '@shared/catalog';
import type { User } from '@shared/stocktake';
import { LoginForm } from '../auth/LoginForm';
import ui from '../ui/ui.module.css';
import { SheetListPage } from './SheetListPage';
import { SheetPage } from './SheetPage';

export interface StocktakeWorkspaceProps {
  company: CompanyKey;
  isTet: boolean;
  user: User | null;
  checkingSession: boolean;
  sheetId: number | null;
  warehouses: readonly string[];
  onOpenSheet: (sheetId: number) => void;
  onBackToList: () => void;
}

export function StocktakeWorkspace({
  company,
  isTet,
  user,
  checkingSession,
  sheetId,
  warehouses,
  onOpenSheet,
  onBackToList,
}: StocktakeWorkspaceProps) {
  if (checkingSession) {
    return (
      <main id="main-content" className={`wrap ${ui.page}`} tabIndex={-1}>
        <div className={`${ui.card} ${ui.state}`} role="status">
          <p>Đang kiểm tra đăng nhập…</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <LoginForm
        company={company}
        isTet={isTet}
        title="Kiểm kho"
        description="Đăng nhập để đếm hàng. Xem tồn kho thì không cần đăng nhập."
      />
    );
  }

  if (sheetId !== null) {
    return <SheetPage sheetId={sheetId} user={user} onBack={onBackToList} />;
  }

  return <SheetListPage warehouses={warehouses} onOpenSheet={onOpenSheet} />;
}

export default StocktakeWorkspace;

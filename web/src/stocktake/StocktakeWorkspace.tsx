import type { User } from '@shared/stocktake';
import { LoginForm } from '../auth/LoginForm';
import { SheetListPage } from './SheetListPage';
import { SheetPage } from './SheetPage';

export interface StocktakeWorkspaceProps {
  user: User | null;
  checkingSession: boolean;
  sheetId: number | null;
  isTet: boolean;
  warehouses: readonly string[];
  onOpenSheet: (sheetId: number) => void;
  onBackToList: () => void;
}

export function StocktakeWorkspace({
  user,
  checkingSession,
  sheetId,
  isTet,
  warehouses,
  onOpenSheet,
  onBackToList,
}: StocktakeWorkspaceProps) {
  if (checkingSession) {
    return (
      <main id="main-content" className="wrap" style={{ paddingTop: 24 }} tabIndex={-1}>
        <p>Đang kiểm tra phiên đăng nhập…</p>
      </main>
    );
  }

  if (!user) {
    return <LoginForm />;
  }

  if (sheetId !== null) {
    return <SheetPage sheetId={sheetId} user={user} isTet={isTet} onBack={onBackToList} />;
  }

  return <SheetListPage warehouses={warehouses} onOpenSheet={onOpenSheet} />;
}

export default StocktakeWorkspace;

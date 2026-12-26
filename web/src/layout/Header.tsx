import { useEffect } from 'react';
import type { CompanyKey } from '@shared/catalog';
import type { User } from '@shared/stocktake';
import type { WarehouseOption } from '../catalog/select';
import { Countdown } from '../theme/tet/Countdown';
import { HeaderScene } from '../theme/tet/HeaderScene';
import type { SeasonInfo } from '../theme/tet/season';
import type { AppUrlState, ScreenKey } from '../url-state';
import { CompanySwitch } from './CompanySwitch';
import { MainNav } from './MainNav';
import { SearchBox } from './SearchBox';
import { UserMenu } from './UserMenu';
import { WarehousePills, WarehouseSelect } from './WarehousePicker';
import { BAR_HEIGHT, useStuckBar } from './useStuckBar';
import styles from './Header.module.css';

export interface HeaderProps {
  urlState: AppUrlState;
  season: SeasonInfo;
  user: User | null;
  /** null khi số liệu chưa về. */
  warehouses: readonly WarehouseOption[] | null;
  companyTotal: number;
  onCompanyChange: (company: CompanyKey) => void;
  onScreenChange: (screen: ScreenKey) => void;
  onWarehouseChange: (warehouse: string) => void;
  onSearchChange: (q: string) => void;
  onLogout: () => void;
}

export function Header({
  urlState,
  season,
  user,
  warehouses,
  companyTotal,
  onCompanyChange,
  onScreenChange,
  onWarehouseChange,
  onSearchChange,
  onLogout,
}: HeaderProps) {
  const { company, screen, warehouse, q, category, status, discontinued } = urlState;
  const isStock = screen === 'stock';
  const { stuck, topRef, rowRef, barRef } = useStuckBar(isStock);

  // Đổi kho, nhóm hay từ khoá khi đang ở giữa bảng: đưa về dòng đầu của kết quả mới.
  useEffect(() => {
    const bottom = rowRef.current?.getBoundingClientRect().bottom;
    if (bottom !== undefined && bottom < BAR_HEIGHT) {
      window.scrollTo(0, Math.ceil(window.scrollY + bottom - BAR_HEIGHT) + 1);
    }
  }, [rowRef, company, warehouse, category, status, discontinued, q]);

  const countdown = season.isTet ? (
    <Countdown season={season} company={company} compact={!isStock} />
  ) : null;
  const picker = { warehouses, companyTotal, active: warehouse, onSelect: onWarehouseChange };

  return (
    <>
      <a href="#main-content" className="skip-link">
        Chuyển tới nội dung chính
      </a>

      <header className={isStock ? styles.header : `${styles.header} ${styles.compact}`}>
        {season.isTet ? (
          <div className={styles.scene}>
            <HeaderScene company={company} />
          </div>
        ) : null}

        <div className={`wrap ${styles.inner}`}>
          <div className={styles.top}>
            <h1>Kho Bonario</h1>
            <CompanySwitch company={company} onChange={onCompanyChange} />
            <MainNav urlState={urlState} placement="top" onScreenChange={onScreenChange} />
            {isStock ? null : countdown}
            {user ? (
              <UserMenu
                user={user}
                activeAccounts={screen === 'accounts'}
                onOpenAccounts={() => onScreenChange('accounts')}
                onLogout={onLogout}
              />
            ) : null}
          </div>

          {isStock ? (
            <div className={styles.main}>
              <div ref={topRef} className={styles.search} inert={stuck}>
                <SearchBox value={q} active={!stuck} onChange={onSearchChange} />
              </div>
              {countdown}
            </div>
          ) : null}
        </div>
      </header>

      {isStock ? (
        <>
          <div ref={rowRef} className={styles.warehouses} inert={stuck} data-print="hide">
            <WarehousePills {...picker} />
          </div>
          <div
            ref={barRef}
            className={styles.bar}
            data-stuck={stuck}
            inert={!stuck}
            data-print="hide"
          >
            <div className={`wrap ${styles.barInner}`}>
              <SearchBox value={q} active={stuck} onChange={onSearchChange} />
              <WarehousePills {...picker} />
              <WarehouseSelect {...picker} />
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}

import type { CompanyKey } from '@shared/catalog';
import type { User } from '@shared/stocktake';
import type { WarehouseOption } from '../catalog/select';
import { BlocCalendar } from '../theme/tet/BlocCalendar';
import { Branch } from '../theme/tet/Branch';
import type { SeasonInfo } from '../theme/tet/season';
import { serializeUrlState, type AppUrlState, type ScreenKey } from '../url-state';
import { CompanySwitch } from './CompanySwitch';
import { SearchBox } from './SearchBox';
import { UserMenu } from './UserMenu';
import { WarehouseTabs } from './WarehouseTabs';
import styles from './Band.module.css';

export interface BandProps {
  urlState: AppUrlState;
  season: SeasonInfo;
  user: User | null;
  warehouses: readonly WarehouseOption[];
  companyTotal: number;
  onCompanyChange: (company: CompanyKey) => void;
  onScreenChange: (screen: ScreenKey) => void;
  onWarehouseChange: (warehouse: string) => void;
  onSearchChange: (q: string) => void;
  onLogout: () => void;
}

export function Band({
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
}: BandProps) {
  const { company, screen, warehouse, q } = urlState;
  const flowerKind = company === 'bonario' ? 'mai' : 'dao';
  const showStockBar = screen === 'stock';

  const navHref = (targetScreen: ScreenKey) => {
    const nextSearch = serializeUrlState({
      ...urlState,
      screen: targetScreen,
      sheetId: null,
      warehouse: targetScreen === 'stock' ? urlState.warehouse : '',
      category: targetScreen === 'stock' ? urlState.category : '',
      status: targetScreen === 'stock' ? urlState.status : '',
      discontinued: targetScreen === 'stock' ? urlState.discontinued : false,
      q: targetScreen === 'stock' ? urlState.q : '',
    });
    return nextSearch || '/';
  };

  const handleNavClick = (event: React.MouseEvent<HTMLAnchorElement>, target: ScreenKey) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onScreenChange(target);
  };

  return (
    <header
      className={showStockBar ? styles.band : `${styles.band} ${styles.bandCompact}`}
      data-print="hide"
    >
      <a href="#main-content" className="skip-link">
        Chuyển tới nội dung chính
      </a>
      {season.isTet ? (
        <div className={styles.artClip}>
          <Branch key={company} kind={flowerKind} />
        </div>
      ) : null}
      <div className="wrap">
        <div className={showStockBar ? styles.top : `${styles.top} ${styles.topCompact}`}>
          <h1 className={styles.brand}>Kho Bonario</h1>
          <CompanySwitch company={company} isTet={season.isTet} onChange={onCompanyChange} />
          <div className={styles.navRow}>
            <nav className={styles.nav} aria-label="Mục chính">
              <a
                href={navHref('stock')}
                className={styles.navLink}
                aria-current={screen === 'stock' ? 'page' : undefined}
                onClick={(event) => handleNavClick(event, 'stock')}
              >
                Tồn kho
              </a>
              <a
                href={navHref('stocktake')}
                className={styles.navLink}
                aria-current={screen === 'stocktake' ? 'page' : undefined}
                onClick={(event) => handleNavClick(event, 'stocktake')}
              >
                Kiểm kho
              </a>
              {company === 'bonario' ? (
                <>
                  <a
                    href={navHref('arte')}
                    className={styles.navLink}
                    aria-current={screen === 'arte' ? 'page' : undefined}
                    onClick={(event) => handleNavClick(event, 'arte')}
                  >
                    <span className={styles.wideOnly}>Tra </span>ARTE
                  </a>
                  <a
                    href={navHref('sandberg')}
                    className={styles.navLink}
                    aria-current={screen === 'sandberg' ? 'page' : undefined}
                    onClick={(event) => handleNavClick(event, 'sandberg')}
                  >
                    <span className={styles.wideOnly}>Tra </span>Sandberg
                  </a>
                </>
              ) : null}
            </nav>

            {user ? (
              <UserMenu
                user={user}
                activeAccounts={screen === 'accounts'}
                onOpenAccounts={() => onScreenChange('accounts')}
                onLogout={onLogout}
              />
            ) : null}
          </div>
        </div>

        {showStockBar ? (
          <>
            <div className={styles.mid}>
              <SearchBox value={q} onChange={onSearchChange} />
              {season.isTet ? <BlocCalendar season={season} /> : null}
            </div>
            <WarehouseTabs
              warehouses={warehouses}
              companyTotal={companyTotal}
              activeWarehouse={warehouse}
              isTet={season.isTet}
              onSelect={onWarehouseChange}
            />
          </>
        ) : null}
      </div>
    </header>
  );
}

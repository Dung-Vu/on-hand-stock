import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CompanyKey } from '@shared/catalog';
import type { User } from '@shared/stocktake';
import type { WarehouseOption } from '../catalog/select';
import type { SeasonInfo } from '../theme/tet/season';
import { TetPanel } from '../theme/tet/TetPanel';
import type { AppUrlState, ScreenKey } from '../url-state';
import { CompanySwitch } from './CompanySwitch';
import { MainNav } from './MainNav';
import { SearchBox } from './SearchBox';
import { UserMenu } from './UserMenu';
import { WarehouseTabs } from './WarehouseTabs';
import styles from './Band.module.css';

export interface BandProps {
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

interface FocusSpot {
  key: string;
  selection: [number | null, number | null] | null;
}

function readFocusSpot(): FocusSpot | null {
  const node = document.activeElement;
  if (!(node instanceof HTMLElement) || !node.dataset.focusKey) return null;
  return {
    key: node.dataset.focusKey,
    selection: node instanceof HTMLInputElement ? [node.selectionStart, node.selectionEnd] : null,
  };
}

/** Dải đầu và thanh dính là hai bản của cùng ô tìm, tab kho: đổi bản thì chuyển luôn chỗ đang gõ. */
function useStuckBar(enabled: boolean) {
  const [stuck, setStuck] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<FocusSpot | null>(null);

  useEffect(() => {
    const header = headerRef.current;
    if (!enabled || !header) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      spotRef.current = readFocusSpot();
      setStuck(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(header);
    return () => {
      observer.disconnect();
      setStuck(false);
    };
  }, [enabled]);

  useLayoutEffect(() => {
    const spot = spotRef.current;
    spotRef.current = null;
    if (!spot) return;
    const target = [
      ...((stuck ? barRef : headerRef).current?.querySelectorAll<HTMLElement>('[data-focus-key]') ??
        []),
    ].find((node) => node.dataset.focusKey === spot.key);
    target?.focus({ preventScroll: true });
    if (spot.selection && target instanceof HTMLInputElement) {
      target.setSelectionRange(...spot.selection);
    }
  }, [stuck]);

  return { stuck, headerRef, barRef };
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
  const { company, screen, warehouse, q, category, status, discontinued } = urlState;
  const isStock = screen === 'stock';
  const { stuck, headerRef, barRef } = useStuckBar(isStock);

  // Đổi kho, nhóm hay từ khoá khi đang ở giữa bảng: đưa về dòng đầu của kết quả mới.
  useEffect(() => {
    const header = headerRef.current;
    if (header && header.getBoundingClientRect().bottom < 0) {
      window.scrollTo(0, header.offsetHeight + 1);
    }
  }, [headerRef, company, warehouse, category, status, discontinued, q]);

  const tools = (active: boolean) => (
    <>
      <SearchBox value={q} active={active} onChange={onSearchChange} />
      <WarehouseTabs
        warehouses={warehouses}
        companyTotal={companyTotal}
        activeWarehouse={warehouse}
        onSelect={onWarehouseChange}
      />
    </>
  );

  return (
    <>
      <a href="#main-content" className="skip-link">
        Chuyển tới nội dung chính
      </a>
      <header
        ref={headerRef}
        className={isStock ? styles.header : `${styles.header} ${styles.compact}`}
        data-tet={season.isTet}
      >
        <div className={styles.brand}>
          <h1>
            <span>Kho</span> <span>Bonario</span>
          </h1>
          {season.line ? <p className={styles.seasonLine}>{season.line}</p> : null}
        </div>

        <div className={styles.middle}>
          <div className={styles.top}>
            <CompanySwitch company={company} onChange={onCompanyChange} />
            <div className={styles.topEnd}>
              <MainNav urlState={urlState} placement="top" onScreenChange={onScreenChange} />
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
          {isStock ? (
            <div className={styles.tools} inert={stuck}>
              {tools(!stuck)}
            </div>
          ) : null}
        </div>

        {isStock ? <TetPanel company={company} season={season} /> : null}
      </header>

      {isStock ? (
        <div ref={barRef} className={styles.bar} data-stuck={stuck} data-print="hide">
          <p className={styles.barBrand} aria-hidden="true">
            Kho Bonario
          </p>
          <div className={styles.barTools}>{tools(stuck)}</div>
        </div>
      ) : null}
    </>
  );
}

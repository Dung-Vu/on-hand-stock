import {
  Suspense,
  lazy,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import type { CompanyKey, StockItem } from '@shared/catalog';
import { useCatalog } from './api/useCatalog';
import { useSession } from './auth/session';
import { CatalogPage } from './catalog/CatalogPage';
import { selectCatalog, tokenizeQuery } from './catalog/select';
import { Header } from './layout/Header';
import { MainNav } from './layout/MainNav';
import { getSeasonInfo } from './theme/tet/season';
import {
  parseUrlState,
  readSavedCompany,
  saveCompany,
  updateBrowserUrl,
  type AppUrlState,
  type ScreenKey,
} from './url-state';
import styles from './App.module.css';

// Tách kiểm kho, tài khoản và trang nhà cung cấp thành chunk riêng để JS tải lần đầu <= 90 KB gzip.
const StocktakeWorkspace = lazy(() => import('./stocktake/StocktakeWorkspace'));
const AccountsPage = lazy(() => import('./auth/AccountsPage'));
const ArtePage = lazy(() =>
  import('./suppliers/ArtePage').then((mod) => ({ default: mod.ArtePage }))
);
const SandbergPage = lazy(() =>
  import('./suppliers/SandbergPage').then((mod) => ({ default: mod.SandbergPage }))
);

// Trùng --accent-strong trong tokens.css để thanh trạng thái điện thoại liền màu với header.
const THEME_COLORS: Record<CompanyKey, string> = {
  bonario: '#96190f',
  ordinaire: '#175236',
};

// Cánh hoa rơi chỉ để trang trí nên tải sau, không tính vào JS lần đầu.
const Petals = lazy(() => import('./theme/tet/Petals').then((mod) => ({ default: mod.Petals })));

const NO_ITEMS: readonly StockItem[] = [];

function getPageTitle(state: AppUrlState): string {
  const companyLabel = state.company === 'bonario' ? 'Bonario' : 'Ordinaire';
  if (state.screen === 'stocktake') return 'Kiểm kho — Kho Bonario';
  if (state.screen === 'accounts') return 'Tài khoản — Kho Bonario';
  if (state.screen === 'arte') return 'Tra ARTE — Kho Bonario';
  if (state.screen === 'sandberg') return 'Tra Sandberg — Kho Bonario';
  return state.warehouse ? `${state.warehouse} — Kho ${companyLabel}` : `Kho ${companyLabel}`;
}

export function App() {
  const [initial] = useState(() => parseUrlState(window.location.search, readSavedCompany()));
  const [urlState, setUrlState] = useState<AppUrlState>(initial.state);
  const catalogState = useCatalog();
  const session = useSession();

  useEffect(() => {
    if (initial.needsRewrite) updateBrowserUrl(initial.state, 'replace');
  }, [initial]);

  useEffect(() => {
    const onPopState = () => {
      const { state } = parseUrlState(window.location.search, readSavedCompany());
      setUrlState(state);
      saveCompany(state.company);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const season = useMemo(
    () => getSeasonInfo(new Date(), urlState.seasonOverride),
    [urlState.seasonOverride]
  );

  // Đặt trước khi vẽ để mở thẳng trang Ordinaire không loé màu đỏ của Bonario.
  useLayoutEffect(() => {
    document.body.dataset.company = urlState.company;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLORS[urlState.company]);
    document.title = getPageTitle(urlState);
  }, [urlState]);

  const { screen } = urlState;
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  const commit = useCallback(
    (patch: (prev: AppUrlState) => AppUrlState, mode: 'push' | 'replace' = 'push') => {
      setUrlState((prev) => {
        const next = patch(prev);
        updateBrowserUrl(next, mode);
        return next;
      });
    },
    []
  );

  const handleCompanyChange = useCallback(
    (company: CompanyKey) => {
      saveCompany(company);
      commit((prev) => ({
        ...prev,
        company,
        screen:
          company === 'ordinaire' && (prev.screen === 'arte' || prev.screen === 'sandberg')
            ? 'stock'
            : prev.screen,
        warehouse: '',
        category: '',
        status: '',
        discontinued: false,
      }));
    },
    [commit]
  );

  const deferredQ = useDeferredValue(urlState.q);
  const searchTokens = useMemo(() => tokenizeQuery(deferredQ), [deferredQ]);
  const allItems = catalogState.data?.items ?? NO_ITEMS;

  const selection = useMemo(
    () =>
      selectCatalog(allItems, {
        company: urlState.company,
        warehouse: urlState.warehouse,
        category: urlState.category,
        status: urlState.status,
        discontinued: urlState.discontinued,
        q: deferredQ,
      }),
    [allItems, urlState.company, urlState.warehouse, urlState.category, urlState.status, urlState.discontinued, deferredQ]
  );

  const allWarehouseNames = useMemo(() => {
    const names = new Set<string>();
    for (const item of allItems) names.add(item.warehouse);
    return [...names].sort(
      (a, b) => Number(a === 'Kho Vải') - Number(b === 'Kho Vải') || a.localeCompare(b, 'vi')
    );
  }, [allItems]);

  const fallback = (
    <main id="main-content" className="wrap" style={{ paddingBlock: 24 }} tabIndex={-1}>
      <p>Đang tải trang…</p>
    </main>
  );

  const changeScreen = (next: ScreenKey) =>
    commit((prev) => ({ ...prev, screen: next, sheetId: null }));

  return (
    <div className={styles.app}>
      {season.isTet ? (
        <div className={styles.petals} aria-hidden="true" data-print="hide">
          <Suspense>
            <Petals company={urlState.company} />
          </Suspense>
        </div>
      ) : null}

      <Header
        urlState={urlState}
        season={season}
        user={session.user}
        warehouses={catalogState.data ? selection.warehouses : null}
        companyTotal={selection.companyTotal}
        onCompanyChange={handleCompanyChange}
        onScreenChange={changeScreen}
        onWarehouseChange={(warehouse) => commit((prev) => ({ ...prev, warehouse, category: '' }))}
        onSearchChange={(q) => commit((prev) => ({ ...prev, q }), 'replace')}
        onLogout={session.logout}
      />

      <div className={styles.content}>
        {screen === 'stock' ? (
          <CatalogPage
            urlState={urlState}
            selection={selection}
            searchTokens={searchTokens}
            catalog={catalogState.data}
            refreshing={catalogState.refreshing}
            error={catalogState.error}
            isTet={season.isTet}
            onFilterChange={(patch) => commit((prev) => ({ ...prev, ...patch }))}
            onRefresh={catalogState.refresh}
            onReload={catalogState.reload}
          />
        ) : (
          <Suspense fallback={fallback}>
            {screen === 'stocktake' ? (
              <StocktakeWorkspace
                company={urlState.company}
                isTet={season.isTet}
                user={session.user}
                checkingSession={session.checking}
                sheetId={urlState.sheetId}
                warehouses={allWarehouseNames}
                onOpenSheet={(sheetId) =>
                  commit((prev) => ({ ...prev, screen: 'stocktake', sheetId }))
                }
                onBackToList={() =>
                  commit((prev) => ({ ...prev, screen: 'stocktake', sheetId: null }))
                }
              />
            ) : screen === 'accounts' ? (
              <AccountsPage
                company={urlState.company}
                isTet={season.isTet}
                currentUser={session.user}
                checkingSession={session.checking}
                onGoStocktake={() => changeScreen('stocktake')}
              />
            ) : screen === 'arte' ? (
              <ArtePage />
            ) : (
              <SandbergPage />
            )}
          </Suspense>
        )}
      </div>

      <MainNav urlState={urlState} placement="bottom" onScreenChange={changeScreen} />
    </div>
  );
}

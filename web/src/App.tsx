import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { CompanyKey } from '@shared/catalog';
import { useCatalog } from './api/useCatalog';
import { CatalogPage } from './catalog/CatalogPage';
import { selectCatalog } from './catalog/select';
import { Band } from './layout/Band';
import { ArtePage } from './suppliers/ArtePage';
import { SandbergPage } from './suppliers/SandbergPage';
import { getSeasonInfo } from './theme/tet/season';
import {
  parseUrlState,
  readSavedCompany,
  saveCompany,
  updateBrowserUrl,
  type AppUrlState,
} from './url-state';

const THEME_COLORS: Record<string, string> = {
  'bonario:tet': '#A9161D',
  'ordinaire:tet': '#1C4937',
  'bonario:thuong': '#26231F',
  'ordinaire:thuong': '#1C4937',
};

export function App() {
  const [initial] = useState(() => parseUrlState(window.location.search, readSavedCompany()));
  const [urlState, setUrlState] = useState<AppUrlState>(initial.state);
  const catalogState = useCatalog();

  // Đổi link cũ (?company=...&warehouse=...) sang dạng ngắn mới mà không thêm bước Back thừa.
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

  useEffect(() => {
    document.body.dataset.company = urlState.company;
    document.body.dataset.season = season.mode;

    const themeColor = THEME_COLORS[`${urlState.company}:${season.mode}`] ?? '#A9161D';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor);

    const companyLabel = urlState.company === 'bonario' ? 'Bonario' : 'Ordinaire';
    if (urlState.screen === 'arte') document.title = 'Tra ARTE — Kho Bonario';
    else if (urlState.screen === 'sandberg') document.title = 'Tra Sandberg — Kho Bonario';
    else if (urlState.warehouse) document.title = `${urlState.warehouse} — Kho ${companyLabel}`;
    else document.title = `Kho ${companyLabel}`;
  }, [urlState.company, urlState.screen, urlState.warehouse, season.mode]);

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
        screen: company === 'ordinaire' ? 'stock' : prev.screen,
        warehouse: '',
        category: '',
        status: '',
        discontinued: false,
      }));
    },
    [commit]
  );

  const deferredQ = useDeferredValue(urlState.q);
  const allItems = catalogState.data?.items ?? [];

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
    [
      allItems,
      urlState.company,
      urlState.warehouse,
      urlState.category,
      urlState.status,
      urlState.discontinued,
      deferredQ,
    ]
  );

  return (
    <>
      <Band
        urlState={urlState}
        season={season}
        warehouses={selection.warehouses}
        companyTotal={selection.companyTotal}
        onCompanyChange={handleCompanyChange}
        onScreenChange={(screen) => commit((prev) => ({ ...prev, screen }))}
        onWarehouseChange={(warehouse) => commit((prev) => ({ ...prev, warehouse, category: '' }))}
        onSearchChange={(q) => commit((prev) => ({ ...prev, q }), 'replace')}
      />

      {urlState.screen === 'arte' && urlState.company === 'bonario' ? (
        <ArtePage />
      ) : urlState.screen === 'sandberg' && urlState.company === 'bonario' ? (
        <SandbergPage />
      ) : (
        <CatalogPage
          urlState={urlState}
          selection={selection}
          catalog={catalogState.data}
          loading={catalogState.loading}
          refreshing={catalogState.refreshing}
          error={catalogState.error}
          isTet={season.isTet}
          onCategoryChange={(category) => commit((prev) => ({ ...prev, category }))}
          onStatusChange={(status) => commit((prev) => ({ ...prev, status }))}
          onDiscontinuedToggle={(discontinued) => commit((prev) => ({ ...prev, discontinued }))}
          onSearchAllWarehouses={() =>
            commit((prev) => ({ ...prev, warehouse: '', category: '', status: '' }))
          }
          onClearFilters={() =>
            commit((prev) => ({ ...prev, q: '', category: '', status: '', discontinued: false }))
          }
          onRefresh={catalogState.refresh}
          onReload={catalogState.reload}
        />
      )}
    </>
  );
}

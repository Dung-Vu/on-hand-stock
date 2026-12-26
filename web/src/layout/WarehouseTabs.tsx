import { useEffect, useRef } from 'react';
import type { WarehouseOption } from '../catalog/select';
import styles from './WarehouseTabs.module.css';

export interface WarehouseTabsProps {
  warehouses: readonly WarehouseOption[];
  companyTotal: number;
  activeWarehouse: string;
  isTet: boolean;
  onSelect: (warehouse: string) => void;
}

export function WarehouseTabs({
  warehouses,
  companyTotal,
  activeWarehouse,
  isTet,
  onSelect,
}: WarehouseTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const options = [{ name: '', label: 'Tất cả', count: companyTotal }].concat(
    warehouses.map((w) => ({ name: w.name, label: w.name, count: w.count }))
  );

  const activeIndex = Math.max(
    0,
    options.findIndex((item) => item.name === activeWarehouse)
  );

  // Tự cuộn tab kho đang chọn vào tầm nhìn khi mở link trực tiếp hoặc đổi kho.
  useEffect(() => {
    const node = tabRefs.current[activeIndex];
    if (!node || typeof node.scrollIntoView !== 'function') return;
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({
      behavior: reduce ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'center',
    });
  }, [activeIndex, activeWarehouse]);

  const tabClass = `${styles.tab} ${isTet ? styles.tabTet : styles.tabRegular}`;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % options.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + options.length) % options.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = options.length - 1;
    if (nextIdx === null) return;

    event.preventDefault();
    const target = options[nextIdx];
    if (target) {
      onSelect(target.name);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div className={styles.tabs} role="tablist" aria-label="Kho hàng">
      {options.map((opt, idx) => {
        const selected = opt.name === activeWarehouse;
        return (
          <button
            key={opt.name || '__all__'}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className={tabClass}
            onClick={() => onSelect(opt.name)}
            onKeyDown={(event) => handleKeyDown(event, idx)}
          >
            <span>{opt.label}</span>
            <span className={styles.count}>{opt.count}</span>
          </button>
        );
      })}
    </div>
  );
}

import { useLayoutEffect, useRef } from 'react';
import type { WarehouseOption } from '../catalog/select';
import styles from './WarehouseTabs.module.css';

const LOADING_TAB_COUNT = 4;

export interface WarehouseTabsProps {
  /** null khi số liệu chưa về: giữ chỗ các ngăn, không ghi số 0. */
  warehouses: readonly WarehouseOption[] | null;
  companyTotal: number;
  activeWarehouse: string;
  onSelect: (warehouse: string) => void;
}

export function WarehouseTabs({
  warehouses,
  companyTotal,
  activeWarehouse,
  onSelect,
}: WarehouseTabsProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const loading = warehouses === null;
  const named = warehouses ?? (activeWarehouse ? [{ name: activeWarehouse, count: 0 }] : []);
  const options = [{ name: '', count: companyTotal }, ...named];
  const placeholders = loading ? LOADING_TAB_COUNT - options.length : 0;

  // Điện thoại: hàng kho trượt ngang, kho đang chọn phải nằm trong tầm nhìn.
  // Tự tính scrollLeft vì scrollIntoView sẽ kéo luôn cả trang khi dải đầu đã cuộn khuất.
  useLayoutEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !tab || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft = tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2;
  }, [activeWarehouse, warehouses]);

  return (
    <div ref={listRef} className={styles.tabs} role="group" aria-label="Kho hàng">
      {options.map(({ name, count }) => (
        <button
          key={name}
          type="button"
          aria-pressed={name === activeWarehouse}
          data-focus-key={`kho:${name}`}
          onClick={() => onSelect(name)}
        >
          <b>{name || 'Tất cả'}</b>
          <span>{loading ? '\u00a0' : count}</span>
        </button>
      ))}
      {Array.from({ length: placeholders }, (_, index) => (
        <i key={index} aria-hidden="true" />
      ))}
    </div>
  );
}

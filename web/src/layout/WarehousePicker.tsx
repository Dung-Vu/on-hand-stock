import { useLayoutEffect, useRef } from 'react';
import type { WarehouseOption } from '../catalog/select';
import styles from './WarehousePicker.module.css';

const LOADING_COUNT = 4;

export interface WarehousePickerProps {
  /** null khi số liệu chưa về: giữ chỗ các nút, không ghi số 0. */
  warehouses: readonly WarehouseOption[] | null;
  companyTotal: number;
  active: string;
  onSelect: (warehouse: string) => void;
}

function listOptions({ warehouses, companyTotal, active }: WarehousePickerProps) {
  const named = warehouses ?? (active ? [{ name: active, count: 0 }] : []);
  return [{ name: '', count: companyTotal }, ...named];
}

export function WarehousePills(props: WarehousePickerProps) {
  const { warehouses, active, onSelect } = props;
  const listRef = useRef<HTMLDivElement>(null);
  const loading = warehouses === null;
  const options = listOptions(props);
  const placeholders = loading ? LOADING_COUNT - options.length : 0;

  // Hàng kho trượt ngang khi hẹp: kho đang chọn phải nằm trong tầm nhìn.
  // Tự tính scrollLeft vì scrollIntoView sẽ kéo luôn cả trang.
  useLayoutEffect(() => {
    const list = listRef.current;
    const pill = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !pill || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft = pill.offsetLeft - (list.clientWidth - pill.offsetWidth) / 2;
  }, [active, warehouses]);

  return (
    <div ref={listRef} className={styles.pills} role="group" aria-label="Kho hàng">
      {options.map(({ name, count }) => (
        <button
          key={name}
          type="button"
          aria-pressed={name === active}
          data-focus-key={`kho:${name}`}
          onClick={() => onSelect(name)}
        >
          {name || 'Tất cả'}
          {loading ? null : <span>{count}</span>}
        </button>
      ))}
      {Array.from({ length: placeholders }, (_, index) => (
        <i key={index} aria-hidden="true" />
      ))}
    </div>
  );
}

/** Bản gọn cho thanh dính trên điện thoại. */
export function WarehouseSelect(props: WarehousePickerProps) {
  return (
    <select
      className={styles.select}
      aria-label="Kho hàng"
      value={props.active}
      onChange={(event) => props.onSelect(event.target.value)}
    >
      {listOptions(props).map(({ name }) => (
        <option key={name} value={name}>
          {name || 'Tất cả kho'}
        </option>
      ))}
    </select>
  );
}

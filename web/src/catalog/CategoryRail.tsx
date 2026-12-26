import { useLayoutEffect, useRef } from 'react';
import type { CategoryOption } from './select';
import styles from './CategoryRail.module.css';

const LOADING_ROWS = 8;
const TOP_UNDER_BAR = 68;
const BOTTOM_GAP = 12;

export interface CategoryRailProps {
  /** null khi số liệu chưa về. */
  categories: readonly CategoryOption[] | null;
  total: number;
  activeCategory: string;
  onSelect: (category: string) => void;
}

export function CategoryRail({ categories, total, activeCategory, onSelect }: CategoryRailProps) {
  const railRef = useRef<HTMLElement>(null);

  // Cột nhóm ở lại khi cuộn; danh sách dài hơn màn thì cuộn hết mới dừng, không sinh thanh cuộn riêng.
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const place = () => {
      const top = Math.min(TOP_UNDER_BAR, window.innerHeight - rail.offsetHeight - BOTTOM_GAP);
      rail.style.top = `${top}px`;
    };
    const observer = new ResizeObserver(place);
    observer.observe(rail);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, []);

  return (
    <aside ref={railRef} className={styles.rail} aria-label="Nhóm hàng" data-print="hide">
      <h2>Nhóm hàng</h2>
      {categories ? (
        [{ name: '', label: 'Tất cả', count: total }, ...categories].map((category) => (
          <button
            key={category.name}
            type="button"
            aria-pressed={activeCategory === category.name}
            onClick={() => onSelect(category.name)}
          >
            <span>{category.label}</span>
            <span className={styles.count}>{category.count}</span>
          </button>
        ))
      ) : (
        Array.from({ length: LOADING_ROWS }, (_, index) => <i key={index} aria-hidden="true" />)
      )}
    </aside>
  );
}

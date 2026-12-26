import type { CategoryOption } from './select';
import styles from './CategoryRail.module.css';

export interface CategoryRailProps {
  categories: readonly CategoryOption[];
  total: number;
  activeCategory: string;
  onSelect: (category: string) => void;
}

export function CategoryRail({ categories, total, activeCategory, onSelect }: CategoryRailProps) {
  return (
    <aside className={styles.rail} aria-label="Nhóm hàng" data-print="hide">
      <h2>Nhóm hàng</h2>
      <ul className={styles.list}>
        <li>
          <button
            type="button"
            className={styles.button}
            aria-pressed={activeCategory === ''}
            onClick={() => onSelect('')}
          >
            <span>Tất cả</span>
            <span className={styles.count}>{total}</span>
          </button>
        </li>
        {categories.map((cat) => (
          <li key={cat.name}>
            <button
              type="button"
              className={styles.button}
              aria-pressed={activeCategory === cat.name}
              onClick={() => onSelect(cat.name)}
            >
              <span>{cat.label}</span>
              <span className={styles.count}>{cat.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}

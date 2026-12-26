import { memo, type CSSProperties, type MouseEvent } from 'react';
import type { CompanyKey, StockItem } from '@shared/catalog';
import { LatKnot } from '../theme/tet/LatKnot';
import { formatDateVN } from '../theme/tet/season';
import { highlightParts, splitItemName, unitLabel } from './item-text';
import {
  STATUS_LABELS,
  formatLotsCell,
  formatNumber,
  type StockGroup,
  type VisibleColumns,
} from './select';
import { StatusIcon } from './StatusIcon';
import styles from './StockTable.module.css';

export interface StockTableProps {
  groups: readonly StockGroup[];
  columns: VisibleColumns;
  company: CompanyKey;
  isTet: boolean;
  label: string;
  searchTokens: readonly string[];
  /** Ít kết quả lúc đang tìm: dòng cao hơn, số to hơn. */
  roomy: boolean;
  onSelectItem: (item: StockItem) => void;
}

function gridStyle({ warehouse, lot, incoming }: VisibleColumns): CSSProperties {
  const wide = ['minmax(0, 1fr)', 'var(--w-available)', 'var(--w-unit)'];
  if (warehouse) wide.push('var(--w-warehouse)');
  if (lot) wide.push('var(--w-lot)');
  if (incoming) wide.push('var(--w-incoming)', 'var(--w-date)');
  else wide.push('var(--w-status)');
  wide.push('var(--w-on-hand)');

  // Điện thoại: tên, kho, khả dụng, đơn vị; đang lọc "Đang về" thì số về và ngày về thay khả dụng.
  const narrow = ['minmax(0, 1fr)'];
  if (warehouse) narrow.push('var(--w-warehouse)');
  narrow.push(
    incoming ? 'var(--w-incoming)' : warehouse ? 'var(--w-available)' : 'var(--w-available-solo)',
    'var(--w-unit)'
  );
  if (incoming) narrow.push('var(--w-date)');

  return { '--cols': wide.join(' '), '--cols-narrow': narrow.join(' ') } as CSSProperties;
}

export const StockTable = memo(function StockTable({
  groups,
  columns,
  company,
  isTet,
  label,
  searchTokens,
  roomy,
  onSelectItem,
}: StockTableProps) {
  const columnCount = 5 + Number(columns.warehouse) + Number(columns.lot) + Number(columns.incoming);

  return (
    <div
      className={roomy ? `${styles.frame} ${styles.roomy}` : styles.frame}
      style={gridStyle(columns)}
    >
      <div role="table" aria-label={label}>
        <div role="rowgroup" className={styles.head}>
          <div role="row" className={styles.row}>
            <span role="columnheader" className={styles.name}>
              Sản phẩm
            </span>
            <span
              role="columnheader"
              className={`${styles.available} ${columns.incoming ? styles.wideOnly : ''}`}
            >
              Khả dụng
            </span>
            <span role="columnheader" className={styles.unit}>
              Đơn vị
            </span>
            {columns.warehouse ? (
              <span role="columnheader" className={styles.warehouse}>
                Kho
              </span>
            ) : null}
            {columns.lot ? (
              <span role="columnheader" className={styles.lot}>
                Số lô
              </span>
            ) : null}
            {columns.incoming ? (
              <>
                <span role="columnheader" className={styles.incomingQty}>
                  Đang về
                </span>
                <span role="columnheader" className={styles.incomingDate}>
                  Ngày về
                </span>
              </>
            ) : (
              <span role="columnheader" className={styles.status}>
                Tình trạng
              </span>
            )}
            <span role="columnheader" className={styles.onHand}>
              Tồn
            </span>
          </div>
        </div>

        {groups.map((group) => (
          <div key={group.category} role="rowgroup">
            <div role="row" className={styles.group}>
              <div role="rowheader" aria-colspan={columnCount}>
                {isTet ? (
                  <span className={styles.knot}>
                    <LatKnot company={company} />
                  </span>
                ) : null}
                <h3>{group.label}</h3>
                <p>{group.items.length} món</p>
              </div>
            </div>
            {group.items.map((item, index) => (
              <ItemRow
                key={item.key}
                item={item}
                sameProduct={group.items[index - 1]?.productId === item.productId}
                columns={columns}
                searchTokens={searchTokens}
                onSelectItem={onSelectItem}
              />
            ))}
          </div>
        ))}
      </div>
      <div className={`${styles.row} ${styles.tail}`} aria-hidden="true">
        <i className={styles.name} />
        <i className={styles.available} />
      </div>
    </div>
  );
});

interface ItemRowProps {
  item: StockItem;
  sameProduct: boolean;
  columns: VisibleColumns;
  searchTokens: readonly string[];
  onSelectItem: (item: StockItem) => void;
}

const ItemRow = memo(function ItemRow({
  item,
  sameProduct,
  columns,
  searchTokens,
  onSelectItem,
}: ItemRowProps) {
  const { prefix, model, spec } = splitItemName(item.name);
  const status = item.status === 'in' ? '' : (styles[item.status] ?? '');
  const lotText = formatLotsCell(item.lots);

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    // Đang bôi đen để chép tên thì không mở hộp chi tiết. Bấm bằng bàn phím (detail = 0) thì luôn mở.
    const selection = window.getSelection();
    const isSelecting =
      event.detail > 0 &&
      selection?.isCollapsed === false &&
      event.currentTarget.contains(selection.anchorNode);
    if (!isSelecting) onSelectItem(item);
  };

  return (
    <div
      role="row"
      className={`${styles.row} ${styles.item} ${sameProduct ? styles.sameProduct : ''}`}
      onClick={handleClick}
    >
      <div role="cell" className={styles.name}>
        <button type="button" className={styles.open}>
          {columns.incoming ? null : (
            <StatusIcon status={item.status} className={`${styles.nameIcon} ${status}`} />
          )}
          <span className={styles.prefix}>
            <Highlight text={prefix} tokens={searchTokens} offset={0} full={item.name} />
          </span>
          <span className={styles.model}>
            <Highlight text={model} tokens={searchTokens} offset={prefix.length} full={item.name} />
          </span>
          <span className={styles.spec}>
            <Highlight
              text={spec}
              tokens={searchTokens}
              offset={prefix.length + model.length}
              full={item.name}
            />
          </span>
        </button>
      </div>
      <div
        role="cell"
        className={`${styles.available} ${status} ${item.available ? '' : styles.zero} ${
          columns.incoming ? styles.wideOnly : ''
        }`}
      >
        {formatNumber(item.available)}
      </div>
      <div role="cell" className={styles.unit}>
        {unitLabel(item.unit)}
      </div>
      {columns.warehouse ? (
        <div role="cell" className={styles.warehouse}>
          {item.warehouse}
        </div>
      ) : null}
      {columns.lot ? (
        <div role="cell" className={styles.lot}>
          {item.lots.length === 1 ? (
            <Highlight text={lotText} tokens={searchTokens} offset={0} full={lotText} />
          ) : (
            lotText
          )}
        </div>
      ) : null}
      {columns.incoming ? (
        <>
          <div role="cell" className={styles.incomingQty}>
            {item.incoming ? formatNumber(item.incoming.qty) : ''}
          </div>
          <div role="cell" className={styles.incomingDate}>
            <ArrivalDate date={item.incoming?.date} />
          </div>
        </>
      ) : (
        <div role="cell" className={`${styles.status} ${status}`}>
          {item.status === 'in' ? null : (
            <>
              <StatusIcon status={item.status} />
              {STATUS_LABELS[item.status]}
            </>
          )}
        </div>
      )}
      <div
        role="cell"
        className={
          item.onHand === item.available ? styles.onHand : `${styles.onHand} ${styles.differs}`
        }
      >
        {formatNumber(item.onHand)}
      </div>
    </div>
  );
});

/** Điện thoại chỉ còn chỗ cho ngày và tháng; năm vẫn có trong hộp chi tiết. */
function ArrivalDate({ date }: { date: string | null | undefined }) {
  const text = formatDateVN(date);
  if (!text) return 'Chưa rõ';
  return (
    <span>
      {text.slice(0, 5)}
      <span className={styles.year}>{text.slice(5)}</span>
    </span>
  );
}

interface HighlightProps {
  text: string;
  tokens: readonly string[];
  offset: number;
  full: string;
}

function Highlight({ text, tokens, offset, full }: HighlightProps) {
  if (tokens.length === 0) return text;
  return highlightParts(text, tokens, offset, full).map((part, index) =>
    part.hit ? <mark key={index}>{part.text}</mark> : part.text
  );
}

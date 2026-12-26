import type { CompanyKey } from '@shared/catalog';
import {
  STATUS_LABELS,
  foldVietnamese,
  formatCategoryLabel,
  formatLotsCell,
  heldQty,
  type CatalogSelection,
} from '../catalog/select';
import { formatDateVN, formatVietnamDateCompact } from '../theme/tet/season';

export function buildExcelFilename(
  company: CompanyKey,
  warehouse: string,
  now: Date = new Date()
): string {
  const warehouseSlug = warehouse
    ? foldVietnamese(warehouse)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'tat-ca'
    : 'tat-ca';
  return `ton-kho-${company}-${warehouseSlug}-${formatVietnamDateCompact(now)}.xlsx`;
}

interface ColumnDef {
  header: string;
  key: string;
  width: number;
}

export async function exportCatalogExcel(
  selection: CatalogSelection,
  company: CompanyKey,
  warehouse: string,
  now: Date = new Date()
): Promise<string> {
  // Tải động exceljs khi người dùng bấm Xuất Excel để giữ gói JS ban đầu nhỏ gọn.
  const excelModule = await import('exceljs');
  const ExcelJS = excelModule.default ?? excelModule;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Tồn kho');
  const { columns: vis } = selection;

  const defs: ColumnDef[] = [
    { header: 'Nhóm hàng', key: 'category', width: 24 },
    { header: 'Sản phẩm', key: 'name', width: 44 },
  ];
  if (vis.warehouse) defs.push({ header: 'Kho', key: 'warehouse', width: 14 });
  if (vis.lot) defs.push({ header: 'Số lô', key: 'lot', width: 16 });
  defs.push({ header: 'Tồn', key: 'onHand', width: 12 });
  if (vis.held) defs.push({ header: 'Đang giữ', key: 'held', width: 12 });
  defs.push({ header: 'Khả dụng', key: 'available', width: 12 });
  defs.push({ header: 'Đơn vị', key: 'unit', width: 10 });
  if (vis.incoming) {
    defs.push({ header: 'Đang về', key: 'incomingQty', width: 12 });
    defs.push({ header: 'Ngày về', key: 'incomingDate', width: 14 });
  }
  defs.push({ header: 'Tình trạng', key: 'status', width: 16 });
  if (vis.discontinued) defs.push({ header: 'Ghi chú', key: 'note', width: 18 });

  sheet.columns = defs;

  for (const item of selection.visibleItems) {
    const held = heldQty(item);
    const row: Record<string, string | number> = {
      category: formatCategoryLabel(item.category),
      name: item.name,
      onHand: item.onHand,
      available: item.available,
      unit: item.unit,
      status: STATUS_LABELS[item.status],
    };
    if (vis.warehouse) row.warehouse = item.warehouse;
    if (vis.lot) row.lot = formatLotsCell(item.lots);
    if (vis.held) row.held = held > 0 ? held : '';
    if (vis.incoming) {
      row.incomingQty = item.incoming?.qty ? item.incoming.qty : '';
      row.incomingDate = formatDateVN(item.incoming?.date);
    }
    if (vis.discontinued) row.note = item.discontinued ? 'Ngưng sản xuất' : '';
    sheet.addRow(row);
  }

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: defs.length },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = buildExcelFilename(company, warehouse, now);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return filename;
}

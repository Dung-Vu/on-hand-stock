import type { Sheet, SheetLine } from '@shared/stocktake';
import { foldVietnamese, formatCategoryLabel } from '../catalog/select';
import { computeSheetCounts } from './sheet-select';

export function buildStocktakeFilename(warehouse: string, month: string): string {
  const warehouseSlug =
    foldVietnamese(warehouse)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'kho';
  return `kiem-kho-${warehouseSlug}-${month}.xlsx`;
}

export async function exportStocktakeExcel(
  sheet: Sheet,
  lines: readonly SheetLine[]
): Promise<string> {
  // Dùng chung chunk exceljs tải động để không tăng gói JS tải lần đầu.
  const excelModule = await import('exceljs');
  const ExcelJS = excelModule.default ?? excelModule;

  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet('Kiểm kho');
  const counts = computeSheetCounts(lines);

  const columns: Array<{ header: string; key: string; width: number }> = [
    { header: 'Nhóm hàng', key: 'category', width: 22 },
    { header: 'Sản phẩm', key: 'name', width: 42 },
  ];
  if (counts.hasBothCompanies) {
    columns.push({ header: 'Công ty', key: 'company', width: 12 });
  }
  columns.push(
    { header: 'Tồn hệ thống', key: 'systemQty', width: 14 },
    { header: 'Đếm được', key: 'countedQty', width: 14 },
    { header: 'Chênh lệch', key: 'difference', width: 14 },
    { header: 'Đơn vị', key: 'unit', width: 10 },
    { header: 'Ghi chú', key: 'note', width: 28 },
    { header: 'Người đếm', key: 'countedBy', width: 16 }
  );

  ws.columns = columns;

  for (const line of lines) {
    const row: Record<string, string | number> = {
      category: formatCategoryLabel(line.category),
      name: line.name,
      systemQty: line.systemQty,
      countedQty: line.countedQty === null ? '' : line.countedQty,
      difference: line.difference === null ? '' : line.difference,
      unit: line.unit,
      note: line.note,
      countedBy: line.countedBy ?? '',
    };
    if (counts.hasBothCompanies) {
      row.company = line.company === 'bonario' ? 'Bonario' : 'Ordinaire';
    }
    ws.addRow(row);
  }

  // Dòng tổng số món đã đếm và số món lệch ở cuối bảng.
  const summaryRow = ws.addRow({
    category: 'Tổng cộng',
    name: `Đã đếm ${counts.counted}/${counts.total} món, lệch ${counts.different} món`,
  });
  summaryRow.font = { bold: true };

  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = buildStocktakeFilename(sheet.warehouse, sheet.month);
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

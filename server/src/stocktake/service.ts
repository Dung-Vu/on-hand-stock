import type { Sheet, SheetLine, SheetSummary } from '../../../shared/stocktake.ts';
import type { CatalogService } from '../catalog/service.ts';
import { writeAuditLog, type AuditMeta } from '../db/audit.ts';
import type { DbPool } from '../db/pool.ts';
import { fetchWarehouseForRefresh, resolveCountSystemQty } from './catalog-sync.ts';
import { StocktakeError, type StocktakeService, type UpdateLineInput } from './mappers.ts';
import * as repo from './repo.ts';

export { StocktakeError, type StocktakeService, type UpdateLineInput } from './mappers.ts';

export function createStocktakeService(deps: {
  db: DbPool;
  catalogService: CatalogService;
  warn?: (message: string) => void;
}): StocktakeService {
  const warn = deps.warn ?? ((msg: string) => console.warn(msg));

  async function loadFullSheet(sheetId: number): Promise<Sheet> {
    const summary = await repo.getSheetSummary(deps.db, sheetId);
    if (!summary) {
      throw new StocktakeError('Không tìm thấy phiếu kiểm kho.', 'SHEET_NOT_FOUND', 404);
    }
    const lines = await repo.getSheetLines(deps.db, sheetId);
    return { ...summary, lines };
  }

  return {
    async listSheets(): Promise<SheetSummary[]> {
      return repo.listSheetSummaries(deps.db);
    },

    getSheet: loadFullSheet,

    async createSheet(
      input: { month: string; warehouse: string },
      actorId: number
    ): Promise<{ sheet: Sheet; created: boolean }> {
      const existing = await repo.getSheetSummaryByMonthWarehouse(
        deps.db,
        input.month,
        input.warehouse
      );
      if (existing) {
        return {
          sheet: { ...existing, lines: await repo.getSheetLines(deps.db, existing.id) },
          created: false,
        };
      }

      let snapshotItems;
      let catalogFetchedAt: string;
      try {
        const catalog = await deps.catalogService.getCatalog();
        catalogFetchedAt = catalog.fetchedAt;
        snapshotItems = catalog.items.filter(
          item => item.warehouse === input.warehouse && item.onHand > 0
        );
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error(`[Stocktake] Lỗi lấy tồn kho để lập phiếu: ${detail}`);
        throw new StocktakeError(
          'Không thể lấy danh sách tồn kho từ Odoo để lập phiếu lúc này.',
          'CATALOG_UNAVAILABLE',
          503
        );
      }

      if (snapshotItems.length === 0) {
        throw new StocktakeError(
          `Kho "${input.warehouse}" không có sản phẩm nào còn tồn để lập phiếu.`,
          'WAREHOUSE_EMPTY',
          400
        );
      }

      return deps.db.transaction(async tx => {
        const insertedId = await repo.insertSessionIfAbsent(tx, {
          month: input.month,
          warehouse: input.warehouse,
          createdBy: actorId,
        });

        if (insertedId !== null) {
          await repo.insertSnapshotLines(tx, insertedId, snapshotItems, catalogFetchedAt);
          const summary = await repo.getSheetSummary(tx, insertedId);
          const lines = await repo.getSheetLines(tx, insertedId);
          return { sheet: { ...summary!, lines }, created: true };
        }

        const raced = await repo.getSheetSummaryByMonthWarehouse(tx, input.month, input.warehouse);
        const lines = await repo.getSheetLines(tx, raced!.id);
        return { sheet: { ...raced!, lines }, created: false };
      });
    },

    async refreshSheet(sheetId: number): Promise<Sheet> {
      const meta = await repo.getSessionMeta(deps.db, sheetId);
      if (!meta) throw new StocktakeError('Không tìm thấy phiếu kiểm kho.', 'SHEET_NOT_FOUND', 404);
      if (repo.isLockedDbStatus(meta.status)) {
        return loadFullSheet(sheetId);
      }

      const fresh = await fetchWarehouseForRefresh(deps.catalogService, meta.warehouse, warn);
      if (!fresh) {
        return loadFullSheet(sheetId);
      }

      return deps.db.transaction(async tx => {
        const lockedMeta = await repo.lockSessionRow(tx, sheetId, 'share');
        if (!lockedMeta) {
          throw new StocktakeError('Không tìm thấy phiếu kiểm kho.', 'SHEET_NOT_FOUND', 404);
        }
        if (!repo.isLockedDbStatus(lockedMeta.status)) {
          await repo.insertSnapshotLines(tx, sheetId, fresh.positiveItems, fresh.fetchedAt);
          await repo.refreshUncountedLines(tx, sheetId, fresh.qtyByProduct, fresh.fetchedAt);
        }
        const summary = await repo.getSheetSummary(tx, sheetId);
        const lines = await repo.getSheetLines(tx, sheetId);
        return { ...summary!, lines };
      });
    },

    async updateLine(
      sheetId: number,
      productId: number,
      input: UpdateLineInput,
      actorId: number
    ): Promise<SheetLine> {
      const meta = await repo.getSessionMeta(deps.db, sheetId);
      if (!meta) throw new StocktakeError('Không tìm thấy phiếu kiểm kho.', 'SHEET_NOT_FOUND', 404);
      if (repo.isLockedDbStatus(meta.status)) {
        throw new StocktakeError('Phiếu kiểm kho đã chốt, không thể chỉnh sửa.', 'SHEET_LOCKED', 409);
      }

      const existingLine = await repo.getSheetLine(deps.db, sheetId, productId);
      if (!existingLine) {
        throw new StocktakeError('Không tìm thấy sản phẩm trong phiếu kiểm kho.', 'LINE_NOT_FOUND', 404);
      }

      // Có countedQty là vừa đếm (kể cả trùng số cũ); bỏ trống countedQty mới là chỉ sửa ghi chú
      const isNoteOnly = input.countedQty === undefined;
      const isClear = input.countedQty === null;

      // Gọi Odoo ngoài transaction để không giữ khoá hàng DB khi chờ mạng
      const dbSystemQtyAt =
        !isNoteOnly && !isClear ? await repo.getLineSystemQtyAt(deps.db, sheetId, productId) : null;
      const liveSystem =
        !isNoteOnly && !isClear
          ? await resolveCountSystemQty(deps.catalogService, meta.warehouse, productId, dbSystemQtyAt, warn)
          : undefined;

      return deps.db.transaction(async tx => {
        // Khoá chia sẻ trên dòng phiếu giúp nhiều người đếm song song nhưng vẫn chặn đua với thao tác chốt
        const lockedMeta = await repo.lockSessionRow(tx, sheetId, 'share');
        if (!lockedMeta) {
          throw new StocktakeError('Không tìm thấy phiếu kiểm kho.', 'SHEET_NOT_FOUND', 404);
        }
        if (repo.isLockedDbStatus(lockedMeta.status)) {
          throw new StocktakeError('Phiếu kiểm kho đã chốt, không thể chỉnh sửa.', 'SHEET_LOCKED', 409);
        }

        const updated = isNoteOnly
          ? input.note !== undefined
            ? await repo.updateLineNoteOnly(tx, sheetId, productId, input.note)
            : true
          : isClear
            ? await repo.clearLineCount(tx, sheetId, productId, input.note)
            : await repo.saveLineCount(tx, {
                sheetId,
                productId,
                systemQty: liveSystem?.qty,
                systemQtyAt: liveSystem?.fetchedAt,
                countedQty: input.countedQty as number,
                note: input.note,
                countedBy: actorId,
              });

        if (!updated) {
          throw new StocktakeError('Không tìm thấy sản phẩm trong phiếu kiểm kho.', 'LINE_NOT_FOUND', 404);
        }

        return (await repo.getSheetLine(tx, sheetId, productId))!;
      });
    },

    async lockSheet(sheetId: number, actorId: number, meta?: AuditMeta): Promise<SheetSummary> {
      return deps.db.transaction(async tx => {
        const row = await repo.lockSessionRow(tx, sheetId, 'update');
        if (!row) throw new StocktakeError('Không tìm thấy phiếu kiểm kho.', 'SHEET_NOT_FOUND', 404);
        if (repo.isLockedDbStatus(row.status)) {
          throw new StocktakeError('Phiếu kiểm kho đã được chốt trước đó.', 'SHEET_LOCKED', 409);
        }
        await repo.setSessionLocked(tx, sheetId, actorId);
        await writeAuditLog(tx, {
          userId: actorId,
          action: 'LOCK',
          entityType: 'stocktake_session',
          entityId: sheetId,
          ...meta,
        });
        return (await repo.getSheetSummary(tx, sheetId))!;
      });
    },

    async unlockSheet(sheetId: number, actorId: number, meta?: AuditMeta): Promise<SheetSummary> {
      return deps.db.transaction(async tx => {
        const row = await repo.lockSessionRow(tx, sheetId, 'update');
        if (!row) throw new StocktakeError('Không tìm thấy phiếu kiểm kho.', 'SHEET_NOT_FOUND', 404);
        if (!repo.isLockedDbStatus(row.status)) {
          throw new StocktakeError('Phiếu kiểm kho hiện chưa bị chốt.', 'SHEET_NOT_LOCKED', 409);
        }
        await repo.setSessionUnlocked(tx, sheetId);
        await writeAuditLog(tx, {
          userId: actorId,
          action: 'UNLOCK',
          entityType: 'stocktake_session',
          entityId: sheetId,
          ...meta,
        });
        return (await repo.getSheetSummary(tx, sheetId))!;
      });
    },

    async deleteSheet(sheetId: number, actorId: number, meta?: AuditMeta): Promise<void> {
      await deps.db.transaction(async tx => {
        const deleted = await repo.deleteSession(tx, sheetId);
        if (!deleted) {
          throw new StocktakeError('Không tìm thấy phiếu kiểm kho.', 'SHEET_NOT_FOUND', 404);
        }
        await writeAuditLog(tx, {
          userId: actorId,
          action: 'DELETE_SHEET',
          entityType: 'stocktake_session',
          entityId: deleted.id,
          details: { month: deleted.month, warehouse: deleted.warehouse },
          ...meta,
        });
      });
    },
  };
}

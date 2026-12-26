import type { Sheet, SheetLine, SheetSummary } from '@shared/stocktake';
import { authFetch } from '../auth/session';

export interface LinePatchBody {
  countedQty?: number | null;
  note?: string;
}

export function fetchSheets(signal?: AbortSignal): Promise<SheetSummary[]> {
  return authFetch<SheetSummary[]>('/api/stocktake/sheets', { method: 'GET' }, { signal });
}

export function createOrOpenSheet(month: string, warehouse: string): Promise<Sheet> {
  return authFetch<Sheet>('/api/stocktake/sheets', {
    method: 'POST',
    body: JSON.stringify({ month, warehouse }),
  });
}

export function fetchSheet(id: number, signal?: AbortSignal): Promise<Sheet> {
  return authFetch<Sheet>(`/api/stocktake/sheets/${id}`, { method: 'GET' }, { signal });
}

export function refreshSheet(id: number, signal?: AbortSignal): Promise<Sheet> {
  return authFetch<Sheet>(`/api/stocktake/sheets/${id}/refresh`, { method: 'POST' }, { signal });
}

export function saveSheetLine(
  sheetId: number,
  productId: number,
  body: LinePatchBody
): Promise<SheetLine> {
  return authFetch<SheetLine>(`/api/stocktake/sheets/${sheetId}/lines/${productId}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export function lockSheet(sheetId: number): Promise<SheetSummary> {
  return authFetch<SheetSummary>(`/api/stocktake/sheets/${sheetId}/lock`, { method: 'POST' });
}

export function unlockSheet(sheetId: number): Promise<SheetSummary> {
  return authFetch<SheetSummary>(`/api/stocktake/sheets/${sheetId}/unlock`, { method: 'POST' });
}

export function deleteSheet(sheetId: number): Promise<void> {
  return authFetch<void>(`/api/stocktake/sheets/${sheetId}`, { method: 'DELETE' });
}

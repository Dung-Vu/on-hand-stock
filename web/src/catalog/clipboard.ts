import type { StockItem } from '@shared/catalog';
import { formatDateVN } from '../theme/tet/season';
import { unitLabel } from './item-text';
import { formatNumber, heldQty } from './select';

export function buildItemSummary(item: StockItem): string {
  const held = heldQty(item);
  const unit = unitLabel(item.unit);
  const lines = [
    item.name,
    `Kho: ${item.warehouse}`,
    `Khả dụng: ${formatNumber(item.available)} ${unit} (Tồn: ${formatNumber(item.onHand)}${held > 0 ? `, Đang giữ: ${formatNumber(held)}` : ''})`,
  ];
  if (item.incoming && item.incoming.qty > 0) {
    const datePart = item.incoming.date ? ` (ngày về ${formatDateVN(item.incoming.date)})` : '';
    lines.push(`Đang về: ${formatNumber(item.incoming.qty)} ${unit}${datePart}`);
  }
  if (item.lots.length > 0) {
    lines.push(`Số lô (${item.lots.length}): ${item.lots.join(', ')}`);
  }
  if (item.discontinued) {
    lines.push('Ghi chú: Ngưng sản xuất');
  }
  return lines.join('\n');
}

// Đường lui khi trang nội bộ chạy HTTP không có navigator.clipboard.
function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  // Khi <dialog> đang mở bằng showModal(), body bị inert nên phải gắn tạm bên trong dialog đang mở.
  const host = document.querySelector('dialog[open]') ?? document.body;
  host.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Rơi xuống execCommand nếu trình duyệt từ chối Clipboard API.
    }
  }
  return legacyCopy(text);
}

// Đường lui bấm ra ngoài để đóng <dialog> trên trình duyệt chưa hỗ trợ thuộc tính closedby="any".
export function attachBackdropDismissFallback(dialog: HTMLDialogElement): () => void {
  if ('closedBy' in HTMLDialogElement.prototype) return () => undefined;

  const isOutside = (event: PointerEvent) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  let pressedOutside = false;
  const onDown = (event: PointerEvent) => {
    pressedOutside = isOutside(event);
  };
  const onUp = (event: PointerEvent) => {
    if (pressedOutside && isOutside(event)) dialog.close();
    pressedOutside = false;
  };

  dialog.addEventListener('pointerdown', onDown);
  dialog.addEventListener('pointerup', onUp);
  return () => {
    dialog.removeEventListener('pointerdown', onDown);
    dialog.removeEventListener('pointerup', onUp);
  };
}

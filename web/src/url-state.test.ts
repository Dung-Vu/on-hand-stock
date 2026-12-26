import { describe, expect, it } from 'vitest';
import { parseUrlState, readSavedCompany, serializeUrlState } from './url-state';

describe('url-state', () => {
  it('đọc trạng thái mặc định và tôn trọng công ty lưu lần trước', () => {
    const bonario = parseUrlState('', 'bonario');
    expect(bonario.state).toEqual({
      company: 'bonario',
      screen: 'stock',
      sheetId: null,
      warehouse: '',
      category: '',
      status: '',
      discontinued: false,
      q: '',
      seasonOverride: null,
    });
    expect(bonario.needsRewrite).toBe(false);

    const ordinaire = parseUrlState('', 'ordinaire');
    expect(ordinaire.state.company).toBe('ordinaire');
  });

  it('đọc link cũ và chuyển sang dạng mới', () => {
    const parsed = parseUrlState(
      '?company=Ordinaire&warehouse=ORDST/Stock&category=ORD%20%2F%20DINING%20CHAIR&q=ghe&discontinued=1',
      'bonario'
    );
    expect(parsed.needsRewrite).toBe(true);
    expect(parsed.state).toEqual({
      company: 'ordinaire',
      screen: 'stock',
      sheetId: null,
      warehouse: 'ORDST',
      category: 'DINING CHAIR',
      status: '',
      discontinued: true,
      q: 'ghe',
      seasonOverride: null,
    });
    expect(serializeUrlState(parsed.state)).toBe(
      '?co=ordinaire&kho=ORDST&nhom=DINING+CHAIR&ngung=1&q=ghe'
    );
  });

  it('chuyển link cũ của Kho ARTE và Kho Gimmersta sang màn hình tương ứng', () => {
    const arte = parseUrlState('?company=Bonario&warehouse=Kho%20ARTE');
    expect(arte.needsRewrite).toBe(true);
    expect(arte.state.screen).toBe('arte');
    expect(arte.state.warehouse).toBe('');
    expect(serializeUrlState(arte.state)).toBe('?trang=arte');

    const sandberg = parseUrlState('?warehouse=Kho%20Gimmersta');
    expect(sandberg.state.screen).toBe('sandberg');
    expect(serializeUrlState(sandberg.state)).toBe('?trang=sandberg');
  });

  it('hỗ trợ màn hình Kiểm kho (cả phiếu cụ thể) và Tài khoản cho cả hai công ty', () => {
    const sheet = parseUrlState('?co=ordinaire&trang=kiem-kho&phieu=42');
    expect(sheet.state.company).toBe('ordinaire');
    expect(sheet.state.screen).toBe('stocktake');
    expect(sheet.state.sheetId).toBe(42);
    expect(sheet.needsRewrite).toBe(false);
    expect(serializeUrlState(sheet.state)).toBe('?co=ordinaire&trang=kiem-kho&phieu=42');

    const accounts = parseUrlState('?trang=tai-khoan');
    expect(accounts.state.screen).toBe('accounts');
    expect(serializeUrlState(accounts.state)).toBe('?trang=tai-khoan');
  });

  it('ép về tồn kho khi chọn Ordinaire với tham số trang ARTE/Sandberg', () => {
    const parsed = parseUrlState('?co=ordinaire&trang=arte');
    expect(parsed.state.company).toBe('ordinaire');
    expect(parsed.state.screen).toBe('stock');
    expect(parsed.needsRewrite).toBe(true);
    expect(serializeUrlState(parsed.state)).toBe('?co=ordinaire');
  });

  it('giữ nguyên tham số ?mua=tet|thuong và không đổi URL hợp lệ', () => {
    const parsed = parseUrlState('?co=bonario&kho=ACENB&mua=thuong');
    expect(parsed.state.seasonOverride).toBe('thuong');
    expect(parsed.state.warehouse).toBe('ACENB');
    expect(parsed.needsRewrite).toBe(false);
    expect(serializeUrlState(parsed.state)).toBe('?co=bonario&kho=ACENB&mua=thuong');
  });

  it('đọc được giá trị công ty kiểu cũ trong localStorage', () => {
    const store = {
      getItem: (key: string) => (key === 'selectedCompany' ? 'Ordinaire' : null),
    };
    expect(readSavedCompany(store)).toBe('ordinaire');
  });
});

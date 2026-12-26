// Tên nhóm gốc từ Odoo -> tên hiện cho người dùng. Nhóm mới chưa có trong bảng thì giữ nguyên tên gốc.
const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  'Furny / Saleable / Furny products - Buy/Manu': 'Đồ nội thất',
  'GDT / LM': 'Giấy dán tường (mét)',
  'GDT / MURALS - CLOTH': 'Tranh vải dán tường',
  'GDT / ROLL': 'Giấy dán tường (cuộn)',
  'NVL / VAIREM': 'Vải rèm',
  'NVL / VAISOFA': 'Vải sofa',
  'REM / TPREM': 'Rèm thành phẩm',
  'VB / Tableware': 'Đồ bàn ăn',
  'Vải Incoming': 'Vải đang về',
  ACCESSORIES: 'Phụ kiện',
  CONSIGNMENT: 'Hàng ký gửi',
  'DINING CHAIR': 'Ghế ăn',
  'LIGHTING / FLOORLAMP': 'Đèn sàn',
  'LIGHTING / PENDANT': 'Đèn thả',
  'LIGHTING / TABLE LAMP': 'Đèn bàn',
  'NVL / RESSUB': 'Phôi và khung',
  ORD: 'Khác',
  PAINTING: 'Tranh',
  'RUG / LOOSE': 'Thảm',
  SHELF: 'Kệ',
  'SOLID SURFACE / COFFEE TABLE': 'Bàn trà mặt đá',
  'SOLID SURFACE / DINING TABLE': 'Bàn ăn mặt đá',
  'SOLID SURFACE / SIDE TABLE': 'Bàn góc mặt đá',
  'TABLE / COFFEE TABLE': 'Bàn trà',
  'TABLE / DINING TABLE': 'Bàn ăn',
  'TABLE / SIDE TABLE': 'Bàn góc',
  'UPHOLSTERY / ARMCHAIR': 'Ghế bành',
  'UPHOLSTERY / BED': 'Giường',
  'UPHOLSTERY / DAYBED': 'Daybed',
  'UPHOLSTERY / MINI SOFA': 'Sofa nhỏ',
  'UPHOLSTERY / OTTOMAN': 'Đôn',
  'UPHOLSTERY / PILLOW': 'Gối',
  'UPHOLSTERY / SOFA': 'Sofa',
  'UPHOLSTERY / SOFA / SOFA BĂNG': 'Sofa băng',
  'UPHOLSTERY FABRIC': 'Vải bọc',
  'WOOD / ARMREST TABLE': 'Bàn tay vịn gỗ',
  'WOOD / COFFEE TABLE': 'Bàn trà gỗ',
  'WOOD / CONSOLE': 'Bàn console gỗ',
  'WOOD / DINING TABLE': 'Bàn ăn gỗ',
  'WOOD / SIDE TABLE': 'Bàn góc gỗ',
};

// Mỗi bộ sofa module là một nhóm riêng mang tên bộ, nên đổi theo mẫu thay vì liệt kê.
const MODULE_SOFA_PREFIX = 'UPHOLSTERY / SOFA / MODULE SOFA / ';

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function formatCategoryLabel(category: string): string {
  if (category.startsWith(MODULE_SOFA_PREFIX)) {
    const set = category.slice(MODULE_SOFA_PREFIX.length).toLowerCase();
    return `Sofa module ${set.split(' ').map(capitalize).join(' ')}`;
  }
  return CATEGORY_LABELS[category] ?? category;
}

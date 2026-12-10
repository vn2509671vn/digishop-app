'use strict';

const ExcelJS = require('exceljs');

const COLUMN_MAP = [
  ['phan_loai', 'Phân loại'],
  ['id', 'Mã đơn'],
  ['so_dt_sim', 'Số SIM'],
  ['customer_name', 'Khách hàng'],
  ['phone_number', 'SĐT khách'],
  ['product_name', 'Sản phẩm/gói'],
  ['loai_tb', 'Loại thuê bao'],
  ['loai_sim', 'Loại SIM'],
  ['kit_type', 'Kit type'],
  ['serial', 'Serial SIM'],
  ['ma_kit', 'Mã kit'],
  ['ma_giu_so', 'Mã giữ số'],
  ['gia_sim', 'Giá SIM'],
  ['gia_goi', 'Giá gói'],
  ['gia_tri_don_hang', 'Giá trị đơn'],
  ['tien_hoa_mang', 'Tiền hòa mạng'],
  ['phi_giao_hang', 'Phí giao hàng'],
  ['status', 'Status (mã gốc)'],
  ['date_create', 'Ngày tạo'],
  ['date_payment', 'Ngày thanh toán'],
  ['date_delivery', 'Ngày giao SIM'],
  ['date_active', 'Ngày kích hoạt/đăng ký'],
  ['city_name', 'Tỉnh/thành'],
  ['district_name', 'Quận/huyện'],
  ['ward_name', 'Phường/xã'],
  ['address', 'Địa chỉ'],
  ['diem_gd_name', 'Điểm giao dịch'],
  ['nvkd_name', 'NVKD'],
  ['commission', 'Hoa hồng'],
  ['commission_status', 'Trạng thái hoa hồng'],
  ['cancellation_reason', 'Lý do hủy'],
  ['ref_code', 'Ref code'],
  ['seller_name', 'Người bán'],
  ['batch_type', 'Batch type'],
  ['channel', 'Kênh'],
];

const TEXT_KEYS = new Set([
  'so_dt_sim', 'phone_number', 'serial', 'ma_kit', 'ma_giu_so',
  'ref_code', 'id',
]);

function cellValue(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

async function buildWorkbook(items) {
  const wb = new ExcelJS.Workbook();
  const known = new Set(COLUMN_MAP.map(([k]) => k));
  const extraKeys = [];
  for (const it of items) {
    for (const k of Object.keys(it)) {
      if (!known.has(k) && !extraKeys.includes(k)) extraKeys.push(k);
    }
  }
  const columns = [
    ...COLUMN_MAP,
    ...extraKeys.map((k) => [k, k]),
  ];

  const ws = wb.addWorksheet('Danh sách SIM');
  ws.addRow(columns.map(([, label]) => label));
  const header = ws.getRow(1);
  header.font = { bold: true };
  header.fill = {
    type: 'pattern', pattern: 'solid',
    fgColor: { argb: 'FFDCE6F1' },
  };
  ws.freezePanes = [{ xSplit: 0, ySplit: 1 }];
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length },
  };

  if (!items.length) {
    ws.addRow(['Không có dữ liệu trong khoảng ngày đã chọn']);
  }
  for (const it of items) {
    const row = ws.addRow(columns.map(([k]) => cellValue(it[k])));
    columns.forEach(([k], idx) => {
      if (TEXT_KEYS.has(k)) {
        const cell = row.getCell(idx + 1);
        cell.numFmt = '@';
        cell.value = it[k] == null ? '' : String(it[k]);
      }
    });
  }
  columns.forEach(([, label], idx) => {
    let w = label.length;
    for (const it of items) {
      const v = cellValue(it[columns[idx][0]]);
      w = Math.max(w, String(v).length);
    }
    ws.getColumn(idx + 1).width = Math.min(Math.max(w + 2, 10), 40);
  });

  const raw = wb.addWorksheet('Dữ liệu thô (JSON)');
  raw.addRow(['Mã đơn', 'JSON gốc (đã gộp danh sách + chi tiết)']);
  raw.getRow(1).font = { bold: true };
  raw.freezePanes = [{ xSplit: 0, ySplit: 1 }];
  for (const it of items) {
    raw.addRow([String(it.id), JSON.stringify(it)]);
  }
  raw.getColumn(1).width = 16;
  raw.getColumn(2).width = 120;

  return wb;
}

module.exports = { buildWorkbook };

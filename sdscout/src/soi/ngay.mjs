// Số học ngày lịch cho 'YYYY-MM-DD' (giờ VN: ngày xét do caller truyền, không đọc đồng hồ ở đây). Hàm thuần.
const phan = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) throw new Error(`Ngày không đúng dạng YYYY-MM-DD: ${iso}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};
const chuoi = (y, m, d) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// Lùi n tháng lịch; ngày không có trong tháng đích (31 → tháng 30 ngày) lùi về cuối tháng.
export function truThang(iso, n) {
  const [y, m, d] = phan(iso);
  const t = y * 12 + (m - 1) - n;
  const y2 = Math.floor(t / 12);
  const m2 = (t % 12) + 1;
  const cuoi = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
  return chuoi(y2, m2, Math.min(d, cuoi));
}

export function congNgay(iso, n) {
  const [y, m, d] = phan(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return chuoi(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

// Trong cửa sổ `thang` tháng tính tới ngày xét: (xet - thang tháng, xet]. Ngày tương lai không tính.
export function trongCuaSoThang(ngay, ngayXet, thang) {
  if (!ngay) return false;
  return ngay > truThang(ngayXet, thang) && ngay <= ngayXet;
}

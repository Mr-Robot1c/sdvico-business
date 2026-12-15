// Mục tiêu kết quả của lượt (R114, R116, §6.8): cặp (số doanh nghiệp, ngưỡng điểm scout). Khác thời gian mục tiêu (phút, chỉ để báo cáo).
// Hai số đọc từ config/scout.json `muc_tieu_ket_qua` lúc mở lượt (hoặc do chủ đưa), chép vào luot_tim.muc_tieu_so / muc_tieu_diem; không viết cứng trong code.
import { laDiemMucTieuHopLe } from './cau-hinh.mjs';

/** Số doanh nghiệp đạt = số điểm (lần chấm mới nhất của mỗi doanh nghiệp) >= ngưỡng. Doanh nghiệp không có điểm (null) không được đếm. THUẦN. */
export const demDat = (dsDiem, nguong) => dsDiem.filter((d) => d != null && Number(d) >= nguong).length;
/** Đủ mục tiêu khi số đạt >= số của mục tiêu. */
/** Số thập phân kiểu Việt (dấu phẩy): 27.5 -> "27,5" */
export const soVn = (x) => String(x).replace('.', ',');
export const duMucTieu = (soDat, so) => Number.isInteger(so) && soDat >= so;

/** "27,5" hoặc "27.5" -> 27.5; không phải số -> NaN. */
export const docSoThap = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').trim().replace(',', '.') || NaN));

/** Mục tiêu mặc định của lượt mới: từ config; so_doanh_nghiep = null (hoặc thiếu khối) -> null = không mục tiêu. */
export function mucTieuMacDinh(cfgScout) {
  const m = cfgScout.muc_tieu_ket_qua;
  if (!m || m.so_doanh_nghiep == null) return null;
  return { so: m.so_doanh_nghiep, diem: m.diem_scout_tu };
}

/** Kiểm + chuẩn hoá một mục tiêu do chủ đưa. `diem` bỏ trống -> điểm trong config. Ném lỗi TỪ CHỐI nếu sai (R116). */
export function chuanMucTieu({ so, diem = undefined }, cfgScout) {
  const n = typeof so === 'number' ? so : Number(String(so ?? '').trim());
  if (!Number.isInteger(n) || n < 1) throw new Error('TỪ CHỐI: số doanh nghiệp của mục tiêu kết quả phải là số nguyên dương.');
  const d = diem === undefined || diem === true ? cfgScout.muc_tieu_ket_qua?.diem_scout_tu : docSoThap(diem);
  if (!laDiemMucTieuHopLe(d)) throw new Error('TỪ CHỐI: điểm của mục tiêu kết quả phải trong 0–100 và là bội của 2,5 (điểm scout bước 2,5), hoặc khai muc_tieu_ket_qua.diem_scout_tu trong config/scout.json.');
  return { so: n, diem: d };
}

/** Mục tiêu đã lưu của một dòng luot_tim; null = không có. */
export const mucTieuCuaLuot = (l) => (l?.muc_tieu_so == null ? null : { so: l.muc_tieu_so, diem: Number(l.muc_tieu_diem) });

/** Doanh nghiệp Đã chấm của lượt (lần chấm MỚI NHẤT, `v_bang_scout` đã chọn sẵn; một doanh nghiệp đếm một lần) có điểm >= ngưỡng. Trả { daCham, dat }. */
export async function soDoanhNghiepDat(db, luotId, nguong) {
  const { rows } = await db.query('SELECT diem_scout FROM scout.v_bang_scout WHERE luot_id = $1', [luotId]);
  return { daCham: rows.length, dat: demDat(rows.map((r) => r.diem_scout), nguong) };
}

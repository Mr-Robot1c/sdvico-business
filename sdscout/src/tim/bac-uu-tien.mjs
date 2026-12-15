// Bậc ưu tiên mở chi tiết Maps (R112, §6.8). CHỈ để XẾP THỨ TỰ, không loại / ẩn / đánh dấu ai. Tính từ dữ liệu THẺ danh sách đã lưu:
//   A = có web riêng (tên miền không thuộc `ten_mien_nen_tang`) · B = không web riêng, thẻ có số điện thoại hoặc chưa ghi cờ · C = không web riêng, thẻ không có số điện thoại.
// P-77 (review 33): thẻ chỉ lưu MỘT cờ có / không (`co_so.co_sdt_the`); số của thẻ không được vào cột nào, nhật ký, thông báo lỗi hay lô đẩy.
import { chuanHoaUrl, tenMien } from '../chung/chuan-hoa.mjs';
import { laLinkMangXaHoi } from './lien-he-web.mjs';

export const BAC = ['A', 'B', 'C'];

/** Thẻ có hiện số điện thoại không: CHỈ trả true/false, không giữ chuỗi. */
export const coSdtTheTuThe = (sdtThe) => typeof sdtThe === 'string' && /\d/.test(sdtThe);

const webRieng = (webUrl, nenTang) => { const u = chuanHoaUrl(webUrl ?? ''); return u && !laLinkMangXaHoi(u, nenTang) ? u : null; };

export function bacCoSo({ web_url, co_sdt_the }, nenTang) {
  if (webRieng(web_url, nenTang)) return 'A';
  return co_sdt_the === false ? 'C' : 'B'; // null (cơ sở lưu trước khi có cờ) = chưa rõ -> bậc B, không xếp cuối
}

/**
 * THUẦN. dong: [{ id, web_url, co_sdt_the, thay_luc }] của MỌI cơ sở (không Đã loại) trong lượt — để đếm trùng tên máy chủ.
 * Trả bản sao đã xếp: bậc A < B < C; trong A, tên máy chủ trùng với NHIỀU cơ sở khác hơn đi trước; còn lại theo thứ tự tìm thấy (thay_luc), rồi mã cơ sở nhỏ trước.
 */
export function xepTheoBac(dong, nenTang) {
  const dem = new Map();
  for (const d of dong) { const u = webRieng(d.web_url, nenTang); if (u) dem.set(tenMien(u), (dem.get(tenMien(u)) ?? 0) + 1); }
  return dong.map((d) => {
    const u = webRieng(d.web_url, nenTang);
    return { ...d, bac: bacCoSo(d, nenTang), soTrung: u ? dem.get(tenMien(u)) - 1 : 0 };
  }).sort((a, b) => BAC.indexOf(a.bac) - BAC.indexOf(b.bac) || b.soTrung - a.soTrung || new Date(a.thay_luc) - new Date(b.thay_luc) || Number(a.id) - Number(b.id));
}

const SELECT_CO_SO = `SELECT c.id, c.ma_dia_diem_maps, c.link_maps, c.web_url, c.chi_tiet_luc, c.lien_he_web_luc, c.tim_xong_luc, c.doanh_nghiep_id, c.co_sdt_the, cl.thay_luc,
         (c.tim_xong_luc IS NULL OR c.chi_tiet_luc IS NULL OR c.chi_tiet_luc < now() - make_interval(days => $2)) AS cho_chi_tiet
    FROM scout.co_so c JOIN scout.co_so_luot cl ON cl.co_so_id = c.id
   WHERE cl.luot_id = $1 AND c.trang_thai <> 'Đã loại'`;

/** Cơ sở của lượt đang chờ mở chi tiết (cùng điều kiện với `hangDoiCoSo`), đã xếp theo bậc; `bac` lọc ('A' hoặc ['B','C']); loaiTru = id cơ sở lỗi trong lần chạy. */
export async function coSoChoChiTiet(db, luotId, { ngayCu, nenTang, bac = BAC, loaiTru = [], gioiHan = 1 }) {
  const { rows } = await db.query(SELECT_CO_SO, [luotId, ngayCu]);
  const ds = [].concat(bac);
  const loai = new Set(loaiTru.map(String));
  return xepTheoBac(rows, nenTang).filter((c) => c.cho_chi_tiet && ds.includes(c.bac) && !loai.has(String(c.id))).slice(0, gioiHan);
}

/** Bậc của doanh nghiệp = bậc TỐT NHẤT trong các cơ sở của nó ở lượt (R112: hàng chờ soi, doanh nghiệp có cơ sở bậc A trước). Trả Map<mã doanh nghiệp, 0|1|2>. */
export async function bacTheoDoanhNghiep(db, luotId, nenTang) {
  const { rows } = await db.query(SELECT_CO_SO, [luotId, 0]);
  const m = new Map();
  for (const c of xepTheoBac(rows, nenTang)) {
    if (c.doanh_nghiep_id == null) continue;
    const r = BAC.indexOf(c.bac);
    const k = Number(c.doanh_nghiep_id);
    if (!m.has(k) || r < m.get(k)) m.set(k, r);
  }
  return m;
}

/** "Phần còn lại / phần bỏ có chủ đích" (§6.8): ô chưa quét + ô lỗi; cơ sở (không Đã loại) đã thấy trên thẻ mà chưa mở chi tiết, tách theo bậc. */
export async function phanBoConLai(db, luotId, nenTang) {
  const { rows: [o] } = await db.query(
    `SELECT count(*) FILTER (WHERE trang_thai = 'cho')::int AS cho, count(*) FILTER (WHERE trang_thai = 'loi')::int AS loi FROM scout.o_tim WHERE luot_id = $1`, [luotId]);
  const { rows } = await db.query(SELECT_CO_SO, [luotId, 0]);
  const coSoChuaMo = { A: 0, B: 0, C: 0 };
  for (const c of xepTheoBac(rows.filter((r) => r.chi_tiet_luc == null), nenTang)) coSoChuaMo[c.bac]++;
  return { oChuaQuet: o.cho + o.loi, oCho: o.cho, oLoi: o.loi, coSoChuaMo };
}

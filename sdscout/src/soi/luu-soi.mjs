// Lưu + đọc hồ sơ soi, cổng lọc, lần chấm trong DB (T-027, T-028). Mọi quyết định nằm ở hàm thuần (cong-loc, diem-scout, ket-luan);
// file này chỉ nối với DB. Chấm lại KHÔNG mạng: chỉ đọc ket_luan + lien_he đã lưu (AC-138, AC-175).
import { giaoDich } from '../chung/db.mjs';
import { chuanHoaKetLuan, gomKetLuan } from './ket-luan.mjs';
import { xetCongLoc, nguonLaCongKhai, kenhCapDoanhNghiep } from './cong-loc.mjs';
import { chamDiem } from './diem-scout.mjs';

const NGAY = (c) => `to_char(${c}, 'YYYY-MM-DD')`;

export async function taoHoSoSoi(pool, { doanhNghiepId, luotId, phanKhuc = null }) {
  const { rows } = await pool.query(
    `INSERT INTO scout.ho_so_soi (doanh_nghiep_id, luot_id, lan, phan_khuc)
     VALUES ($1, $2, COALESCE((SELECT max(lan) FROM scout.ho_so_soi WHERE doanh_nghiep_id = $1 AND luot_id = $2), 0) + 1, $3) RETURNING *`,
    [doanhNghiepId, luotId, phanKhuc]);
  return rows[0];
}

// trangThaiSoi: 'chờ soi' | 'đang soi' | 'soi dở' | 'soi đủ'. soi_du suy từ đó; DB không cho hồ sơ đã có lần chấm quay lại soi dở (FK kép).
export async function datTrangThaiSoi(pool, hoSoId, trangThaiSoi) {
  await pool.query(
    `UPDATE scout.ho_so_soi SET trang_thai_soi = $2, soi_du = ($2 = 'soi đủ'),
       bat_dau_luc = CASE WHEN $2 = 'đang soi' AND bat_dau_luc IS NULL THEN now() ELSE bat_dau_luc END,
       ket_thuc_luc = CASE WHEN $2 IN ('soi đủ', 'soi dở') THEN now() ELSE ket_thuc_luc END WHERE id = $1`,
    [hoSoId, trangThaiSoi]);
}

// Ghi một kết luận (R42: thiếu link/ngày xem → bị bỏ thành "không rõ"). Trùng (hồ sơ, mã, link) → thay bằng giá trị mới.
export async function ghiKetLuan(db, hoSoId, kl) {
  const r = chuanHoaKetLuan(kl);
  const { rows } = await db.query(
    `INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu, link, ngay_xem, ngay_dau_hieu, trich)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (ho_so_id, ma, (COALESCE(link, ''))) DO UPDATE SET gia_tri = EXCLUDED.gia_tri, muc_chung_cu = EXCLUDED.muc_chung_cu,
       ngay_xem = EXCLUDED.ngay_xem, ngay_dau_hieu = EXCLUDED.ngay_dau_hieu, trich = EXCLUDED.trich
     RETURNING id, ma, muc_chung_cu`,
    [hoSoId, r.ma, r.gia_tri, r.muc_chung_cu, r.link, r.ngay_xem, r.ngay_dau_hieu, r.trich]);
  return rows[0];
}

/**
 * AC-149 / AC-104 / AC-155: kết luận `maps_trang_thai` của doanh nghiệp, rút từ hồ sơ Maps Agent 1 đã đọc (KHÔNG mạng).
 * Mỗi cơ sở: tạm đóng cửa (cờ `truong_ghi_chu.maps_tam_dong`) | chưa đọc được (`truong_ghi_chu.ten = chua_doc_duoc`) | đang mở (thấy trong kết quả, không nhãn đóng cửa).
 * Doanh nghiệp: còn MỘT cơ sở đang mở → 'đang mở' (suy luận); mọi cơ sở tạm đóng → 'tạm đóng cửa' (thấy trực tiếp: nhãn nói thẳng);
 * còn lại → 'chưa đọc được'. Cơ sở Đã loại (đóng vĩnh viễn, ngoài ngành) không tham gia. Ghi đè dòng cũ của hồ sơ (một dòng mỗi hồ sơ).
 */
export async function ghiKetLuanMaps(db, hoSoId, doanhNghiepId, ngayXem) {
  const { rows } = await db.query(
    `SELECT id, link_maps, truong_ghi_chu, to_char(COALESCE(chi_tiet_luc, cap_nhat_luc) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS ngay
       FROM scout.co_so WHERE doanh_nghiep_id = $1 AND trang_thai <> 'Đã loại' ORDER BY id`, [doanhNghiepId]);
  await db.query(`DELETE FROM scout.ket_luan WHERE ho_so_id = $1 AND ma = 'maps_trang_thai'`, [hoSoId]);
  if (!rows.length) return null;
  const tam = (r) => r.truong_ghi_chu?.maps_tam_dong === true;
  const chuaDoc = (r) => r.truong_ghi_chu?.ten === 'chua_doc_duoc';
  const mo = rows.find((r) => !tam(r) && !chuaDoc(r));
  let kl;
  if (mo) kl = { ma: 'maps_trang_thai', giaTri: 'đang mở', mucChungCu: 'suy luận', link: mo.link_maps, ngayXem: mo.ngay ?? ngayXem };
  else if (rows.every(tam)) kl = { ma: 'maps_trang_thai', giaTri: 'tạm đóng cửa', mucChungCu: 'thấy trực tiếp', link: rows[0].link_maps, ngayXem: rows[0].ngay ?? ngayXem };
  else kl = { ma: 'maps_trang_thai', giaTri: 'chưa đọc được', mucChungCu: 'không rõ' };
  return ghiKetLuan(db, hoSoId, kl);
}

// Ghi một bước đã xong để lần chạy sau soi TIẾP, không làm lại (AC-184). jsonb gộp, không ghi đè bước khác.
export async function datBuocDaXong(db, hoSoId, buoc, giaTri = true) {
  await db.query(`UPDATE scout.ho_so_soi SET buoc_da_xong = buoc_da_xong || jsonb_build_object($2::text, $3::jsonb) WHERE id = $1`, [hoSoId, buoc, JSON.stringify(giaTri)]);
}
// Ghi nhận trạng thái từng NGUỒN của hồ sơ ("chua_kiem_duoc" ...) và bộ đếm lần thử; gộp như trên.
export async function datNguonSoi(db, hoSoId, khoa, giaTri) {
  await db.query(`UPDATE scout.ho_so_soi SET nguon = nguon || jsonb_build_object($2::text, $3::jsonb) WHERE id = $1`, [hoSoId, khoa, JSON.stringify(giaTri)]);
}
export async function docHoSoSoi(db, hoSoId) {
  return (await db.query('SELECT * FROM scout.ho_so_soi WHERE id = $1', [hoSoId])).rows[0] ?? null;
}

export async function docKetLuan(db, hoSoId) {
  const { rows } = await db.query(
    `SELECT ma, gia_tri, muc_chung_cu, link, ${NGAY('ngay_xem')} AS ngay_xem, ${NGAY('ngay_dau_hieu')} AS ngay_dau_hieu, trich FROM scout.ket_luan WHERE ho_so_id = $1 ORDER BY id`, [hoSoId]);
  return rows;
}

// Liên hệ của MỌI cơ sở thuộc doanh nghiệp (R41: kênh của doanh nghiệp = hợp kênh của các cơ sở đã khớp) + cờ không liên hệ + web hiện có.
export async function docLienHeDoanhNghiep(db, doanhNghiepId, tuKhoaLienHe = []) {
  const cs = (await db.query(`SELECT id, web_url, co_khong_lien_he FROM scout.co_so WHERE doanh_nghiep_id = $1 ORDER BY id`, [doanhNghiepId])).rows;
  const lh = (await db.query(
    `SELECT lh.id, lh.co_so_id, lh.loai, lh.gia_tri, lh.loai_lien_he,
            COALESCE((SELECT json_agg(json_build_object('nguon', n.nguon, 'url', n.url)) FROM scout.lien_he_nguon n WHERE n.lien_he_id = lh.id), '[]'::json) AS nguon
       FROM scout.lien_he lh JOIN scout.co_so c ON c.id = lh.co_so_id
      WHERE c.doanh_nghiep_id = $1 AND lh.dung_duoc ORDER BY lh.id`, [doanhNghiepId])).rows;
  const webCuaCoSo = new Map(cs.map((c) => [c.id, c.web_url]));
  return {
    coCoSoKhongLienHe: cs.some((c) => c.co_khong_lien_he),
    lienHe: lh.map((l) => ({ loai: l.loai, giaTri: l.gia_tri, loaiLienHe: l.loai_lien_he, nguonCongKhai: nguonLaCongKhai(l.nguon, webCuaCoSo.get(l.co_so_id), tuKhoaLienHe) })),
    soCoSo: cs.length
  };
}

/**
 * Xét cổng lọc cho một doanh nghiệp từ dữ liệu đã lưu và GHI kết quả vào scout.doanh_nghiep (+ kết luận N1 nếu có hồ sơ).
 * Đã loại = ẩn kèm lý do, KHÔNG xoá bản ghi (R48). opts: { hoSoId, ngayXet, cfgNganh, cfgDiem, cfgScout, webDocXong }
 */
export async function xetVaLuuCongLoc(pool, doanhNghiepId, { hoSoId = null, ngayXet, cfgNganh, cfgDiem, cfgScout, webDocXong = true }) {
  const kl = hoSoId ? gomKetLuan(await docKetLuan(pool, hoSoId)) : gomKetLuan([]);
  const lh = await docLienHeDoanhNghiep(pool, doanhNghiepId, cfgScout.web_co_so.tu_khoa_trang_lien_he);
  const kq = xetCongLoc({
    ngayXet, nhomNganh: cfgNganh.nhom_nganh ?? null, soNhanSu: kl.soNhanSu, soMucThieu: kl.soMucThieu, coPhanMemHangLon: kl.coPhanMemHangLon, dauHieuH: kl.dauHieuH,
    phanMemTongThe: kl.phanMemTongThe, soThanPhien12t: kl.soThanPhien12t, maps: kl.maps, dauHieuHoatDong: kl.dauHieuHoatDong, dangKy: kl.dangKy,
    lienHe: lh.lienHe, webDocXong, coCoSoKhongLienHe: lh.coCoSoKhongLienHe, daChaoLuc: null, trongSoKhongLienHe: false
  }, cfgDiem);
  await giaoDich(pool, async (c) => {
    await c.query(
      `UPDATE scout.doanh_nghiep SET trang_thai = CASE WHEN $2 = 'Đã nhận' AND trang_thai = 'Đã chấm' THEN 'Đã chấm' ELSE $2 END,
         ly_do_loai = $3, dieu_kien_thieu = $4::jsonb, dieu_kien_khong_dat = $5::jsonb, nhom_khach = $6, ghi_chu = $7, cap_nhat_luc = now() WHERE id = $1`,
      [doanhNghiepId, kq.trang_thai, kq.ly_do_loai, JSON.stringify(kq.dieu_kien_thieu), JSON.stringify(kq.dieu_kien_khong_dat), kq.nhom_khach, kq.ghi_chu.join('; ') || null]);
    if (hoSoId && kq.n1) await ghiKetLuan(c, hoSoId, { ma: 'N1', giaTri: 'đang hoạt động', mucChungCu: kq.n1.muc_chung_cu, link: kq.n1.link, ngayXem: kq.n1.ngay_xem, ngayDauHieu: kq.n1.ngay_dau_hieu });
  });
  return kq;
}

/**
 * Chấm (hoặc chấm lại) một hồ sơ soi ĐỦ: đọc ket_luan + liên hệ đã lưu → chamDiem → thêm một dòng lan_cham (dòng cũ giữ — AC-141).
 * KHÔNG mạng, KHÔNG AI. Chỉ doanh nghiệp Đã nhận / Đã chấm được chấm. opts: { cfgNganh, cfgDiem, cfgScout, nguonChuaKiemDuoc }
 */
export async function chamHoSo(pool, hoSoId, { cfgNganh, cfgDiem, cfgScout, nguonChuaKiemDuoc = [] }) {
  const hs = (await pool.query(`SELECT h.id, h.soi_du, h.doanh_nghiep_id, d.trang_thai, d.nhom_khach FROM scout.ho_so_soi h JOIN scout.doanh_nghiep d ON d.id = h.doanh_nghiep_id WHERE h.id = $1`, [hoSoId])).rows[0];
  if (!hs) throw new Error(`Không có hồ sơ soi ${hoSoId}`);
  if (!hs.soi_du) throw new Error(`Hồ sơ soi ${hoSoId} chưa soi đủ: không chấm (R71)`);
  if (!['Đã nhận', 'Đã chấm'].includes(hs.trang_thai)) throw new Error(`Doanh nghiệp ở trạng thái "${hs.trang_thai}": chỉ doanh nghiệp Đã nhận mới được chấm`);
  const kl = gomKetLuan(await docKetLuan(pool, hoSoId));
  const lh = await docLienHeDoanhNghiep(pool, hs.doanh_nghiep_id, cfgScout.web_co_so.tu_khoa_trang_lien_he);
  const kq = chamDiem({
    mauNganh: cfgNganh.mau_nganh ?? null, soNhanSu: kl.soNhanSu, linkNhanSu: kl.linkNhanSu,
    soDiemKinhDoanh: Math.max(kl.soDiemKinhDoanh ?? 0, lh.soCoSo) || null, linkDiemKinhDoanh: kl.linkDiemKinhDoanh,
    w: kl.w, phanHe: kl.phanHe, soViTri: kl.soViTri, moDiemMoi: kl.moDiemMoi, linkTangTruong: kl.linkTangTruong, thanPhien: kl.thanPhien,
    congNghe: kl.congNghe, nhomKhach: hs.nhom_khach, kenh: kenhCapDoanhNghiep(lh.lienHe), mucChungCu: kl.mucChungCu, nguonChuaKiemDuoc
  }, cfgDiem);
  const t = kq.diem;
  const dong = await giaoDich(pool, async (c) => {
    const r = await c.query(
      `INSERT INTO scout.lan_cham (ho_so_id, lan, t1, t2, t3, t4, t5, t6, t7, t8, diem_scout, hang, ly_do_hang, cho_xem_lai, ti_le_suy_luan, ghi_chu_tieu_chi, nguon_thieu, cau_hinh)
       VALUES ($1, COALESCE((SELECT max(lan) FROM scout.lan_cham WHERE ho_so_id = $1), 0) + 1, $2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17::jsonb) RETURNING *`,
      [hoSoId, t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], kq.diem_scout, kq.hang, kq.ly_do_hang, kq.cho_xem_lai, kq.ti_le_suy_luan,
        JSON.stringify(kq.tieu_chi), JSON.stringify(kq.nguon_thieu), JSON.stringify({ diem_scout: cfgDiem, mau_nganh: cfgNganh.mau_nganh ?? null, nhom_nganh: cfgNganh.nhom_nganh ?? null })]);
    await c.query(`UPDATE scout.doanh_nghiep SET trang_thai = 'Đã chấm', cap_nhat_luc = now() WHERE id = $1 AND trang_thai = 'Đã nhận'`, [hs.doanh_nghiep_id]);
    return r.rows[0];
  });
  return { lan_cham: dong, ket_qua: kq, so_kenh_cap_doanh_nghiep: kenhCapDoanhNghiep(lh.lienHe).size };
}


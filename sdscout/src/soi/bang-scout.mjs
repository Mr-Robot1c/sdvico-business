// Bảng xếp hạng scout của một lượt (T-029): dữ liệu cho `scout xem`, `scout bao-cao` và lệnh xác nhận hạng A chờ xem lại. Chỉ đọc DB (+ một UPDATE xác nhận).
// Hai bản: RÚT GỌN (mặc định: không liên hệ nào, không W9 — AC-181, R28) và ĐẦY ĐỦ (W9 + liên hệ cơ sở; chỉ ghi ra file quyền 600, không in màn hình).
import { giaoDich } from '../chung/db.mjs';
import { tienDoLuot, dsDoanhNghiepTrongLuot, thoiGianLuot, conViecSoi } from './tien-do.mjs';
import { napScout } from '../chung/cau-hinh.mjs';
import { mucTieuCuaLuot } from '../chung/muc-tieu.mjs';
import { tinhTrangQuet } from './tinh-trang-quet.mjs';

export const NHAN_DANG_CHAY = 'đang chạy, chưa đầy đủ';
export const NHAN_CHOT_SOM = 'đã chốt sớm, chưa quét hết'; // R115
export const CAU_KHONG_PHAI_CA_NGANH = 'Số của lượt này không phải số của cả ngành / cả khu vực.';
export const TIEU_CHI = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];

// Hạng hiệu lực (AC-133): hạng A chờ xem lại chưa được chủ xác nhận KHÔNG vào danh sách A; bị bác thì tính hạng B. Cột `hang` trong lan_cham giữ nguyên máy chấm.
export function hangHieuLuc(r) {
  if (r.hang !== 'A' || !r.cho_xem_lai) return { hang: r.hang, choXemLai: false };
  if (r.xac_nhan_ket_qua === 'xac_nhan') return { hang: 'A', choXemLai: false };
  if (r.xac_nhan_ket_qua === 'bac') return { hang: 'B', choXemLai: false };
  return { hang: 'A', choXemLai: true };
}

const dongTieuChi = (tc) => Object.fromEntries(TIEU_CHI.map((m) => [m, { diem: Number(tc?.[m]?.diem ?? 0), ly_do: tc?.[m]?.ly_do ?? null }]));

/**
 * @returns {Promise<object>} { luot, nhan, tienDo, thoiGian, bang: [...], chuaDuDuLieu, khongNhan, daLoai, dayDu }
 * bang: doanh nghiệp Đã chấm theo điểm giảm dần: { doanhNghiepId, ten, phanKhuc, hang, hangMay, choXemLai, diem, tieuChi: {T1..T8: {diem, ly_do}}, soTrucTiep, soSuyLuan, soKhongRo, nguonThieu, ghiChuXacNhan, w9?, lienHe? }
 */
export async function layBangScout(pool, luotId, { dayDu = false, cfg = null, bay = new Date() } = {}) {
  const { rows: [luot] } = await pool.query('SELECT * FROM scout.luot_tim WHERE id = $1', [luotId]);
  if (!luot) throw new Error(`Không có lượt ${luotId}`);
  if (luot.bo_cham !== 'scout') throw new Error(`Lượt ${luotId} không phải lượt scout (bộ chấm cũ đã gỡ, QD-030).`);
  const { rows } = await pool.query(
    `SELECT b.doanh_nghiep_id, b.ten, b.nhom_khach, b.phan_khuc, b.diem_scout, b.hang, b.ly_do_hang, b.cho_xem_lai, b.xac_nhan_luc, b.xac_nhan_ket_qua,
            b.nguon_thieu, b.ti_le_suy_luan, b.so_truc_tiep, b.so_suy_luan, b.so_khong_ro,
            (SELECT lc.ghi_chu_tieu_chi FROM scout.ho_so_soi h JOIN scout.lan_cham lc ON lc.ho_so_id = h.id WHERE h.doanh_nghiep_id = b.doanh_nghiep_id AND h.luot_id = b.luot_id ORDER BY lc.cham_luc DESC, lc.id DESC LIMIT 1) AS tieu_chi,
            (SELECT lc.xac_nhan_ghi_chu FROM scout.ho_so_soi h JOIN scout.lan_cham lc ON lc.ho_so_id = h.id WHERE h.doanh_nghiep_id = b.doanh_nghiep_id AND h.luot_id = b.luot_id ORDER BY lc.cham_luc DESC, lc.id DESC LIMIT 1) AS xac_nhan_ghi_chu,
            (SELECT h.id FROM scout.ho_so_soi h WHERE h.doanh_nghiep_id = b.doanh_nghiep_id AND h.luot_id = b.luot_id ORDER BY h.lan DESC LIMIT 1) AS ho_so_id
       FROM scout.v_bang_scout b WHERE b.luot_id = $1 ORDER BY b.diem_scout DESC, b.ten`, [luotId]);
  const bang = rows.map((r) => ({
    doanhNghiepId: r.doanh_nghiep_id, hoSoId: r.ho_so_id, ten: r.ten, nhomKhach: r.nhom_khach, phanKhuc: r.phan_khuc, diem: Number(r.diem_scout),
    hangMay: r.hang, lyDoHang: r.ly_do_hang, ...hangHieuLuc(r), xacNhanLuc: r.xac_nhan_luc, xacNhanKetQua: r.xac_nhan_ket_qua, ghiChuXacNhan: r.xac_nhan_ghi_chu,
    tieuChi: dongTieuChi(r.tieu_chi), soTrucTiep: r.so_truc_tiep, soSuyLuan: r.so_suy_luan, soKhongRo: r.so_khong_ro, tiLeSuyLuan: r.ti_le_suy_luan == null ? null : Number(r.ti_le_suy_luan),
    nguonThieu: [...new Set((r.nguon_thieu ?? []).map((x) => x.nguon))]
  }));
  if (dayDu && bang.length) { // W9 + liên hệ cơ sở: CHỈ bản đầy đủ
    const ids = bang.map((b) => b.hoSoId);
    const { rows: w9 } = await pool.query(`SELECT ho_so_id, gia_tri, link FROM scout.ket_luan WHERE ma = 'W9' AND ho_so_id = ANY($1::bigint[]) ORDER BY id`, [ids]);
    const { rows: lh } = await pool.query(
      `SELECT c.doanh_nghiep_id, l.loai, l.gia_tri, l.chi_nguoi_goi FROM scout.lien_he l JOIN scout.co_so c ON c.id = l.co_so_id WHERE l.dung_duoc AND c.doanh_nghiep_id = ANY($1::bigint[]) ORDER BY l.id`, [bang.map((b) => b.doanhNghiepId)]);
    for (const b of bang) {
      b.w9 = w9.filter((x) => x.ho_so_id === b.hoSoId).map((x) => ({ gia_tri: x.gia_tri, link: x.link }));
      b.lienHe = lh.filter((x) => x.doanh_nghiep_id === b.doanhNghiepId).map((x) => ({ loai: x.loai, gia_tri: x.gia_tri, chiNguoiGoi: x.chi_nguoi_goi === true })); // số di động công khai: nhãn "chỉ người gọi" (QD-022, F-10)
    }
  }
  const dn = await dsDoanhNghiepTrongLuot(pool, luotId);
  const xong = dn.filter((d) => d.giai_doan === 'xong');
  const { rows: daLoai } = await pool.query(
    `SELECT d.id, d.ten, d.ly_do_loai FROM scout.doanh_nghiep d WHERE d.trang_thai = 'Đã loại'
        AND EXISTS (SELECT 1 FROM scout.co_so c JOIN scout.co_so_luot cl ON cl.co_so_id = c.id WHERE c.doanh_nghiep_id = d.id AND cl.luot_id = $1) ORDER BY d.id`, [luotId]);
  const { rows: dungLs } = await pool.query(
    `SELECT COALESCE(phan_khuc, '') AS phan_khuc, tu_khoa, do_sau, count(*)::int AS so_o FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'bo_qua_loi_suat' GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`, [luotId]);
  const tienDo = await tienDoLuot(pool, luotId);
  const hoanTat = luot.trang_thai === 'Hoàn tất';
  const dangChot = luot.trang_thai === 'Đang chạy' && ['du_muc_tieu', 'chu_chot'].includes(luot.ly_do_dung);
  // R115: lượt Chốt sớm KHÔNG dùng nhãn "đang chạy" và không bỏ nhãn; lượt đã ngừng Maps mà còn doanh nghiệp chờ soi: "đang chốt".
  const nhan = hoanTat ? null : luot.trang_thai === 'Chốt sớm' ? NHAN_CHOT_SOM : dangChot ? `đang chốt: còn ${tienDo.choSoi + tienDo.soiDo + tienDo.coSoChuaGom} doanh nghiệp chờ soi` : NHAN_DANG_CHAY;
  const cfgScout = cfg ?? napScout();
  return {
    luot: { id: luot.id, nganh: luot.nganh, khuVuc: luot.khu_vuc, trangThai: luot.trang_thai, boCham: luot.bo_cham, lyDoDung: luot.ly_do_dung, mucTieu: mucTieuCuaLuot(luot), chotLuc: luot.chot_luc, chotSoDat: luot.chot_so_dat, biChanLuc: luot.bi_chan_luc },
    nhan, conViecSoi: conViecSoi(tienDo),
    tinhTrangQuet: await tinhTrangQuet(pool, luotId, { cfg: cfgScout, luot, bay }),
    tienDo, thoiGian: await thoiGianLuot(pool, luotId), dayDu,
    // Nhánh quét dừng theo lợi suất (AC-183): kèm lý do, để chủ biết lượt đầy đủ KHÔNG có nghĩa đã quét mọi ô.
    nhanhDungLoiSuat: dungLs.map((r) => ({ phanKhuc: r.phan_khuc || null, tuKhoa: r.tu_khoa, doSau: r.do_sau, soO: r.so_o, lyDo: 'hết lợi suất: từ khoá / tầng này không còn tìm thêm được cơ sở mới (ngưỡng ở config/scout.json maps.loi_suat)' })),
    bang,
    chuaDuDuLieu: xong.filter((d) => d.trang_thai === 'Chưa đủ dữ liệu').map((d) => ({ doanhNghiepId: d.id, ten: d.ten, dieuKienThieu: d.dieu_kien_thieu })),
    khongNhan: xong.filter((d) => d.trang_thai === 'Không nhận').map((d) => ({ doanhNghiepId: d.id, ten: d.ten, dieuKienKhongDat: d.dieu_kien_khong_dat })),
    daLoai: daLoai.map((d) => ({ doanhNghiepId: d.id, ten: d.ten, lyDo: d.ly_do_loai }))
  };
}

// Chủ xác nhận hoặc bác hồ sơ hạng A đang chờ xem lại (AC-133). Chỉ lần chấm MỚI NHẤT của lượt, chỉ khi đang có cờ chờ xem lại. ketQua: 'xac_nhan' | 'bac'.
export async function xacNhanHang(pool, luotId, doanhNghiepId, { ketQua, ghiChu = null }) {
  if (!['xac_nhan', 'bac'].includes(ketQua)) throw new Error('ketQua phải là xac_nhan hoặc bac');
  if (ketQua === 'bac' && !String(ghiChu ?? '').trim()) throw new Error('Bác hồ sơ phải kèm ghi chú (--ghi-chu "…").');
  return giaoDich(pool, async (c) => {
    const { rows: [lc] } = await c.query(
      `SELECT lc.id, lc.hang, lc.cho_xem_lai FROM scout.ho_so_soi h JOIN scout.lan_cham lc ON lc.ho_so_id = h.id
        WHERE h.doanh_nghiep_id = $1 AND h.luot_id = $2 ORDER BY lc.cham_luc DESC, lc.id DESC LIMIT 1 FOR UPDATE OF lc`, [doanhNghiepId, luotId]);
    if (!lc) throw new Error(`Doanh nghiệp ${doanhNghiepId} chưa có lần chấm nào trong lượt ${luotId}.`);
    if (!(lc.hang === 'A' && lc.cho_xem_lai)) throw new Error(`Doanh nghiệp ${doanhNghiepId} không ở trạng thái "hạng A chờ xem lại".`);
    await c.query(`UPDATE scout.lan_cham SET xac_nhan_luc = now(), xac_nhan_ket_qua = $2, xac_nhan_ghi_chu = $3 WHERE id = $1`, [lc.id, ketQua, ghiChu ? String(ghiChu).slice(0, 500) : null]);
    await c.query(`INSERT INTO scout.nhat_ky (luot_id, agent, loai, noi_dung) VALUES ($1,'cli','xac_nhan_hang',$2)`, [luotId, `chủ ${ketQua === 'xac_nhan' ? 'xác nhận hạng A' : 'bác hạng A (→ B)'} cho doanh nghiệp ${doanhNghiepId}`]);
    return { lanChamId: lc.id, ketQua };
  });
}

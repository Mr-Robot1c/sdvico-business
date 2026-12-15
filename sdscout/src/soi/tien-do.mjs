import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { mucTieuCuaLuot, soDoanhNghiepDat, duMucTieu, soVn } from '../chung/muc-tieu.mjs';

// Tiến độ + điều kiện Hoàn tất của lượt scout (R70, AC-183, AC-185, AC-190). Chỉ đọc DB, không mạng.
// Lượt ĐẦY ĐỦ khi: mọi ô quét đã kết thúc (ô `loi` CHƯA xử lý chặn Hoàn tất — R70, AC-183; xử lý bằng `scout luot dat-lai-o-loi`; ô `bo_qua_loi_suat` là kết thúc có chủ đích), mọi cơ sở đã tìm xong và đã gom, mọi doanh nghiệp không Đã loại đã soi đủ (hoặc đã tới trạng thái cuối).
// Doanh nghiệp Chưa đủ dữ liệu / Không nhận là trạng thái cuối (hồ sơ soi đủ, không có điểm), KHÔNG tính là soi dở (AC-190).
// Thời gian mục tiêu KHÔNG tham gia điều kiện nào ở đây (QD-027, AC-182).

// Doanh nghiệp của lượt (không Đã loại) kèm hồ sơ soi mới nhất của lượt và phân khúc.
export async function dsDoanhNghiepTrongLuot(db, luotId) {
  const { rows } = await db.query(
    `SELECT d.id, d.ten, d.khoa, d.chua_gop, d.trang_thai, d.dieu_kien_thieu, d.dieu_kien_khong_dat, d.ly_do_loai, h.id AS ho_so_id, h.trang_thai_soi, h.nguon, h.buoc_da_xong,
            COALESCE(h.phan_khuc, (SELECT min(cl.phan_khuc) FROM scout.co_so c2 JOIN scout.co_so_luot cl ON cl.co_so_id = c2.id AND cl.luot_id = $1 WHERE c2.doanh_nghiep_id = d.id)) AS phan_khuc
       FROM scout.doanh_nghiep d
       LEFT JOIN LATERAL (SELECT * FROM scout.ho_so_soi WHERE doanh_nghiep_id = d.id AND luot_id = $1 ORDER BY lan DESC LIMIT 1) h ON true
      WHERE d.trang_thai <> 'Đã loại'
        AND EXISTS (SELECT 1 FROM scout.co_so c JOIN scout.co_so_luot cl ON cl.co_so_id = c.id WHERE c.doanh_nghiep_id = d.id AND cl.luot_id = $1)
      ORDER BY d.id`, [luotId]);
  // Doanh nghiệp đã được quyết ở lượt khác và chưa có hồ sơ ở lượt này: không soi lại ở đây (quét lại hạng B là T-036).
  return rows.filter((r) => r.ho_so_id != null || r.trang_thai === 'Chờ xét').map((r) => ({
    ...r,
    giai_doan: r.ho_so_id == null || r.trang_thai_soi === 'chờ soi' ? 'cho_soi' : r.trang_thai_soi === 'soi đủ' ? 'xong' : 'soi_do'
  }));
}

export async function tienDoLuot(db, luotId) {
  const { rows: oRows } = await db.query(
    `SELECT COALESCE(phan_khuc, '') AS phan_khuc, count(*) FILTER (WHERE trang_thai = 'cho')::int AS con_lai, count(*) FILTER (WHERE trang_thai = 'loi')::int AS loi,
            count(*) FILTER (WHERE trang_thai = 'bo_qua_loi_suat')::int AS bo_qua
       FROM scout.o_tim WHERE luot_id = $1 GROUP BY 1`, [luotId]);
  const { rows: [cs] } = await db.query(
    `SELECT count(*) FILTER (WHERE c.tim_xong_luc IS NULL)::int AS chua_tim, count(*) FILTER (WHERE c.tim_xong_luc IS NOT NULL AND c.doanh_nghiep_id IS NULL)::int AS chua_gom
       FROM scout.co_so_luot cl JOIN scout.co_so c ON c.id = cl.co_so_id WHERE cl.luot_id = $1 AND c.trang_thai <> 'Đã loại'`, [luotId]);
  const dn = await dsDoanhNghiepTrongLuot(db, luotId);
  const theoPhanKhuc = {};
  const pk = (k) => (theoPhanKhuc[k ?? ''] ??= { nhanhConLai: 0, soiDo: 0, choSoi: 0 });
  for (const o of oRows) pk(o.phan_khuc).nhanhConLai += o.con_lai;
  const dem = (gd) => dn.filter((r) => r.giai_doan === gd).length;
  for (const r of dn) { if (r.giai_doan === 'soi_do') pk(r.phan_khuc).soiDo++; if (r.giai_doan === 'cho_soi') pk(r.phan_khuc).choSoi++; }
  const t = {
    nhanhConLai: oRows.reduce((a, o) => a + o.con_lai, 0), nhanhLoi: oRows.reduce((a, o) => a + o.loi, 0), nhanhBoQua: oRows.reduce((a, o) => a + o.bo_qua, 0),
    coSoChuaTim: cs.chua_tim, coSoChuaGom: cs.chua_gom,
    soiDo: dem('soi_do'), choSoi: dem('cho_soi'), soiDu: dem('xong'),
    chuaDuDuLieu: dn.filter((r) => r.trang_thai === 'Chưa đủ dữ liệu' && r.giai_doan === 'xong').length,
    khongNhan: dn.filter((r) => r.trang_thai === 'Không nhận' && r.giai_doan === 'xong').length,
    daCham: dn.filter((r) => r.trang_thai === 'Đã chấm').length,
    theoPhanKhuc
  };
  t.dayDu = t.nhanhConLai === 0 && t.nhanhLoi === 0 && t.coSoChuaTim === 0 && t.coSoChuaGom === 0 && t.soiDo === 0 && t.choSoi === 0;
  return t;
}

// Đặt Hoàn tất khi (và chỉ khi) lượt scout đầy đủ. Trả { hoanTat, tienDo }.
export async function xetHoanTat(db, luotId) {
  const tienDo = await tienDoLuot(db, luotId);
  if (!tienDo.dayDu) return { hoanTat: false, tienDo };
  // R70: vừa đầy đủ vừa đủ mục tiêu thì ghi Hoàn tất; DB không cho Hoàn tất đi với lý do "du_muc_tieu" / "chu_chot" nên lý do đó bị xoá (lý do đầy đủ còn lại: quet_het / loi_suat).
  const { rowCount } = await db.query(`UPDATE scout.luot_tim SET trang_thai = 'Hoàn tất', hoan_tat_luc = now(), ly_do_dung = CASE WHEN ly_do_dung IN ('du_muc_tieu', 'chu_chot') THEN NULL ELSE ly_do_dung END WHERE id = $1 AND bo_cham = 'scout' AND trang_thai = 'Đang chạy'`, [luotId]);
  return { hoanTat: rowCount > 0, tienDo };
}

// Còn doanh nghiệp chờ soi / soi dở, hoặc cơ sở đã tìm xong mà chưa gom: lượt đang chốt còn việc soi (không chạm Maps).
export const conViecSoi = (t) => t.soiDo + t.choSoi + t.coSoChuaGom > 0;

/**
 * Xét kết thúc lượt (R70, R114, R115) — gọi sau mỗi lần chạy soi (và sau mỗi vòng của vòng chạy nền). Thứ tự:
 *  1. đầy đủ → Hoàn tất (kể cả khi cũng đủ mục tiêu kết quả);
 *  2. lượt có mục tiêu kết quả và số doanh nghiệp đạt >= số của mục tiêu → ghi lý do "du_muc_tieu" (ngừng Maps), vẫn Đang chạy;
 *  3. lượt Đang chạy mang lý do du_muc_tieu / chu_chot mà hết việc soi → Chốt sớm. Ô chưa quét, ô lỗi, cơ sở chưa mở chi tiết GIỮ NGUYÊN, không xoá gì.
 * Thời gian mục tiêu KHÔNG tham gia. Trả { hoanTat, chotSom, vuaDuMucTieu, tienDo, soDat, mucTieu }.
 */
export async function xetKetThuc(db, luotId) {
  const { hoanTat, tienDo } = await xetHoanTat(db, luotId);
  const kq = { hoanTat, chotSom: false, vuaDuMucTieu: false, tienDo, soDat: null, mucTieu: null };
  if (hoanTat) return kq;
  const { rows: [l] } = await db.query('SELECT * FROM scout.luot_tim WHERE id = $1', [luotId]);
  if (!l || l.bo_cham !== 'scout' || l.trang_thai !== 'Đang chạy') return kq;
  kq.mucTieu = mucTieuCuaLuot(l);
  if (kq.mucTieu) kq.soDat = (await soDoanhNghiepDat(db, luotId, kq.mucTieu.diem)).dat;
  if (kq.mucTieu && !['du_muc_tieu', 'chu_chot'].includes(l.ly_do_dung) && duMucTieu(kq.soDat, kq.mucTieu.so)) {
    await db.query(`UPDATE scout.luot_tim SET ly_do_dung = 'du_muc_tieu', chot_luc = now(), chot_so_dat = $2 WHERE id = $1 AND trang_thai = 'Đang chạy'`, [luotId, kq.soDat]);
    await ghiNhatKy(db, { luotId, agent: 'soi', loai: 'du_muc_tieu', noiDung: `đủ mục tiêu kết quả: ${kq.soDat} trên ${kq.mucTieu.so} doanh nghiệp từ ${soVn(kq.mucTieu.diem)} điểm — ngừng mọi việc trên Maps, soi nốt doanh nghiệp đã gom rồi Chốt sớm` });
    kq.vuaDuMucTieu = true;
    l.ly_do_dung = 'du_muc_tieu';
  }
  if (['du_muc_tieu', 'chu_chot'].includes(l.ly_do_dung) && !conViecSoi(tienDo)) {
    const { rowCount } = await db.query(`UPDATE scout.luot_tim SET trang_thai = 'Chốt sớm' WHERE id = $1 AND trang_thai = 'Đang chạy' AND ly_do_dung IN ('du_muc_tieu', 'chu_chot')`, [luotId]);
    if (rowCount) await ghiNhatKy(db, { luotId, agent: 'soi', loai: 'chot_som', noiDung: `lượt ${luotId} thành Chốt sớm (${l.ly_do_dung === 'du_muc_tieu' ? 'đủ mục tiêu kết quả' : 'chủ chốt'}): còn ${tienDo.nhanhConLai} ô chưa quét, ${tienDo.nhanhLoi} ô lỗi, ${tienDo.coSoChuaTim} cơ sở chưa mở chi tiết — giữ nguyên, mở lại được` });
    kq.chotSom = rowCount > 0;
  }
  return kq;
}

// Thời gian thực tế (phút) = tổng các lần chạy đã kết thúc của MỌI agent trên lượt; chênh so với mục tiêu; từ lúc mở tới lúc đầy đủ (AC-186).
export async function thoiGianLuot(db, luotId) {
  const { rows: [r] } = await db.query(
    `SELECT l.muc_tieu_phut, l.trang_thai, l.hoan_tat_luc, l.mo_luc,
            COALESCE((SELECT sum(extract(epoch FROM (ket_thuc_luc - bat_dau_luc))) FROM scout.lan_chay WHERE luot_id = l.id AND ket_thuc_luc IS NOT NULL), 0) / 60.0 AS thuc_te_phut,
            (SELECT count(*) FROM scout.lan_chay WHERE luot_id = l.id)::int AS so_lan_chay
       FROM scout.luot_tim l WHERE l.id = $1`, [luotId]);
  if (!r) return null;
  const thucTe = Math.round(Number(r.thuc_te_phut) * 10) / 10;
  const muc = r.muc_tieu_phut;
  const daChay = r.so_lan_chay > 0; // spec §6.8: lượt chưa chạy lần nào ghi "chưa chạy", không ghi 0 phút, không tính chênh
  return {
    daChay, thucTePhut: thucTe, mucTieuPhut: muc ?? null, chenhPhut: muc == null || !daChay ? null : Math.round((thucTe - muc) * 10) / 10,
    vuotMucTieu: daChay && muc != null && thucTe > muc,
    tuMoToiDayDuPhut: r.trang_thai === 'Hoàn tất' && r.hoan_tat_luc && r.mo_luc ? Math.round(((r.hoan_tat_luc - r.mo_luc) / 60000) * 10) / 10 : null
  };
}

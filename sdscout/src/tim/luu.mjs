// Ghi DB của Agent 1. Mọi SQL dùng tham số. Luật chống trùng nằm ở ràng buộc DB; code chỉ dùng upsert trong giao dịch.
import { dauBam } from '../chung/dau-bam.mjs';
import { giaoDich } from '../chung/db.mjs';
import { diemTrongDaGiac, luoiBanDau, chiaO4, oGiaoDaGiac, zoomChoO } from '../chung/hinh-hoc.mjs';
import { tenChuanHoa } from '../chung/chuan-hoa.mjs';
import { loaiHinhTrongNganh } from './doc-maps.mjs';
import { ngayVn } from '../chung/gio-vn.mjs';
import { dieuThieuDeMoLuotScout } from '../chung/cau-hinh.mjs';
import { chuanMucTieu, mucTieuMacDinh, soVn } from '../chung/muc-tieu.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { coSdtTheTuThe } from './bac-uu-tien.mjs';
import { congBiChan } from './cong-bi-chan.mjs';

export function laTrungLuotHomNay(e) {
  return e.code === '23505' && e.constraint === 'mot_luot_moi_khu_vuc_moi_ngay';
}

// 00:00 ngày kế tiếp theo giờ VN (AC-81)
export function thoiDiemSomNhatMoLuot(bay = new Date()) {
  return `${ngayVn(new Date(bay.getTime() + 86400_000))} 00:00`;
}

// Mọi lượt là lượt scout (F-002; bộ chấm cũ F-001 đã gỡ, QD-030). Ngành chưa có phân khúc / nhóm ngành thì TỪ CHỐI. Guard đặt Ở ĐÂY, hàm dùng chung (AC-191):
// ngành thiếu điều kiện thì từ chối trước mọi INSERT, nên không có lượt, không có ô, không có truy vấn Maps.
// mucTieu (R114, R116): undefined = lấy từ config `muc_tieu_ket_qua`; null = KHÔNG mục tiêu (chạy tới đầy đủ); { so, diem? } = chủ đưa (điểm bỏ trống = điểm trong config).
export async function moLuot(pool, { nganh, khuVuc, cfgNganh, cfgKhuVuc, cfgScout, mucTieuPhut = null, mucTieu = undefined, bay = new Date() }) {
  const m = cfgScout.maps;
  const bayLuc = bay; // nhật ký theo đúng đồng hồ của lệnh (test: đồng hồ giả)
  const mt = mucTieu === undefined ? mucTieuMacDinh(cfgScout) : mucTieu === null ? null : chuanMucTieu(mucTieu, cfgScout);
  const cong = await congBiChan(pool, cfgScout, bay); // P-75: mở lượt (kể cả khu vực khác) KHÔNG phải đường vòng qua mốc bị chặn
  if (cong.dong && cong.phan === 'i') throw new Error(`TỪ CHỐI: ${cong.lyDo}.`);
  if (cfgNganh.phan_khuc === undefined) throw new Error(`TỪ CHỐI: ngành "${nganh}" chưa có "phan_khuc" trong config/nganh/${nganh}.json: chỉ mở được lượt scout (bộ chấm cũ đã gỡ, QD-030). Chủ khai phân khúc + nhóm ngành rồi mở lại.`);
  const thieu = dieuThieuDeMoLuotScout(cfgNganh);
  if (thieu.length) throw new Error(`TỪ CHỐI: ngành "${nganh}" chưa đủ điều kiện mở lượt scout, còn thiếu: ${thieu.join('; ')}. Chủ khai trong config/nganh/${nganh}.json rồi mở lại.`);
  if (mucTieuPhut != null && !(Number.isInteger(mucTieuPhut) && mucTieuPhut > 0)) throw new Error('--muc-tieu-phut phải là số nguyên dương (phút).');
  const goc = luoiBanDau(cfgKhuVuc.khung_bao, m.luoi_ban_dau).filter((o) => oGiaoDaGiac(o, cfgKhuVuc.da_giac));
  // (phân khúc, từ khoá) theo thứ tự khai
  const truyVan = cfgNganh.phan_khuc.flatMap((p) => p.tu_khoa_maps.map((tk) => ({ tuKhoa: tk, phanKhuc: p.ma })));
  try {
    return await giaoDich(pool, async (c) => {
      const { rows } = await c.query(
        `INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham, muc_tieu_phut, pham_vi, muc_tieu_so, muc_tieu_diem) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [nganh, khuVuc, JSON.stringify(cfgNganh.tu_khoa_maps), 'scout', mucTieuPhut, JSON.stringify({ khu_vuc: khuVuc, phan_khuc: cfgNganh.phan_khuc.map((p) => p.ma) }), mt?.so ?? null, mt?.diem ?? null]
      );
      const luotId = rows[0].id;
      for (const { tuKhoa, phanKhuc } of truyVan) {
        for (const o of goc) {
          const zoom = zoomChoO(o, m.chieu_rong_khung_ket_qua_px, { zoomToiThieu: m.zoom_nho_nhat, zoomToiDa: m.zoom_toi_da });
          await c.query(
            `INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc) VALUES ($1,$2,$3,0,$4,$5,$6,$7,$8,$9)`,
            [luotId, tuKhoa, o.ma, o.latS, o.latN, o.lngW, o.lngE, zoom, phanKhuc]
          );
        }
      }
      await ghiNhatKy(c, { luotId, agent: 'cli', loai: 'luot_mo', luc: bayLuc, noiDung: `mở lượt ${luotId}: ${nganh} / ${khuVuc}${mt ? `, mục tiêu kết quả ${mt.so} doanh nghiệp từ ${soVn(mt.diem)} điểm` : ', không mục tiêu kết quả (chạy tới đầy đủ)'}` }); // lệnh của chủ: mở khoá cổng bị chặn (P-75 ii)
      return { luotId, soO: goc.length * truyVan.length, boCham: 'scout', mucTieu: mt };
    });
  } catch (e) {
    if (laTrungLuotHomNay(e)) {
      throw new Error(`TỪ CHỐI: khu vực "${khuVuc}" đã mở một lượt hôm nay (giờ VN). Mỗi khu vực tối đa 1 lượt mới/ngày (R33); sớm nhất ${thoiDiemSomNhatMoLuot()} giờ VN.`);
    }
    throw e;
  }
}

// Chia ô bão hoà thành 4 ô con (chỉ ô con giao đa giác), đánh dấu ô cha 'da_chia'.
export async function chiaOCon(c, o, cfgKhuVuc, cfgScout) {
  const m = cfgScout.maps;
  const cha = { ma: o.o_ma, latS: o.lat_s, latN: o.lat_n, lngW: o.lng_w, lngE: o.lng_e };
  let them = 0;
  for (const con of chiaO4(cha).filter((x) => oGiaoDaGiac(x, cfgKhuVuc.da_giac))) {
    const r = await c.query(
      `INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, cha_id, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (luot_id, tu_khoa, o_ma) DO NOTHING`,
      [o.luot_id, o.tu_khoa, con.ma, o.do_sau + 1, o.id, con.latS, con.latN, con.lngW, con.lngE, Math.min(m.zoom_toi_da, o.zoom + 1), o.phan_khuc ?? null]
    );
    them += r.rowCount;
  }
  return them;
}

// Lưu một thẻ danh sách. Trả về 'moi' | 'cu' | 'ngoai_khu_vuc' | 'chua_ro_khu_vuc' (R36).
export async function luuTheDanhSach(pool, luotId, the, { cfgNganh, cfgKhuVuc, nganh, khuVuc, phanKhuc = null, tuKhoa = null }) {
  const coSdtThe = coSdtTheTuThe(the.sdtThe); // P-77: CHỈ cờ có / không; chuỗi số của thẻ không đi tiếp
  return giaoDich(pool, async (c) => {
    if (the.lat == null || the.lng == null) {
      // R36: chỉ mã địa điểm + lý do; không tên/địa chỉ/toạ độ/liên hệ
      await c.query(`INSERT INTO scout.luot_ngoai_khu_vuc (luot_id, ma_dia_diem_maps, ly_do) VALUES ($1,$2,'chua_ro_toa_do') ON CONFLICT DO NOTHING`, [luotId, the.ma]);
      return 'chua_ro_khu_vuc';
    }
    if (!diemTrongDaGiac(the.lat, the.lng, cfgKhuVuc.da_giac)) {
      await c.query(`INSERT INTO scout.luot_ngoai_khu_vuc (luot_id, ma_dia_diem_maps, ly_do) VALUES ($1,$2,'ngoai_da_giac') ON CONFLICT DO NOTHING`, [luotId, the.ma]);
      return 'ngoai_khu_vuc';
    }
    const trongNganh = loaiHinhTrongNganh(the.loaiHinh, cfgNganh.loai_hinh_chap_nhan, cfgNganh.loai_hinh_bat_dau_bang);
    let trangThai = 'Đã tìm thấy';
    let lyDo = null;
    if (the.dongCuaVinhVien) { trangThai = 'Đã loại'; lyDo = 'đóng cửa vĩnh viễn'; }
    else if (trongNganh === false) { trangThai = 'Đã loại'; lyDo = 'ngoài ngành'; }
    const r = await c.query(
      `INSERT INTO scout.co_so (ma_dia_diem_maps, place_id, ten, ten_chuan_hoa, loai_hinh, link_maps, lat, lng, web_url,
                               diem_sao, so_danh_gia, nganh, khu_vuc, luot_dau_tien_id, trang_thai, ly_do_loai, truong_ghi_chu, co_sdt_the)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$19)
       ON CONFLICT (ma_dia_diem_maps) DO UPDATE SET
         truong_ghi_chu = CASE WHEN $18::boolean THEN scout.co_so.truong_ghi_chu || '{"maps_tam_dong": true}'::jsonb ELSE scout.co_so.truong_ghi_chu END, -- chỉ trang chi tiết (luuChiTiet) mới gỡ cờ
         diem_sao = COALESCE(EXCLUDED.diem_sao, scout.co_so.diem_sao),
         so_danh_gia = COALESCE(EXCLUDED.so_danh_gia, scout.co_so.so_danh_gia),
         web_url = COALESCE(scout.co_so.web_url, EXCLUDED.web_url),
         place_id = COALESCE(scout.co_so.place_id, EXCLUDED.place_id),
         co_sdt_the = COALESCE(scout.co_so.co_sdt_the, false) OR EXCLUDED.co_sdt_the, -- có số ở BẤT KỲ lần thấy thẻ nào thì là có
         cap_nhat_luc = now()
       RETURNING id, (xmax = 0) AS moi_chen`,
      [the.ma, the.placeId, the.ten, tenChuanHoa(the.ten), the.loaiHinh, the.link, the.lat, the.lng, the.web,
       the.diemSao, the.soDanhGia, nganh, khuVuc, luotId, trangThai, lyDo, JSON.stringify(the.tamDongCua ? { maps_tam_dong: true } : {}), !!the.tamDongCua, coSdtThe]
    );
    const { id, moi_chen: moi } = r.rows[0];
    // AC-2: unique (cơ sở, lượt); "mới" = dòng co_so chưa có trước lượt này (giữ giá trị của lần thấy đầu trong lượt)
    await c.query('INSERT INTO scout.co_so_luot (co_so_id, luot_id, la_moi, phan_khuc, tu_khoa) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [id, luotId, moi, phanKhuc, tuKhoa]); // từ khoá ĐẦU TIÊN tìm thấy (R119)
    return moi ? 'moi' : 'cu';
  });
}

// Thêm một liên hệ + nguồn. Bỏ nếu cơ sở có cờ không liên hệ hoặc giá trị khớp dấu băm yêu cầu xoá (R26).
export async function themLienHe(db, { coSoId, loai, giaTri, loaiLienHe, nguon, url, khoaHmac }) {
  if (!url) return 'bo_thieu_nguon'; // R5: không có URL nguồn thì không lưu
  const cs = await db.query('SELECT co_khong_lien_he FROM scout.co_so WHERE id = $1', [coSoId]);
  if (!cs.rows[0] || cs.rows[0].co_khong_lien_he) return 'bo_co_khong_lien_he';
  const db_ = await db.query('SELECT 1 FROM scout.dau_bam_xoa WHERE dau_bam = $1', [dauBam(giaTri, khoaHmac)]);
  if (db_.rowCount) return 'bo_dau_bam';
  const r = await db.query(
    `INSERT INTO scout.lien_he (co_so_id, loai, gia_tri, loai_lien_he, dung_duoc, nguon_url)
     VALUES ($1,$2,$3,$4,true,$5)
     ON CONFLICT (co_so_id, loai, gia_tri) DO UPDATE SET lay_luc = now() RETURNING id`,
    [coSoId, loai, giaTri, loaiLienHe, url]
  );
  await db.query(
    `INSERT INTO scout.lien_he_nguon (lien_he_id, nguon, url) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
    [r.rows[0].id, nguon, url]
  );
  return 'da_luu';
}

// Ghi kết quả trang chi tiết Maps vào co_so + liên hệ SĐT từ Maps.
export async function luuChiTiet(pool, coSoId, ct, { khoaHmac, chuanHoaSdt, loaiLienHeSdt, linkMaps }) {
  return giaoDich(pool, async (c) => {
    const ghiChu = ct.docDuoc ? { ...ct.thieu } : { ten: 'chua_doc_duoc' };
    if (ct.docDuoc && ct.tamDongCua) ghiChu.maps_tam_dong = true; // AC-104: soi ghi thành kết luận maps_trang_thai
    if (ct.docDuoc) {
      await c.query('SAVEPOINT pc');
      try {
        await c.query('UPDATE scout.co_so SET plus_code = $2 WHERE id = $1', [coSoId, ct.plusCode]);
      } catch (e) {
        if (e.code !== '23505') throw e;
        await c.query('ROLLBACK TO SAVEPOINT pc'); // trùng khoá dự phòng R2: giữ plus_code cũ, không làm hỏng lượt
        ghiChu.plus_code = 'trung_khoa_du_phong';
      }
      await c.query(
        `UPDATE scout.co_so SET dia_chi = COALESCE($2, dia_chi), web_url = COALESCE($3, web_url),
           gio_mo_cua = COALESCE($4, gio_mo_cua), diem_sao = COALESCE($5, diem_sao), so_danh_gia = COALESCE($6, so_danh_gia),
           loai_hinh = COALESCE($7, loai_hinh), truong_ghi_chu = $8, chi_tiet_luc = now(), cap_nhat_luc = now()
         WHERE id = $1`,
        [coSoId, ct.diaChi, ct.web, ct.gioMoCua, ct.diemSao, ct.soDanhGia, ct.loaiHinh, JSON.stringify(ghiChu)]
      );
      const sdt = ct.sdtTho ? chuanHoaSdt(ct.sdtTho) : null;
      if (sdt) await themLienHe(c, { coSoId, loai: 'sdt', giaTri: sdt, loaiLienHe: loaiLienHeSdt(sdt), nguon: 'maps', url: linkMaps, khoaHmac });
    } else {
      await c.query(`UPDATE scout.co_so SET truong_ghi_chu = $2, chi_tiet_luc = now(), cap_nhat_luc = now() WHERE id = $1`, [coSoId, JSON.stringify(ghiChu)]);
    }
  });
}

// Chi tiết đọc xong thì phân loại ngoài ngành lại theo loại hình chính xác của trang chi tiết.
export async function loaiNeuNgoaiNganh(pool, coSoId, loaiHinh, cfgNganh) {
  if (loaiHinhTrongNganh(loaiHinh, cfgNganh.loai_hinh_chap_nhan, cfgNganh.loai_hinh_bat_dau_bang) === false) {
    await pool.query(`UPDATE scout.co_so SET trang_thai = 'Đã loại', ly_do_loai = 'ngoài ngành' WHERE id = $1 AND trang_thai = 'Đã tìm thấy' AND NOT (truong_ghi_chu ? 'khoi_phuc')`, [coSoId]);
    return true;
  }
  return false;
}

export async function hangDoiCoSo(pool, luotId, ngayCu, gioiHan = 1, loaiTru = []) {
  const { rows } = await pool.query(
    `SELECT c.id, c.ma_dia_diem_maps, c.link_maps, c.web_url, c.chi_tiet_luc, c.lien_he_web_luc
       FROM scout.co_so c JOIN scout.co_so_luot cl ON cl.co_so_id = c.id
      WHERE cl.luot_id = $1 AND c.trang_thai <> 'Đã loại'
        AND (c.tim_xong_luc IS NULL OR c.chi_tiet_luc IS NULL OR c.chi_tiet_luc < now() - make_interval(days => $2))
        AND c.id <> ALL($4::bigint[])
      ORDER BY c.id LIMIT $3`,
    [luotId, ngayCu, gioiHan, loaiTru]
  );
  return rows;
}

// luc (Date, tuỳ chọn): "bây giờ" của đồng hồ giả (vòng chạy nền / test); mặc định giờ DB. Trần đếm CHUNG mọi lượt (R33).
export async function demNhatKy(pool, loai, { gan, luc = null }) {
  const dieuKien = gan === 'gio' ? `tao_luc > COALESCE($2::timestamptz, now()) - interval '1 hour' AND tao_luc <= COALESCE($2::timestamptz, now())`
    : `(tao_luc AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = (COALESCE($2::timestamptz, now()) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM scout.nhat_ky WHERE loai = $1 AND ${dieuKien}`, [loai, luc]);
  return rows[0].n;
}

// Số ms nữa trần truy vấn mỗi giờ mở lại: khi nhật ký truy vấn của 60 phút gần nhất tụt xuống dưới `tran`. 0 nếu đang chưa chạm trần.
export async function msToiKhiTranTruyVanMo(pool, tran, luc = null) {
  const { rows } = await pool.query(
    `SELECT tao_luc FROM scout.nhat_ky WHERE loai = 'truy_van' AND tao_luc > COALESCE($1::timestamptz, now()) - interval '1 hour' AND tao_luc <= COALESCE($1::timestamptz, now()) ORDER BY tao_luc DESC LIMIT $2`, [luc, tran]);
  if (rows.length < tran) return 0;
  const bay = luc ? luc.getTime() : Date.now();
  return Math.max(0, rows[tran - 1].tao_luc.getTime() + 3600_000 - bay + 1000);
}

// ba-spec §6.5: chủ khôi phục cơ sở Đã loại. Cờ khoi_phuc ngăn máy loại lại vì cùng lý do "ngoài ngành" khi đọc chi tiết.
export async function khoiPhucCoSo(db, id) {
  const r = await db.query(
    `UPDATE scout.co_so SET trang_thai = 'Đã tìm thấy', ly_do_loai = NULL, tim_xong_luc = NULL,
            truong_ghi_chu = truong_ghi_chu || '{"khoi_phuc": true}'::jsonb, cap_nhat_luc = now()
      WHERE id = $1 AND trang_thai = 'Đã loại' RETURNING id`, [id]);
  return r.rowCount === 1;
}

// ---- T-010: lợi suất ----
// Số cơ sở (không bị loại) đã thuộc lượt. Lợi suất của một truy vấn = hiệu của hai lần đếm trước/sau khi lưu các thẻ của nó.
export async function demCoSoCuaLuot(db, luotId) {
  const { rows: [r] } = await db.query(
    `SELECT count(*)::int AS n FROM scout.co_so_luot cl JOIN scout.co_so c ON c.id = cl.co_so_id WHERE cl.luot_id = $1 AND c.trang_thai <> 'Đã loại'`, [luotId]);
  return r.n;
}

// Sau khi ô `o` xong: nhóm (từ khoá, tầng) hết lợi suất thì bỏ qua mọi ô còn 'cho' của từ khoá đó ở tầng này và sâu hơn. Trả số ô bỏ qua (0 = chưa dừng).
export async function dungNhomNeuHetLoiSuat(db, o, cfgLoiSuat, dungTheoLoiSuat) {
  if (cfgLoiSuat.bat === false) return 0;
  const { rows } = await db.query(
    `SELECT so_moi_ca_luot, cha_id FROM scout.o_tim WHERE luot_id = $1 AND tu_khoa = $2 AND do_sau = $3 AND so_moi_ca_luot IS NOT NULL AND quet_luc IS NOT NULL
      ORDER BY quet_luc DESC, id DESC LIMIT $4`, [o.luot_id, o.tu_khoa, o.do_sau, cfgLoiSuat.so_lien_tiep]);
  const cu = rows.slice().reverse();
  if (!dungTheoLoiSuat(cu.map((r) => r.so_moi_ca_luot), cfgLoiSuat, cu.map((r) => r.cha_id))) return 0;
  const { rowCount } = await db.query(
    `UPDATE scout.o_tim SET trang_thai = 'bo_qua_loi_suat' WHERE luot_id = $1 AND tu_khoa = $2 AND do_sau >= $3 AND trang_thai = 'cho'`, [o.luot_id, o.tu_khoa, o.do_sau]);
  return rowCount;
}

// Ô kế tiếp: tầng nông trước; trong tầng, PHÂN KHÚC có ít ô đã quét nhất trước (xoay vòng — lượt scout, T-030; lượt F-001 phan_khuc null nên không đổi);
// rồi ô con của ô cha NHIỀU cơ sở mới nhất (cha chưa đo thì dùng số trong khu); ô gốc theo id.
export async function oKeTiep(db, luotId) {
  const { rows } = await db.query(
    `SELECT o.* FROM scout.o_tim o LEFT JOIN scout.o_tim p ON p.id = o.cha_id
       LEFT JOIN (SELECT phan_khuc, count(*) AS n FROM scout.o_tim WHERE luot_id = $1 AND quet_luc IS NOT NULL AND phan_khuc IS NOT NULL GROUP BY phan_khuc) q ON q.phan_khuc = o.phan_khuc
      WHERE o.luot_id = $1 AND o.trang_thai = 'cho'
      ORDER BY o.do_sau, coalesce(q.n, 0), coalesce(p.so_moi_ca_luot, p.so_trong_khu, 0) DESC, o.id LIMIT 1`, [luotId]);
  return rows[0] ?? null;
}

// Lượt scout hết ô 'cho': CHỈ ghi lý do quét xong + số ô bỏ qua. KHÔNG đặt Hoàn tất — Hoàn tất khi soi cũng đủ (R70, AC-190; `scout chay soi`). Trả { lyDo, soBoQua }.
export async function khepQuetLuotScout(db, luotId) {
  const { rows: [b] } = await db.query(`SELECT count(*)::int AS n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'bo_qua_loi_suat'`, [luotId]);
  const lyDo = b.n > 0 ? 'loi_suat' : 'quet_het';
  await db.query(`UPDATE scout.luot_tim SET ly_do_dung = $2, so_o_bo_qua = $3 WHERE id = $1 AND trang_thai = 'Đang chạy'`, [luotId, lyDo, b.n]);
  return { lyDo, soBoQua: b.n };
}

// Áp luật lợi suất cho lượt ĐÃ quét trước T-010 (ô chưa có so_moi_ca_luot): ƯỚC LƯỢNG lợi suất từng ô = số cơ sở (không bị loại) có co_so_luot.thay_luc
// rơi vào khoảng "sau ô quét trước, tới lúc ô này xong" (mỗi cơ sở gán cho ô đầu tiên có quet_luc >= thay_luc), rồi dừng các nhóm hết lợi suất.
// Không xoá gì; ô bỏ qua đổi được về 'cho' bằng migration lùi. Trả { oUocLuong, nhomDung: [{ tuKhoa, doSau, soBoQua }] }.
export async function apLoiSuatChoLuotCu(db, luotId, cfgLoiSuat, dungTheoLoiSuat) {
  const { rowCount } = await db.query(
    `WITH g AS (
       SELECT (SELECT o.id FROM scout.o_tim o WHERE o.luot_id = $1 AND o.quet_luc IS NOT NULL AND o.quet_luc >= cl.thay_luc ORDER BY o.quet_luc, o.id LIMIT 1) AS o_id
         FROM scout.co_so_luot cl JOIN scout.co_so c ON c.id = cl.co_so_id WHERE cl.luot_id = $1 AND c.trang_thai <> 'Đã loại'),
     d AS (SELECT o_id, count(*)::int AS n FROM g WHERE o_id IS NOT NULL GROUP BY o_id)
     UPDATE scout.o_tim o SET so_moi_ca_luot = coalesce(d.n, 0)
       FROM scout.o_tim x LEFT JOIN d ON d.o_id = x.id
      WHERE o.id = x.id AND o.luot_id = $1 AND o.quet_luc IS NOT NULL AND o.so_moi_ca_luot IS NULL`, [luotId]);
  const { rows: nhom } = await db.query(
    `SELECT DISTINCT ON (tu_khoa, do_sau) * FROM scout.o_tim WHERE luot_id = $1 AND quet_luc IS NOT NULL AND so_moi_ca_luot IS NOT NULL ORDER BY tu_khoa, do_sau, quet_luc DESC, id DESC`, [luotId]);
  const nhomDung = [];
  for (const o of nhom) {
    const soBoQua = await dungNhomNeuHetLoiSuat(db, o, cfgLoiSuat, dungTheoLoiSuat);
    if (soBoQua) nhomDung.push({ tuKhoa: o.tu_khoa, doSau: o.do_sau, soBoQua });
  }
  return { oUocLuong: rowCount, nhomDung };
}

// Mở lại các ô đã bỏ qua vì lợi suất (chủ muốn quét thêm cho chắc): 'bo_qua_loi_suat' -> 'cho' (mọi từ khoá hoặc một từ khoá), lượt Hoàn tất -> Đang chạy.
// Lưu ý: luật lợi suất vẫn áp lên các truy vấn mới; muốn quét hết không dừng, tăng maps.loi_suat.so_lien_tiep hoặc đặt bat=false. Trả số ô được mở lại.
export async function moLaiOBoQua(db, luotId, tuKhoa = null) {
  const { rowCount } = await db.query(
    `UPDATE scout.o_tim SET trang_thai = 'cho' WHERE luot_id = $1 AND trang_thai = 'bo_qua_loi_suat' AND ($2::text IS NULL OR tu_khoa = $2)`, [luotId, tuKhoa]);
  if (rowCount) await db.query(`UPDATE scout.luot_tim SET trang_thai = 'Đang chạy', hoan_tat_luc = NULL, ly_do_dung = NULL, so_o_bo_qua = NULL WHERE id = $1 AND trang_thai = 'Hoàn tất'`, [luotId]);
  return rowCount;
}

// Đưa các ô 'loi' của MỘT lượt về 'cho' + so_lan_loi = 0 (vd ô lỗi oan vì trình duyệt chết). Chỉ đụng ô 'loi' của lượt đó; lượt Hoàn tất -> Đang chạy để chạy tiếp được. Trả số ô.
export async function datLaiOLoi(db, luotId) {
  const { rowCount } = await db.query(`UPDATE scout.o_tim SET trang_thai = 'cho', so_lan_loi = 0 WHERE luot_id = $1 AND trang_thai = 'loi'`, [luotId]);
  if (rowCount) await db.query(`UPDATE scout.luot_tim SET trang_thai = 'Đang chạy', hoan_tat_luc = NULL, ly_do_dung = NULL, so_o_bo_qua = NULL WHERE id = $1 AND trang_thai = 'Hoàn tất'`, [luotId]);
  return rowCount;
}

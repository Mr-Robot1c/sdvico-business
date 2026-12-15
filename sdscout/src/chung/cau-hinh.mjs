// Nạp + kiểm khuôn cấu hình trong config/. Đổi ngành/khu vực/ngưỡng = thêm/sửa file JSON, không sửa src/ (AC-4).
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GOC = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const THU_MUC_CONFIG = process.env.SCOUT_CONFIG_DIR ? resolve(process.env.SCOUT_CONFIG_DIR) : join(GOC, 'config');

const MA_HOP_LE = /^[a-z0-9][a-z0-9-]*$/;

function docJson(duongDan) {
  try {
    return JSON.parse(readFileSync(duongDan, 'utf8'));
  } catch (e) {
    throw new Error(`Không đọc được cấu hình ${duongDan}: ${e.message}`);
  }
}

function can(dieuKien, thongBao) {
  if (!dieuKien) throw new Error(`Cấu hình sai: ${thongBao}`);
}

const laSo = (x) => typeof x === 'number' && Number.isFinite(x);
const laKhoang = (x) => Array.isArray(x) && x.length === 2 && x.every(laSo) && x[0] >= 0 && x[0] <= x[1];

export function kiemNganh(c, ma) {
  can(c.ma === ma, `nganh/${ma}.json: "ma" phải là "${ma}"`);
  can(Array.isArray(c.tu_khoa_maps) && c.tu_khoa_maps.length > 0 && c.tu_khoa_maps.every((s) => typeof s === 'string' && s.trim()), `nganh/${ma}.json: tu_khoa_maps phải là danh sách chữ, không rỗng`);
  can(Array.isArray(c.loai_hinh_chap_nhan) && c.loai_hinh_chap_nhan.length > 0, `nganh/${ma}.json: loai_hinh_chap_nhan không rỗng`);
  can(typeof c.khach_la_ca_nhan === 'boolean', `nganh/${ma}.json: khach_la_ca_nhan phải là true/false`);
  kiemNganhScout(c, ma);
  return c;
}

const dsChu = (x) => Array.isArray(x) && x.length > 0 && x.every((s) => typeof s === 'string' && s.trim());

// Khoá của bộ scout F-002 (ADR 0004 D6). Tất cả TUỲ CHỌN: ngành F-001 (nha-khoa) không có các khoá này và không đổi hành vi.
function kiemNganhScout(c, ma) {
  const o = `nganh/${ma}.json`;
  if (c.loai_hinh_bat_dau_bang !== undefined) can(dsChu(c.loai_hinh_bat_dau_bang), `${o}: loai_hinh_bat_dau_bang phải là danh sách chữ, không rỗng`);
  if (c.phan_khuc !== undefined) {
    can(Array.isArray(c.phan_khuc) && c.phan_khuc.length > 0, `${o}: phan_khuc phải là danh sách không rỗng`);
    const maDaCo = new Set();
    for (const p of c.phan_khuc) {
      can(p && MA_HOP_LE.test(p.ma ?? '') && !maDaCo.has(p.ma), `${o}: phan_khuc cần "ma" hợp lệ, không trùng`);
      maDaCo.add(p.ma);
      can(typeof p.ten === 'string' && p.ten.trim(), `${o}: phan_khuc.${p.ma} thiếu "ten"`);
      can(dsChu(p.tu_khoa_maps), `${o}: phan_khuc.${p.ma}.tu_khoa_maps phải là danh sách chữ, không rỗng`);
      can(p.loai_hinh_bat_dau_bang === undefined || dsChu(p.loai_hinh_bat_dau_bang), `${o}: phan_khuc.${p.ma}.loai_hinh_bat_dau_bang phải là danh sách chữ`);
    }
    const hop = new Set(c.phan_khuc.flatMap((p) => p.tu_khoa_maps));
    can(c.tu_khoa_maps.every((k) => hop.has(k)) && [...hop].every((k) => c.tu_khoa_maps.includes(k)), `${o}: tu_khoa_maps cấp ngành phải đúng bằng hợp từ khoá của các phan_khuc`);
  }
  can(c.nhom_nganh === undefined || c.nhom_nganh === null || ['ngach', 'pho_bien'].includes(c.nhom_nganh), `${o}: nhom_nganh phải là null, "ngach" hoặc "pho_bien"`);
  can(c.mau_nganh === undefined || c.mau_nganh === null || ['co', 'gan'].includes(c.mau_nganh), `${o}: mau_nganh phải là null, "co" hoặc "gan"`);
  for (const k of ['w6_tu_khoa', 'w7_tu_khoa', 'w9_tu_khoa', 'tu_bo_khi_so_ten']) can(c[k] === undefined || dsChu(c[k]), `${o}: ${k} phải là danh sách chữ`);
  if (c.trang_con_theo_muc_dich !== undefined) {
    can(Array.isArray(c.trang_con_theo_muc_dich) && c.trang_con_theo_muc_dich.every((m) => m && typeof m.muc_dich === 'string' && dsChu(m.tu_khoa)), `${o}: trang_con_theo_muc_dich phải là danh sách {muc_dich, tu_khoa[]} (thứ tự = ưu tiên)`);
  }
  for (const d of c.dau_hieu_so_hoa ?? []) {
    can(d.loai === undefined || d.loai === null || ['tong_the', 'roi'].includes(d.loai), `${o}: dau_hieu_so_hoa.${d.phan_mem}.loai phải là null, "tong_the" hoặc "roi"`);
    can(d.hang_lon === undefined || d.hang_lon === null || typeof d.hang_lon === 'boolean', `${o}: dau_hieu_so_hoa.${d.phan_mem}.hang_lon phải là null, true hoặc false`);
  }
}

// H25: điều còn thiếu trước khi mở lượt scout cho một ngành (rỗng = đủ). Ngành chưa khai nhóm → không mở: nếu mở, mọi doanh nghiệp sẽ "Chưa đủ dữ liệu" (AC-191).
export function dieuThieuDeMoLuotScout(cNganh) {
  const thieu = [];
  if (cNganh.nhom_nganh !== 'ngach' && cNganh.nhom_nganh !== 'pho_bien') thieu.push('nhóm ngành (ngách / phổ biến) — chủ chưa khai');
  if (!Array.isArray(cNganh.phan_khuc) || cNganh.phan_khuc.length === 0) thieu.push('phân khúc và từ khoá của từng phân khúc');
  return thieu;
}

export function kiemKhuVuc(c, ma) {
  can(c.ma === ma, `khu-vuc/${ma}.json: "ma" phải là "${ma}"`);
  can(Array.isArray(c.da_giac) && c.da_giac.length >= 3 && c.da_giac.every((p) => Array.isArray(p) && p.length === 2 && p.every(laSo)), `khu-vuc/${ma}.json: da_giac cần >= 3 đỉnh [vĩ độ, kinh độ]`);
  const k = c.khung_bao;
  can(k && ['vi_do_nam', 'vi_do_bac', 'kinh_do_tay', 'kinh_do_dong'].every((t) => laSo(k[t])) && k.vi_do_nam < k.vi_do_bac && k.kinh_do_tay < k.kinh_do_dong, `khu-vuc/${ma}.json: khung_bao sai`);
  can(c.nguon && c.nguon.ten, `khu-vuc/${ma}.json: phải ghi nguon.ten (nguồn dữ liệu đa giác)`);
  return c;
}

// Điểm của mục tiêu kết quả: 0–100, bội của 2,5 (cùng bước với điểm scout, lan_cham.diem_scout) — R114, R116.
export const laDiemMucTieuHopLe = (d) => laSo(d) && d >= 0 && d <= 100 && Math.abs(d / 2.5 - Math.round(d / 2.5)) < 1e-9;

// R114: muc_tieu_ket_qua.so_doanh_nghiep = null (không mục tiêu, chạy tới đầy đủ) hoặc số nguyên >= 1; diem_scout_tu bội của 2,5 trong 0–100. Thiếu cả khối = không mục tiêu.
function kiemMucTieuKetQua(m) {
  if (m === undefined) return;
  can(m && typeof m === 'object', 'scout.json: muc_tieu_ket_qua phải là đối tượng { so_doanh_nghiep, diem_scout_tu }');
  can(m.so_doanh_nghiep === null || (Number.isInteger(m.so_doanh_nghiep) && m.so_doanh_nghiep >= 1), 'scout.json: muc_tieu_ket_qua.so_doanh_nghiep phải là null (không mục tiêu) hoặc số nguyên >= 1');
  can(laDiemMucTieuHopLe(m.diem_scout_tu), `scout.json: muc_tieu_ket_qua.diem_scout_tu phải trong 0–100 và là bội của 2,5 (điểm scout bước 2,5), nhận ${m.diem_scout_tu}`);
}

export function kiemScout(c) {
  can(c.mui_gio === 'Asia/Ho_Chi_Minh', 'scout.json: mui_gio phải là Asia/Ho_Chi_Minh');
  can(/^\d{1,2}:\d{2}$/.test(c.gio_chay?.tu) && /^\d{1,2}:\d{2}$/.test(c.gio_chay?.den), 'scout.json: gio_chay.tu/den dạng HH:MM');
  const m = c.maps;
  can(m, 'scout.json: thiếu "maps"');
  for (const k of ['cuon_buoc_giay', 'nghi_giua_chi_tiet_giay', 'nghi_giua_truy_van_giay']) can(laKhoang(m[k]), `scout.json: maps.${k} phải là [nhỏ, lớn]`);
  if (m.tran_truy_van_moi_ngay !== undefined) can(Number.isInteger(m.tran_truy_van_moi_ngay) && m.tran_truy_van_moi_ngay > 0, 'scout.json: maps.tran_truy_van_moi_ngay (khoá tuỳ chọn, không có = không áp) phải là số nguyên dương'); // P-73
  for (const k of ['luoi_ban_dau', 'zoom_toi_da', 'zoom_nho_nhat', 'bao_hoa_so_ket_qua', 'cuon_toi_da_buoc', 'tran_truy_van_moi_gio', 'tran_chi_tiet_moi_ngay', 'toi_da_phut_moi_lan', 'chi_tiet_cu_hon_ngay']) can(laSo(m[k]) && m[k] > 0, `scout.json: maps.${k} phải là số dương`);
  const ls = m.loi_suat;
  can(ls && typeof ls.bat === 'boolean' && laSo(ls.nguong_moi) && laSo(ls.nguong_chia_o_cha) && Number.isInteger(ls.so_lien_tiep) && ls.so_lien_tiep >= 1, 'scout.json: maps.loi_suat cần { bat, nguong_moi, so_lien_tiep (nguyên >= 1), nguong_chia_o_cha }');
  can(typeof m.nghi_truy_van_gom_chi_tiet === 'boolean', 'scout.json: maps.nghi_truy_van_gom_chi_tiet phải là true/false');
  can(laKhoang(c.web_co_so?.nghi_giua_trang_giay), 'scout.json: web_co_so.nghi_giua_trang_giay phải là [nhỏ, lớn]');
  can(Array.isArray(c.lien_he?.email_mien_phi), 'scout.json: lien_he.email_mien_phi phải là danh sách');
  can(dsChu(c.ten_mien_nen_tang) && c.ten_mien_nen_tang.every((d) => /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(d)), 'scout.json: ten_mien_nen_tang phải là danh sách tên miền chữ thường (mạng xã hội, sàn giao đồ ăn, đặt bàn, gom link, danh bạ; không bao giờ là khoá doanh nghiệp, W1 = thiếu)');
  const dg = c.danh_gia;
  can(dg, 'scout.json: thiếu "danh_gia"');
  for (const k of ['tran_trang_con', 'k2_timeout_giay', 'k2_thu_lai_sau_phut', 'ai_trang_ky_tu', 'ai_timeout_giay', 'ai_goi_toi_da_moi_ngay']) can(laSo(dg[k]) && dg[k] > 0, `scout.json: danh_gia.${k} phải là số dương`);
  can(laKhoang(dg.nghi_giua_trang_giay) && dg.nghi_giua_trang_giay[0] >= 3, 'scout.json: danh_gia.nghi_giua_trang_giay phải là [nhỏ, lớn] với nhỏ >= 3 (R34)');
  can(dg.tran_trang_con <= 4, 'scout.json: danh_gia.tran_trang_con <= 4 (R34: <= 5 trang web gồm trang chủ)');
  can(dg.man_hinh?.may_tinh?.rong && dg.man_hinh?.dien_thoai?.rong, 'scout.json: danh_gia.man_hinh thiếu');
  can(Number.isInteger(c.sao_luu?.so_ban_giu) && c.sao_luu.so_ban_giu >= 1, 'scout.json: sao_luu.so_ban_giu phải là số nguyên >= 1');
  can(['lien_he_ca_nhan_thang', 'anh_ngay', 'nhat_ky_ngay', 'phien_ai_ngay', 'file_xuat_ngay'].every((k) => laSo(c.han_luu?.[k]) && c.han_luu[k] > 0), 'scout.json: han_luu thiếu/sai');
  can(c.han_luu.ho_so_soi_thang === null || (Number.isInteger(c.han_luu.ho_so_soi_thang) && c.han_luu.ho_so_soi_thang >= 6), 'scout.json: han_luu.ho_so_soi_thang phải là null (chưa đặt hạn, R74) hoặc số nguyên tháng >= 6 (sàn của hàm dọn ở DB)');
  can(c.trang_theo_doi && typeof c.trang_theo_doi.bat === 'boolean' && typeof c.trang_theo_doi.day_lien_he === 'boolean', 'scout.json: trang_theo_doi cần { bat, day_lien_he } đều là true/false (F-003; mặc định false)');
  const lh = c.trang_theo_doi.loai_lien_he_day; // QD-047 (khoá tuỳ chọn, không có = ['sdt', 'email']): kho của trang chỉ giữ số điện thoại + email
  can(lh === undefined || (Array.isArray(lh) && lh.length > 0 && new Set(lh).size === lh.length && lh.every((x) => ['sdt', 'email', 'zalo', 'facebook'].includes(x))), 'scout.json: trang_theo_doi.loai_lien_he_day phải là danh sách KHÔNG rỗng, không trùng, chỉ gồm sdt / email / zalo / facebook (mặc định ["sdt","email"])');
  can(c.trang_theo_doi.day_w9 === undefined || typeof c.trang_theo_doi.day_w9 === 'boolean', 'scout.json: trang_theo_doi.day_w9 phải là true/false (mặc định false: không đẩy dòng W9 lên trang)');
  can(laSo(c.trang_theo_doi.logo_tong_mb) && c.trang_theo_doi.logo_tong_mb > 0, 'scout.json: trang_theo_doi.logo_tong_mb phải là số > 0 (trần tổng bản sao logo ở trang, MB)');
  const th = c.thuong_hieu;
  can(th && typeof th.tai_logo === 'boolean' && [th.logo_toi_da_kb, th.logo_canh_toi_da, th.chu_toi_da].every((v) => Number.isInteger(v) && v > 0) && th.logo_toi_da_kb <= 100 && th.logo_canh_toi_da <= 2000 && th.chu_toi_da <= 200, 'scout.json: thuong_hieu cần tai_logo (true/false), logo_toi_da_kb <= 100, logo_canh_toi_da <= 2000, chu_toi_da <= 200 (chỉ được hạ, ADR 0005 D12)');
  can(Number.isInteger(th.han_tai_tong_giay) && th.han_tai_tong_giay >= 1 && th.han_tai_tong_giay <= 120, 'scout.json: thuong_hieu.han_tai_tong_giay phải là số nguyên 1..120 (hạn TỔNG tải logo, F-19)');
  can(Number.isInteger(th.mau_nguong_xam) && th.mau_nguong_xam >= 0 && th.mau_nguong_xam <= 24 && Array.isArray(th.mau_bien_ten) && th.mau_bien_ten.every((t) => /^--[A-Za-z0-9_-]{1,40}$/.test(t)), 'scout.json: thuong_hieu.mau_nguong_xam 0..24 và mau_bien_ten là danh sách tên biến CSS dạng --ten');
  can(Number.isInteger(c.han_luu.ban_chup_trang_thang) && c.han_luu.ban_chup_trang_thang >= 1, 'scout.json: han_luu.ban_chup_trang_thang phải là số nguyên tháng >= 1 (hạn lưu bản chụp ở kho của trang)');
  can(laSo(c.bi_chan?.cho_tiep_toi_thieu_gio), 'scout.json: bi_chan.cho_tiep_toi_thieu_gio phải là số');
  kiemMucTieuKetQua(c.muc_tieu_ket_qua);
  can(c.chay_nen && Number.isInteger(c.chay_nen.lat_loi_lien_tiep_toi_da) && c.chay_nen.lat_loi_lien_tiep_toi_da >= 1 && laSo(c.chay_nen.buoc_cho_toi_da_giay) && c.chay_nen.buoc_cho_toi_da_giay > 0, 'scout.json: chay_nen cần { lat_loi_lien_tiep_toi_da (nguyên >= 1), buoc_cho_toi_da_giay (> 0) } (R117)');
  return c;
}

export function kiemDiemScout(c) {
  const t = c.tieu_chi;
  can(t, 'diem-scout.json: thiếu "tieu_chi"');
  for (let i = 1; i <= 8; i++) {
    const m = t[`T${i}`]?.toi_da;
    can(laSo(m) && m > 0 && m % 5 === 0, `diem-scout.json: tieu_chi.T${i}.toi_da phải là bội dương của 5 (điểm scout bước 2,5)`);
  }
  can(Array.from({ length: 8 }, (_, i) => t[`T${i + 1}`].toi_da).reduce((a, b) => a + b, 0) === 100, 'diem-scout.json: tổng điểm tối đa T1–T8 phải là 100');
  can(laSo(c.hang?.A_tu) && laSo(c.hang?.B_tu) && c.hang.A_tu > c.hang.B_tu && c.hang.B_tu > 0 && c.hang.A_tu <= 100, 'diem-scout.json: hang.A_tu > hang.B_tu > 0');
  can(laSo(c.cho_xem_lai_khi_ti_le_suy_luan_tren) && c.cho_xem_lai_khi_ti_le_suy_luan_tren >= 0 && c.cho_xem_lai_khi_ti_le_suy_luan_tren < 1, 'diem-scout.json: cho_xem_lai_khi_ti_le_suy_luan_tren phải trong [0, 1)');
  for (const k of ['nhan_su_nho_toi_da', 'lon_bi_bo_roi_dau_hieu_toi_thieu', 'cua_so_hoat_dong_thang', 'cua_so_da_chao_thang', 'cua_so_tuyen_dung_thang', 'cua_so_than_phien_thang']) can(laSo(c.cong_loc?.[k]) && c.cong_loc[k] > 0, `diem-scout.json: cong_loc.${k} phải là số dương`);
  can(laSo(c.web?.w4_nguong_giay) && c.web.w4_nguong_giay > 0 && c.web.so_muc_cham === 8, 'diem-scout.json: web.w4_nguong_giay > 0 và web.so_muc_cham = 8 (R45)');
  can(laSo(c.quet_lai_hang_b_sau_ngay) && c.quet_lai_hang_b_sau_ngay > 0, 'diem-scout.json: quet_lai_hang_b_sau_ngay phải là số dương');
  can(Number.isInteger(c.soi?.so_luong_toi_da) && c.soi.so_luong_toi_da >= 1, 'diem-scout.json: soi.so_luong_toi_da phải là số nguyên >= 1');
  can(dsChu(c.soi?.tu_khoa_thu_cong), 'diem-scout.json: soi.tu_khoa_thu_cong phải là danh sách chữ, không rỗng');
  can(['P3', 'P4'].every((k) => dsChu(c.soi?.tu_khoa_phan_he?.[k])), 'diem-scout.json: soi.tu_khoa_phan_he.P3 / P4 phải là danh sách chữ');
  can(['tin_tuyen_dung_web', 'trang_web'].every((k) => laSo(c.soi?.ai_ky_tu_theo_loai?.[k]) && c.soi.ai_ky_tu_theo_loai[k] > 0), 'diem-scout.json: soi.ai_ky_tu_theo_loai thiếu tin_tuyen_dung_web / trang_web (số dương)');
  for (const i of [1, 2, 3, 4, 5, 6, 7, 8]) can(Array.isArray(c.nguon_nuoi_tieu_chi?.[`T${i}`]), `diem-scout.json: nguon_nuoi_tieu_chi.T${i} phải là danh sách`);
  for (const p of ['P3', 'P4', 'P8']) can(Array.isArray(c.nguon_nuoi_phan_he?.[p]), `diem-scout.json: nguon_nuoi_phan_he.${p} phải là danh sách (chỉ soi 3 phân hệ, QD-028)`);
  return c;
}

export function napDiemScout() {
  return kiemDiemScout(docJson(join(THU_MUC_CONFIG, 'diem-scout.json')));
}

export function napScout() {
  return kiemScout(docJson(join(THU_MUC_CONFIG, 'scout.json')));
}

export function napNganh(ma) {
  can(MA_HOP_LE.test(ma ?? ''), `mã ngành không hợp lệ: ${ma}`);
  const f = join(THU_MUC_CONFIG, 'nganh', `${ma}.json`);
  if (!existsSync(f)) throw new Error(`Ngành "${ma}" chưa có trong cấu hình (${f}). Không mở lượt.`);
  return kiemNganh(docJson(f), ma);
}

export function napKhuVuc(ma) {
  can(MA_HOP_LE.test(ma ?? ''), `mã khu vực không hợp lệ: ${ma}`);
  const f = join(THU_MUC_CONFIG, 'khu-vuc', `${ma}.json`);
  if (!existsSync(f)) throw new Error(`Khu vực "${ma}" chưa có trong cấu hình (${f}). Không mở lượt.`);
  return kiemKhuVuc(docJson(f), ma);
}


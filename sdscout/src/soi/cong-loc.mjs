// Cổng lọc + nhóm khách (spec 32 §6.1, NV22, R48–R50). HÀM THUẦN: không mạng, không DB, không AI, không đọc đồng hồ.
// Nhận khi đủ ba điều kiện N1, N3, N4; loại khi có BẰNG CHỨNG DƯƠNG của L1, L3, L4, L5. Thiếu bằng chứng không bao giờ thành Đã loại (R48).
import { laSdtDiDong } from '../chung/chuan-hoa.mjs';
import { trongCuaSoThang, truThang } from './ngay.mjs';

export const MA_DIEU_KIEN = ['N1', 'N3', 'N4'];

// Cờ "chỉ người gọi" ở phía code: cùng mẫu với cột sinh scout.lien_he.chi_nguoi_goi (migration 0006).
export const chiNguoiGoi = (loai, giaTri) => loai === 'sdt' && laSdtDiDong(giaTri);

const bd = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

// Nguồn của một liên hệ có phải "công khai của chính doanh nghiệp" (hồ sơ Maps, trang chủ, trang liên hệ của web hiện có) không — R50, §6.1 N4.
// nguon: [{nguon: 'maps'|'web', url}] (bảng lien_he_nguon). tuKhoaLienHe: web_co_so.tu_khoa_trang_lien_he.
export function nguonLaCongKhai(nguon, webUrl, tuKhoaLienHe = []) {
  let mienWeb = null;
  try { if (webUrl) mienWeb = new URL(webUrl).hostname.replace(/^www\./, ''); } catch { /* web hỏng: chỉ còn Maps */ }
  return nguon.some((n) => {
    if (n.nguon === 'maps') return true;
    if (n.nguon !== 'web' || !mienWeb) return false;
    let u;
    try { u = new URL(n.url); } catch { return false; }
    if (u.hostname.replace(/^www\./, '') !== mienWeb) return false;
    const duong = bd(u.pathname);
    return duong === '/' || duong === '' || tuKhoaLienHe.some((k) => duong.includes(bd(k).replace(/\s+/g, '-')) || duong.includes(bd(k).replace(/\s+/g, '')));
  });
}

// Kênh liên hệ cấp doanh nghiệp, đếm theo LOẠI kênh (N4): 'email' (tên miền riêng) · 'hotline' (cố định, tổng đài, hoặc số di động công khai — chỉ người gọi) ·
// 'trang' (Trang Facebook / Zalo chính thức). Nhiều số điện thoại = một kênh.
// lienHe: [{loai, giaTri, loaiLienHe: 'co_so'|'co_the_ca_nhan', nguonCongKhai}]
export function kenhCapDoanhNghiep(lienHe) {
  const kenh = new Set();
  for (const l of lienHe) {
    if (l.loai === 'email' && l.loaiLienHe === 'co_so') kenh.add('email');
    else if (l.loai === 'sdt' && (l.loaiLienHe === 'co_so' || (laSdtDiDong(l.giaTri) && l.nguonCongKhai))) kenh.add('hotline');
    else if (l.loai === 'facebook' || (l.loai === 'zalo' && l.loaiLienHe === 'co_so')) kenh.add('trang');
  }
  return kenh;
}

// Nhóm khách (N3). Trả { nhom, thieu, khongDat, ghiChu }.
//  Ngách = ngành chủ khai là ngách VÀ web thiếu >= 1 trong 8 mục.
//  Nhỏ = ngành phổ biến, đến 300 nhân sự (không cận dưới); không rõ nhân sự -> Nhỏ kèm ghi chú.
//  Lớn bị bỏ rơi = > 300 nhân sự VÀ phần mềm hãng lớn VÀ >= 2 dấu hiệu H1–H5.
export function xepNhomKhach({ nhomNganh, soNhanSu, soMucThieu, coPhanMemHangLon, dauHieuH = [] }, cfg) {
  const c = cfg.cong_loc;
  const ghiChu = [];
  if (nhomNganh !== 'ngach' && nhomNganh !== 'pho_bien') return { nhom: null, thieu: true, khongDat: false, ghiChu };
  if (soNhanSu == null) ghiChu.push('nhân sự không rõ');
  if (nhomNganh === 'ngach' && soMucThieu != null && soMucThieu >= 1) return { nhom: 'Ngách', thieu: false, khongDat: false, ghiChu };
  if (soNhanSu != null && soNhanSu > c.nhan_su_nho_toi_da) {
    const ok = coPhanMemHangLon === true && new Set(dauHieuH).size >= c.lon_bi_bo_roi_dau_hieu_toi_thieu;
    return ok ? { nhom: 'Lớn bị bỏ rơi', thieu: false, khongDat: false, ghiChu } : { nhom: null, thieu: false, khongDat: true, ghiChu };
  }
  if (nhomNganh === 'pho_bien') return { nhom: 'Nhỏ', thieu: false, khongDat: false, ghiChu };
  // ngách, không quá 300 nhân sự: cần biết web để quyết
  if (soMucThieu == null) return { nhom: null, thieu: true, khongDat: false, ghiChu };
  return { nhom: null, thieu: false, khongDat: true, ghiChu };
}

/**
 * xetCongLoc(dauVao, cfg) → kết quả cổng lọc.
 * dauVao:
 *  ngayXet 'YYYY-MM-DD' (giờ VN) · nhomNganh 'ngach'|'pho_bien'|null · soNhanSu · soMucThieu (số mục W1–W8 "thiếu", null = chưa đo)
 *  coPhanMemHangLon · dauHieuH ['H1',…] · phanMemTongThe (true khi có dấu hiệu phần mềm loại tổng thể) · soThanPhien12t (null = không rõ)
 *  maps: { doc, trangThaiDong: 'vinh_vien'|'tam'|null, link, ngayXem }   — doc=false: chưa đọc được hồ sơ Maps
 *  dauHieuHoatDong: [{ ngay, link, ngayXem, muc: 'thấy trực tiếp'|'suy luận' }]   — dấu hiệu có ngày (W5, tin tuyển, bài đăng…)
 *  dangKy: { tinhTrang: 'hoat_dong'|'giai_the'|'tam_ngung'|null, link, ngayXem }
 *  moiNguonDaTra (mọi nguồn được phép đều tra được) · lienHe (xem kenhCapDoanhNghiep) · webDocXong (đã đọc xong Maps + web)
 *  daChaoLuc 'YYYY-MM-DD'|null · trongSoKhongLienHe · coCoSoKhongLienHe (cờ của BẤT KỲ cơ sở nào — R68)
 */
export function xetCongLoc(dv, cfg) {
  const c = cfg.cong_loc;
  const maps = dv.maps ?? { doc: false };
  const lienHe = dv.lienHe ?? [];
  const kenh = kenhCapDoanhNghiep(lienHe);
  const hoatDong = (dv.dauHieuHoatDong ?? []).filter((d) => trongCuaSoThang(d.ngay, dv.ngayXet, c.cua_so_hoat_dong_thang));

  // N1: (a)/(b) thấy trực tiếp; (c) hồ sơ Maps đang mở không có nhãn đóng cửa = suy luận
  let n1 = null;
  const a = hoatDong.filter((d) => d.muc === 'thấy trực tiếp').sort((x, y) => (y.ngay > x.ngay ? 1 : -1))[0];
  if (a) n1 = { dat: true, muc_chung_cu: 'thấy trực tiếp', link: a.link, ngay_xem: a.ngayXem ?? dv.ngayXet, ngay_dau_hieu: a.ngay };
  else if (dv.dangKy?.tinhTrang === 'hoat_dong') n1 = { dat: true, muc_chung_cu: 'thấy trực tiếp', link: dv.dangKy.link, ngay_xem: dv.dangKy.ngayXem, ngay_dau_hieu: null };
  else if (hoatDong[0]) n1 = { dat: true, muc_chung_cu: 'suy luận', link: hoatDong[0].link, ngay_xem: hoatDong[0].ngayXem ?? dv.ngayXet, ngay_dau_hieu: hoatDong[0].ngay };
  else if (maps.doc && !maps.trangThaiDong) n1 = { dat: true, muc_chung_cu: 'suy luận', link: maps.link, ngay_xem: maps.ngayXem, ngay_dau_hieu: null };

  // Điều kiện loại: bằng chứng DƯƠNG. Thứ tự L4 → L1 → L3 → L5 (L4 trước: không thu/soi thêm gì cho doanh nghiệp đã từ chối, R68).
  const loai = [];
  if (dv.coCoSoKhongLienHe || dv.trongSoKhongLienHe) loai.push({ ma: 'L4', link: null });
  else if (dv.daChaoLuc && dv.daChaoLuc > truThang(dv.ngayXet, c.cua_so_da_chao_thang)) loai.push({ ma: 'L4', link: null });
  const dongVaoMaps = maps.doc && maps.trangThaiDong;
  const daGiaiThe = dv.dangKy?.tinhTrang === 'giai_the' || dv.dangKy?.tinhTrang === 'tam_ngung';
  // L1 (c): mọi nguồn được phép đều tra được, không dấu hiệu nào trong cửa sổ, dấu hiệu mới nhất cũ hơn 12 tháng. Lát 1 hầu như không kích (nhiều nguồn chưa code).
  const cuHon12 = dv.moiNguonDaTra === true && hoatDong.length === 0 && dv.dangKy?.tinhTrang !== 'hoat_dong' && !!dv.dauHieuMoiNhat && dv.dauHieuMoiNhat <= truThang(dv.ngayXet, c.cua_so_hoat_dong_thang);
  if (dongVaoMaps) loai.push({ ma: 'L1', link: maps.link, ngay_xem: maps.ngayXem });
  else if (daGiaiThe) loai.push({ ma: 'L1', link: dv.dangKy.link, ngay_xem: dv.dangKy.ngayXem });
  else if (cuHon12) loai.push({ ma: 'L1', link: dv.linkDauHieuMoiNhat ?? null, ngay_xem: dv.ngayXet });
  if (lienHe.length > 0 && kenh.size === 0 && dv.webDocXong) loai.push({ ma: 'L3', link: null });
  if (dv.phanMemTongThe === true && dv.soThanPhien12t === 0) loai.push({ ma: 'L5', link: null });

  const nhom = xepNhomKhach({ nhomNganh: dv.nhomNganh, soNhanSu: dv.soNhanSu, soMucThieu: dv.soMucThieu, coPhanMemHangLon: dv.coPhanMemHangLon, dauHieuH: dv.dauHieuH }, cfg);
  const thieu = [];
  const khongDat = [];
  if (!n1) thieu.push('N1');
  if (nhom.thieu) thieu.push('N3'); else if (nhom.khongDat) khongDat.push('N3');
  if (kenh.size === 0) {
    if (!dv.webDocXong) thieu.push('N4');             // chưa đọc xong Maps + web: 0 kênh chưa phải 0 thật
    else if (lienHe.length === 0) khongDat.push('N4'); // đọc xong mà không có liên hệ nào
    // còn lại (có liên hệ nhưng không phải kênh cấp doanh nghiệp, đã đọc xong) = L3, đã vào danh sách loại ở trên
  }

  const kq = {
    trang_thai: null, ly_do_loai: null, ly_do_loai_link: null, ly_do_loai_ngay_xem: null, ly_do_loai_tat_ca: loai.map((l) => l.ma),
    dieu_kien_thieu: [], dieu_kien_khong_dat: [], nhom_khach: null, ghi_chu: nhom.ghiChu,
    n1: n1 && { muc_chung_cu: n1.muc_chung_cu, link: n1.link, ngay_xem: n1.ngay_xem, ngay_dau_hieu: n1.ngay_dau_hieu },
    kenh: [...kenh].sort(), so_kenh_cap_doanh_nghiep: kenh.size
  };
  if (loai.length) {
    kq.trang_thai = 'Đã loại';
    kq.ly_do_loai = loai[0].ma;
    kq.ly_do_loai_link = loai[0].link ?? null;
    kq.ly_do_loai_ngay_xem = loai[0].ngay_xem ?? null;
    return kq;
  }
  kq.dieu_kien_khong_dat = khongDat;
  if (khongDat.length) { kq.trang_thai = 'Không nhận'; kq.dieu_kien_thieu = thieu; return kq; }
  if (thieu.length) { kq.trang_thai = 'Chưa đủ dữ liệu'; kq.dieu_kien_thieu = thieu; return kq; }
  kq.trang_thai = 'Đã nhận';
  kq.nhom_khach = nhom.nhom;
  return kq;
}

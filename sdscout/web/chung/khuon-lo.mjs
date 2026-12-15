// Khuôn LÔ đẩy lên trang (ADR 0005 D5, P-38a). Hàm thuần: Mac mini kiểm trước khi ghi, ràng buộc CHECK ở kho là lớp thứ hai CÙNG NGHĨA.
// Sai MỘT chỗ → từ chối cả lô. Thông báo lỗi chỉ nêu ĐƯỜNG DẪN trường (vd `dong[3].ten`), KHÔNG BAO GIỜ nêu giá trị (tên, SĐT, URL) — P-38c.
import { hrefAnToan } from '../public/js/chung/href.mjs';
import { nhanDangAnh, LOAI_LOGO, TRAN_LOGO_BYTE, TRAN_LOGO_CANH } from './anh.mjs';

// Một hằng khuôn dùng chung cho kho, khuôn lô và route (35 §3.3 X-5). CHECK trong web/kho/0001_khoi_tao.up.sql phải khớp — có test đối chiếu.
export const KHUON_DINH_DANH = /^(mau-)?[0-9a-f]{32}$/;
export const KHUON_DAU_VAN = /^[0-9a-f]{32}$/;
// Tách miền cho hai phép băm dùng chung một khoá (35 X-1a): chuỗi đưa vào HMAC có tiền tố khác nhau.
export const TIEN_TO_BAM = Object.freeze({ dinh_danh: 'dn|', dau_van: 'lh|' });
// X-6: 200 ký tự cho tên, cùng con số ở CHECK của kho. `dungLo` (T-070) cắt chữ từ Maps/web về trần TRƯỚC khi gọi kiemLo.
export const TRAN = Object.freeze({ ten: 200, ly_do: 500, nhan_w9: 200, link_w9: 500, link_ngoai: 500, gia_tri_lien_he: 300, dong: 20000, mang_phu: 100000, phan_phu_byte: 200000 });

const TRANG_THAI_LUOT = ['Đang chạy', 'Bị chặn', 'Vượt trần', 'Hoàn tất'];
const LOAI_DONG = ['da_cham', 'chua_du_du_lieu', 'khong_nhan', 'da_loai'];
const LY_DO_LOAI = ['L1', 'L3', 'L5']; // L4 (cờ không liên hệ) không bao giờ có dòng (P-39)
const NHOM_KHACH = ['Ngách', 'Nhỏ', 'Lớn bị bỏ rơi'];
const HANG = ['A', 'B', 'C'];
const LOAI_LIEN_HE = ['sdt', 'email', 'zalo', 'facebook'];
const TIEU_CHI = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
const KHOA_LUOT = ['ma_luot', 'mo_luc', 'nganh', 'khu_vuc', 'trang_thai_luot', 'ly_do_dung', 'day_du', 'la_mau', 'phan_phu'];
const KHOA_PHAN_PHU = ['tienDo', 'thoiGian', 'nhanhDungLoiSuat', 'tinhTrangQuet']; // tinhTrangQuet (spec 32 R119): khối số đếm tình trạng quét
const KHOA_DONG = ['dinh_danh', 'nganh_hien_thi', 'link_maps', 'web_url', 'ma_may', 'loai_dong', 'ten', 'nhom_khach', 'phan_khuc', 'diem', 'hang_may', 'hang', 'cho_xem_lai', 'xac_nhan_ket_qua', 'ghi_chu_xac_nhan', 'ly_do_hang', 'tieu_chi', 'so_truc_tiep', 'so_suy_luan', 'so_khong_ro', 'nguon_thieu', 'dieu_kien', 'ly_do_loai'];
const KHOA_LIEN_HE = ['dinh_danh', 'dau_van', 'loai', 'gia_tri', 'chi_nguoi_goi', 'co_the_ca_nhan', 'thu_tu'];
// D12: tập khoá thêm cho thương hiệu; KHÔNG có khoá địa chỉ nào (P-59) — `kiemLo` từ chối mọi khoá ngoài các danh sách này.
const KHOA_THUONG_HIEU = ['dinh_danh', 'thu', 'gia_tri', 'ca_vang', 'muc_chung_cu', 'nguon_so', 'link', 'ngay_xem'];
const KHOA_LOGO = ['dinh_danh', 'loai', 'rong', 'cao', 'du_lieu'];
const THU_THUONG_HIEU = ['ten_hien_thi', 'logo', 'mau_chu_dao', 'mau_phu', 'mo_ta_ngan', 'dia_chi_web'];
const CA_VANG = ['không có web', 'không rõ', 'chưa thu'];
const MUC_CHUNG_CU = ['thấy trực tiếp', 'suy luận'];
// Ký tự điều khiển và ký tự đảo chiều chữ viết bằng dạng thoát (35 §3.5): không ký tự ẩn nào trong file này.
const KY_TU_CAM = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;
const KHOA_W9 = ['dinh_danh', 'dau_van', 'nhan', 'link'];
const KHOA_THU_HOI = ['co', 'hien_trang', 'dau_van_con', 'logo_con'];
const KHOA_HIEN_TRANG = ['dinh_danh', 'loai_ly_do', 'co_so_goi_duoc'];
const KHOA_LO = ['luot', 'dong', 'lien_he', 'w9', 'thu_hoi', 'thuong_hieu', 'logo'];

// Hai liên kết công khai của doanh nghiệp (34 R123; 35 P-46, P-52, P-66b). Hàm thuần dùng ở HAI nơi: `dungLo` (chuẩn hoá, sai khuôn → null, lô vẫn đi) và `kiemLo` (lớp hai: lô còn sai khuôn → từ chối).
// Kết quả là chuỗi `https://…` (riêng `web_url` nhận cả `http://`, QD-047 / kho 0005; KHÔNG tự nâng lên https) đã bỏ tham số (`?…`) và phần sau `#`, không tên đăng nhập, không cổng lạ, dài ≤ TRAN.link_ngoai; không đạt → null. CHECK của kho (0004 cho Maps, 0005 cho web) phải cùng nghĩa.
const MAY_CHU_MAPS = ['www.google.com', 'google.com', 'maps.google.com']; // máy chủ thật của link Maps trong DB scout: www.google.com (206/206), đường dẫn /maps/place/…
const TEN_MIEN_NOI_BO = /(^|\.)(local|localdomain|internal|intranet|lan|home|corp|invalid)$/;
function urlHttpsSach(raw, choHttp = false) {
  if (typeof raw !== 'string' || raw.length > 2000 || /[\s\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u.test(raw.trim())) return null;
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (!(u.protocol === 'https:' || (choHttp && u.protocol === 'http:')) || u.username || u.password || u.port || !u.hostname) return null;
  u.search = ''; u.hash = '';
  return u;
}
/** Link Google Maps của cơ sở → chuỗi đã chuẩn hoá hoặc null. Chỉ máy chủ Maps của Google, đường dẫn bắt đầu `/maps`. */
export function chuanLinkMaps(raw) {
  const u = urlHttpsSach(raw);
  if (!u || !MAY_CHU_MAPS.includes(u.hostname) || !/^\/maps(\/|$)/.test(u.pathname)) return null;
  return u.href.length <= TRAN.link_ngoai ? u.href : null;
}
/** Web công khai → chuỗi đã chuẩn hoá hoặc null. Không IP (v4, v6, dạng số), không tên một nhãn, không tên miền nội bộ. `nenTang`: danh sách tên miền mạng xã hội / nền tảng (config `ten_mien_nen_tang`) — khớp hoặc tên miền con thì null (là liên hệ, không phải web công khai). */
export function chuanWebCongKhai(raw, nenTang = []) {
  const u = urlHttpsSach(raw, true); // chỉ web_url nhận http (link Maps vẫn chỉ https + máy chủ Google)
  if (!u) return null;
  const h = u.hostname.toLowerCase();
  const nhan = h.split('.');
  if (h.startsWith('[') || nhan.length < 2 || !/[a-z]/.test(nhan[nhan.length - 1]) || TEN_MIEN_NOI_BO.test(h) || !nhan.every((x) => /^[a-z0-9-]{1,63}$/.test(x))) return null;
  if (nenTang.some((d) => h === d || h.endsWith(`.${d}`))) return null;
  return u.href.length <= TRAN.link_ngoai ? u.href : null;
}

const laDt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const laSoNguyen = (x, min = 0) => Number.isSafeInteger(x) && x >= min;
const laChu = (x, max, min = 0) => typeof x === 'string' && x.length >= min && [...x].length <= max;
const trongHoacChu = (x, max) => x === null || x === undefined || laChu(x, max);
const trongHoacBool = (x) => x === null || x === undefined || typeof x === 'boolean';
const khongThua = (o, cho) => Object.keys(o).filter((k) => !cho.includes(k));
const kichThuocJson = (x) => { try { return Buffer.byteLength(JSON.stringify(x)); } catch { return Infinity; } };
export const laSdtDaChuanHoa = (s) => typeof s === 'string' && /^\+84[0-9]{9,10}$/.test(s);
const laEmail = (s) => typeof s === 'string' && s.length <= TRAN.gia_tri_lien_he && /^[^\s@]+@[^\s@]+$/.test(s);
// Chuỗi link W9 khớp CHECK của kho: http(s), không tham số, không phần sau dấu thăng, không khoảng trắng, ≤ 500 (P-53).
export const laLinkW9 = (s) => typeof s === 'string' && s.length <= TRAN.link_w9 && /^https?:\/\/[^?#\s]+$/.test(s) && hrefAnToan(s) !== null;

/**
 * @param {object} lo
 * @param {{ diemScout: { tieu_chi: Record<string,{toi_da:number}> } }} ctx  nội dung config/diem-scout.json
 * @returns {string[]} danh sách lỗi (rỗng = hợp lệ); mỗi lỗi chỉ nêu đường dẫn, không nêu giá trị
 */
export function kiemLo(lo, { diemScout } = {}) {
  const loi = [];
  const sai = (d) => { if (loi.length < 50) loi.push(d); };
  if (!laDt(lo)) return ['lo: không phải đối tượng'];
  for (const k of khongThua(lo, KHOA_LO)) sai(`lo: khoá lạ ${k.length <= 30 ? k : '…'}`);
  const toiDa = diemScout?.tieu_chi;
  if (!laDt(toiDa) || !TIEU_CHI.every((m) => Number.isFinite(toiDa[m]?.toi_da))) sai('cấu hình: thiếu tieu_chi.T1…T8.toi_da của diem-scout');

  // --- luot ---
  const luot = lo.luot;
  if (!laDt(luot)) sai('luot: thiếu'); else {
    for (const k of khongThua(luot, KHOA_LUOT)) sai(`luot: khoá lạ ${k.length <= 30 ? k : '…'}`);
    if (!laSoNguyen(luot.ma_luot, 1)) sai('luot.ma_luot');
    if (typeof luot.mo_luc !== 'string' || Number.isNaN(Date.parse(luot.mo_luc))) sai('luot.mo_luc');
    if (!laChu(luot.nganh, 60, 1)) sai('luot.nganh');
    if (!laChu(luot.khu_vuc, 60, 1)) sai('luot.khu_vuc');
    if (!TRANG_THAI_LUOT.includes(luot.trang_thai_luot)) sai('luot.trang_thai_luot');
    if (!trongHoacChu(luot.ly_do_dung, TRAN.ly_do)) sai('luot.ly_do_dung');
    if (typeof luot.day_du !== 'boolean') sai('luot.day_du');
    if (typeof luot.la_mau !== 'boolean') sai('luot.la_mau');
    const pp = luot.phan_phu;
    if (!laDt(pp)) sai('luot.phan_phu'); else {
      for (const k of khongThua(pp, KHOA_PHAN_PHU)) sai(`luot.phan_phu: khoá lạ ${k.length <= 30 ? k : '…'}`);
      if (kichThuocJson(pp) > TRAN.phan_phu_byte) sai('luot.phan_phu: quá lớn');
    }
  }
  const laMau = luot?.la_mau === true;
  const khongLieuHe = luot?.day_du !== true;

  // --- dong ---
  const ids = new Set();
  const idDaCham = new Set();
  if (!Array.isArray(lo.dong)) sai('dong: phải là mảng'); else {
    if (lo.dong.length > TRAN.dong) sai('dong: vượt trần số dòng của một lô');
    lo.dong.slice(0, TRAN.dong).forEach((d, i) => {
      const p = `dong[${i}]`;
      if (!laDt(d)) return sai(`${p}: không phải đối tượng`);
      for (const k of khongThua(d, KHOA_DONG)) sai(`${p}: khoá lạ ${k.length <= 30 ? k : '…'}`);
      if (typeof d.dinh_danh !== 'string' || !KHUON_DINH_DANH.test(d.dinh_danh)) sai(`${p}.dinh_danh`);
      else {
        if (d.dinh_danh.startsWith('mau-') !== laMau) sai(`${p}.dinh_danh: tiền tố mau- không khớp luot.la_mau`);
        if (ids.has(d.dinh_danh)) sai(`${p}.dinh_danh: trùng`);
        ids.add(d.dinh_danh);
      }
      if (!laSoNguyen(d.ma_may, 1)) sai(`${p}.ma_may`);
      if (!LOAI_DONG.includes(d.loai_dong)) sai(`${p}.loai_dong`);
      if (!laChu(d.ten, TRAN.ten, 1)) sai(`${p}.ten`);
      if (d.nhom_khach != null && !NHOM_KHACH.includes(d.nhom_khach)) sai(`${p}.nhom_khach`);
      if (!trongHoacChu(d.phan_khuc, 60)) sai(`${p}.phan_khuc`);
      if (d.nganh_hien_thi != null && !(laChu(d.nganh_hien_thi, 100, 1) && !KY_TU_CAM.test(d.nganh_hien_thi))) sai(`${p}.nganh_hien_thi`);
      if (d.link_maps != null && !(laChu(d.link_maps, TRAN.link_ngoai, 1) && chuanLinkMaps(d.link_maps) === d.link_maps)) sai(`${p}.link_maps`);
      if (d.web_url != null && !(laChu(d.web_url, TRAN.link_ngoai, 1) && chuanWebCongKhai(d.web_url) === d.web_url)) sai(`${p}.web_url`);
      if (d.ly_do_loai != null && !LY_DO_LOAI.includes(d.ly_do_loai)) sai(`${p}.ly_do_loai`);
      if ((d.loai_dong === 'da_loai') !== (d.ly_do_loai != null)) sai(`${p}.ly_do_loai: chỉ dòng da_loai mới có, và phải có`);
      if (d.hang_may != null && !HANG.includes(d.hang_may)) sai(`${p}.hang_may`);
      if (d.hang != null && !HANG.includes(d.hang)) sai(`${p}.hang`);
      if (d.xac_nhan_ket_qua != null && !['xac_nhan', 'bac'].includes(d.xac_nhan_ket_qua)) sai(`${p}.xac_nhan_ket_qua`);
      if (!trongHoacChu(d.ghi_chu_xac_nhan, TRAN.ly_do)) sai(`${p}.ghi_chu_xac_nhan`);
      if (!trongHoacChu(d.ly_do_hang, 60)) sai(`${p}.ly_do_hang`);
      if (!trongHoacBool(d.cho_xem_lai)) sai(`${p}.cho_xem_lai`);
      for (const c of ['so_truc_tiep', 'so_suy_luan', 'so_khong_ro']) if (d[c] != null && !laSoNguyen(d[c])) sai(`${p}.${c}`);
      if (d.nguon_thieu != null && !(Array.isArray(d.nguon_thieu) && d.nguon_thieu.length <= 50 && d.nguon_thieu.every((x) => laChu(x, 60, 1)))) sai(`${p}.nguon_thieu`);
      if (d.dieu_kien != null && (typeof d.dieu_kien !== 'object' || kichThuocJson(d.dieu_kien) > 5000)) sai(`${p}.dieu_kien`);
      const daCham = d.loai_dong === 'da_cham';
      if (daCham) {
        if (typeof d.dinh_danh === 'string') idDaCham.add(d.dinh_danh);
        for (const c of ['diem', 'hang_may', 'hang', 'cho_xem_lai', 'tieu_chi', 'so_truc_tiep', 'so_suy_luan']) if (d[c] == null) sai(`${p}.${c}: dòng da_cham phải có`);
        if (d.diem != null && !(typeof d.diem === 'number' && d.diem >= 0 && d.diem <= 100 && Number.isInteger(d.diem * 2 / 5))) sai(`${p}.diem: ngoài 0…100 hoặc không phải bước 2,5`);
        const tc = d.tieu_chi;
        if (tc != null) {
          if (!laDt(tc) || khongThua(tc, TIEU_CHI).length || !TIEU_CHI.every((m) => laDt(tc[m]))) sai(`${p}.tieu_chi: phải đủ đúng T1…T8`);
          else {
            let tong = 0;
            for (const m of TIEU_CHI) {
              const t = tc[m];
              if (khongThua(t, ['diem', 'ly_do']).length) sai(`${p}.tieu_chi.${m}: khoá lạ`);
              if (typeof t.diem !== 'number' || t.diem < 0 || t.diem > (toiDa?.[m]?.toi_da ?? -1)) sai(`${p}.tieu_chi.${m}.diem: ngoài 0…tối đa`);
              else tong += t.diem;
              if (!trongHoacChu(t.ly_do, TRAN.ly_do)) sai(`${p}.tieu_chi.${m}.ly_do`);
            }
            if (typeof d.diem === 'number' && Math.abs(tong - d.diem) > 1e-9) sai(`${p}.diem: không bằng tổng T1…T8`);
          }
        }
      } else {
        for (const c of ['diem', 'hang_may', 'hang', 'cho_xem_lai', 'tieu_chi', 'xac_nhan_ket_qua', 'so_truc_tiep', 'so_suy_luan']) if (d[c] != null) sai(`${p}.${c}: chỉ dòng da_cham mới có`);
        if ((d.loai_dong === 'chua_du_du_lieu' || d.loai_dong === 'khong_nhan') && d.dieu_kien == null) sai(`${p}.dieu_kien: phải có`);
      }
    });
  }

  // --- lien_he, w9: chỉ bản đầy đủ, chỉ doanh nghiệp Đã chấm ---
  const mangPhu = (ten, khoa, kiem) => {
    const m = lo[ten];
    if (m === undefined) return;
    if (khongLieuHe) return sai(`${ten}: chỉ bản đầy đủ (luot.day_du) mới có`);
    if (!Array.isArray(m)) return sai(`${ten}: phải là mảng`);
    if (m.length > TRAN.mang_phu) return sai(`${ten}: vượt trần`);
    const thay = new Set();
    m.forEach((x, i) => {
      const p = `${ten}[${i}]`;
      if (!laDt(x)) return sai(`${p}: không phải đối tượng`);
      for (const k of khongThua(x, khoa)) sai(`${p}: khoá lạ ${k.length <= 30 ? k : '…'}`);
      if (!idDaCham.has(x.dinh_danh)) sai(`${p}.dinh_danh: không phải doanh nghiệp Đã chấm trong lô`);
      if (typeof x.dau_van !== 'string' || !KHUON_DAU_VAN.test(x.dau_van)) sai(`${p}.dau_van`);
      const kk = `${x.dinh_danh}/${x.dau_van}`;
      if (thay.has(kk)) sai(`${p}: trùng (dinh_danh, dau_van)`);
      thay.add(kk);
      kiem(x, p);
    });
  };
  mangPhu('lien_he', KHOA_LIEN_HE, (x, p) => {
    if (!LOAI_LIEN_HE.includes(x.loai)) sai(`${p}.loai`);
    else if (x.loai === 'sdt' && !laSdtDaChuanHoa(x.gia_tri)) sai(`${p}.gia_tri: SĐT không đúng khuôn +84…`);
    else if (x.loai === 'email' && !laEmail(x.gia_tri)) sai(`${p}.gia_tri: email không đúng khuôn`);
    else if (!laChu(x.gia_tri, TRAN.gia_tri_lien_he, 1)) sai(`${p}.gia_tri`);
    if (typeof x.chi_nguoi_goi !== 'boolean') sai(`${p}.chi_nguoi_goi`);
    if (x.co_the_ca_nhan != null && typeof x.co_the_ca_nhan !== 'boolean') sai(`${p}.co_the_ca_nhan`);
    if (x.thu_tu != null && !(Number.isInteger(x.thu_tu) && x.thu_tu >= 0 && x.thu_tu <= 32767)) sai(`${p}.thu_tu`);
  });
  mangPhu('w9', KHOA_W9, (x, p) => {
    if (!trongHoacChu(x.nhan, TRAN.nhan_w9)) sai(`${p}.nhan`);
    if (!laLinkW9(x.link)) sai(`${p}.link: không phải http/https sạch (không tham số, không #)`);
  });

  // --- thuong_hieu, logo (D12): đi cùng cả bản RÚT GỌN (P-66); chỉ của doanh nghiệp Đã chấm trong lô ---
  const mangThuongHieu = (ten, khoa, kiem) => {
    const m = lo[ten];
    if (m === undefined) return;
    if (!Array.isArray(m)) return sai(`${ten}: phải là mảng`);
    if (m.length > TRAN.mang_phu) return sai(`${ten}: vượt trần`);
    m.forEach((x, i) => {
      const p = `${ten}[${i}]`;
      if (!laDt(x)) return sai(`${p}: không phải đối tượng`);
      for (const k of khongThua(x, khoa)) sai(`${p}: khoá lạ ${k.length <= 30 ? k : '…'}`);
      if (!idDaCham.has(x.dinh_danh)) sai(`${p}.dinh_danh: không phải doanh nghiệp Đã chấm trong lô`);
      kiem(x, p);
    });
  };
  const thuDaThay = new Set();
  mangThuongHieu('thuong_hieu', KHOA_THUONG_HIEU, (x, p) => {
    if (!THU_THUONG_HIEU.includes(x.thu)) return sai(`${p}.thu`);
    const kk = `${x.dinh_danh}/${x.thu}`;
    if (thuDaThay.has(kk)) sai(`${p}: trùng (dinh_danh, thu)`);
    thuDaThay.add(kk);
    const coGiaTri = x.gia_tri != null; const coCaVang = x.ca_vang != null;
    if (coGiaTri === coCaVang) return sai(`${p}: phải có đúng một trong gia_tri hoặc ca_vang`);
    if (coCaVang) {
      if (!CA_VANG.includes(x.ca_vang)) sai(`${p}.ca_vang`);
      for (const c of ['muc_chung_cu', 'nguon_so', 'link', 'ngay_xem']) if (x[c] != null) sai(`${p}.${c}: ô vắng thì không có nguồn`);
      return;
    }
    if (typeof x.gia_tri !== 'string' || KY_TU_CAM.test(x.gia_tri)) return sai(`${p}.gia_tri`);
    if (x.thu === 'mau_chu_dao' || x.thu === 'mau_phu') { if (!/^#[0-9A-Fa-f]{6}$/.test(x.gia_tri)) sai(`${p}.gia_tri: màu phải dạng #RRGGBB`); } // P-65
    else if (x.thu === 'logo' || x.thu === 'dia_chi_web') { if (!(x.gia_tri.length <= 500 && /^https?:\/\/[^\s]+$/.test(x.gia_tri) && hrefAnToan(x.gia_tri) !== null)) sai(`${p}.gia_tri: không phải http/https`); }
    else if (!laChu(x.gia_tri, 200, 1)) sai(`${p}.gia_tri`);
    // R108: giá trị nào cũng có nguồn
    if (!MUC_CHUNG_CU.includes(x.muc_chung_cu)) sai(`${p}.muc_chung_cu`);
    if (x.nguon_so != null && !(Number.isInteger(x.nguon_so) && x.nguon_so >= 1 && x.nguon_so <= 3)) sai(`${p}.nguon_so`);
    if (!laLinkW9(x.link)) sai(`${p}.link: không phải http/https sạch`);
    if (!(typeof x.ngay_xem === 'string' && /^\d{4}-\d\d-\d\d$/.test(x.ngay_xem) && !Number.isNaN(Date.parse(`${x.ngay_xem}T00:00:00Z`)))) sai(`${p}.ngay_xem`);
  });
  const logoDaThay = new Set();
  mangThuongHieu('logo', KHOA_LOGO, (x, p) => {
    if (logoDaThay.has(x.dinh_danh)) sai(`${p}: trùng dinh_danh`);
    logoDaThay.add(x.dinh_danh);
    if (!LOAI_LOGO.includes(x.loai)) sai(`${p}.loai`);
    if (!(x.du_lieu instanceof Uint8Array)) return sai(`${p}.du_lieu: phải là bytes`);
    const a = nhanDangAnh(x.du_lieu, { toiDaByte: TRAN_LOGO_BYTE, canhToiDa: TRAN_LOGO_CANH }); // chạy LẠI phép kiểm của Mac mini (P-62): chữ ký, cỡ, kích thước điểm ảnh
    if (a.ok === false) return sai(`${p}.du_lieu: ${a.ma_loi}`);
    if (a.loai !== x.loai) sai(`${p}.loai: không khớp chữ ký file`);
    if (a.rong !== x.rong) sai(`${p}.rong`);
    if (a.cao !== x.cao) sai(`${p}.cao`);
    if (a.du_lieu.length !== x.du_lieu.length) sai(`${p}.du_lieu: còn siêu dữ liệu (chưa làm sạch)`); // JPEG phải được bỏ siêu dữ liệu TRƯỚC khi vào lô
  });

  // --- thu_hoi ---
  const th = lo.thu_hoi;
  if (!laDt(th)) sai('thu_hoi: thiếu'); else {
    for (const k of khongThua(th, KHOA_THU_HOI)) sai(`thu_hoi: khoá lạ ${k.length <= 30 ? k : '…'}`);
    const mang = (ten, tran) => { if (!Array.isArray(th[ten])) { sai(`thu_hoi.${ten}: phải là mảng`); return []; } if (th[ten].length > tran) { sai(`thu_hoi.${ten}: vượt trần`); return []; } return th[ten]; };
    mang('co', TRAN.mang_phu).forEach((id, i) => {
      if (typeof id !== 'string' || !KHUON_DINH_DANH.test(id)) sai(`thu_hoi.co[${i}]`);
      else if (ids.has(id)) sai(`thu_hoi.co[${i}]: doanh nghiệp bị thu hồi (L4) lại có dòng trong lô`);
    });
    mang('hien_trang', TRAN.mang_phu).forEach((h, i) => {
      const p = `thu_hoi.hien_trang[${i}]`;
      if (!laDt(h)) return sai(`${p}: không phải đối tượng`);
      for (const k of khongThua(h, KHOA_HIEN_TRANG)) sai(`${p}: khoá lạ ${k.length <= 30 ? k : '…'}`);
      if (typeof h.dinh_danh !== 'string' || !KHUON_DINH_DANH.test(h.dinh_danh)) sai(`${p}.dinh_danh`);
      if (h.loai_ly_do != null && !LY_DO_LOAI.includes(h.loai_ly_do)) sai(`${p}.loai_ly_do`);
      if (!trongHoacBool(h.co_so_goi_duoc)) sai(`${p}.co_so_goi_duoc`);
    });
    mang('dau_van_con', TRAN.mang_phu).forEach((v, i) => { if (typeof v !== 'string' || !KHUON_DAU_VAN.test(v)) sai(`thu_hoi.dau_van_con[${i}]`); });
    if (th.logo_con !== undefined) mang('logo_con', TRAN.mang_phu).forEach((v, i) => { if (typeof v !== 'string' || !KHUON_DINH_DANH.test(v)) sai(`thu_hoi.logo_con[${i}]`); });
  }
  return loi;
}

// T-093 — HÀM THUẦN: dữ liệu THÔ của trang chủ (do thu-thuong-hieu.mjs đọc một lần) → sáu dòng thông tin thương hiệu (37 §6.1, R106…R111; ADR 0005 D12).
// Không IO, không đồng hồ, không AI: cùng đầu vào → cùng đầu ra (R108, AC-260). Chữ và địa chỉ từ web là DỮ LIỆU không tin cậy: sai khuôn thì BỎ và đi nguồn sau.
import { cheLienHe } from './che-lien-he.mjs';

export const CAC_THU = Object.freeze(['ten_hien_thi', 'logo', 'mau_chu_dao', 'mau_phu', 'mo_ta_ngan', 'dia_chi_web']);
export const CA_VANG = Object.freeze({ khongCoWeb: 'không có web', khongRo: 'không rõ', chuaThu: 'chưa thu' });
const TT = 'thấy trực tiếp';
const SL = 'suy luận';
const TRAN_URL = 500;

// Ký tự điều khiển (kể cả xuống dòng, tab) + ký tự đảo chiều chữ / ký tự vô hình (P-66, P-69). Viết bằng \u để file không chứa ký tự ẩn.
// eslint-disable-next-line no-control-regex
const KY_TU_LA = /[\u0000-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/** Chữ thuần cho tên hiển thị / mô tả ngắn (R111): bỏ ký tự điều khiển + đảo chiều, gộp khoảng trắng, che SĐT / email, rồi mới cắt ở `toiDa` ký tự (che TRƯỚC khi cắt để không để lọt nửa số). */
export function chuThuongHieu(s, toiDa = 200) {
  if (typeof s !== 'string') return '';
  const sach = cheLienHe(s.replace(KY_TU_LA, ' ').replace(/\s+/g, ' ').trim()).trim();
  const kyTu = [...sach];
  return kyTu.length > toiDa ? kyTu.slice(0, toiDa).join('').trim() : sach;
}

const hex2 = (n) => n.toString(16).padStart(2, '0').toUpperCase();

/** Chuẩn hoá một giá trị màu của web về #RRGGBB (chữ hoa), hoặc null: #abc, #aabbcc, rgb()/rgba() (dấu phẩy hoặc khoảng trắng). Màu có độ trong suốt (alpha < 1, #rgba, #rrggbbaa) bị bỏ. */
export function chuanMau(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(t);
  if (m) return `#${[...m[1]].map((c) => (c + c).toUpperCase()).join('')}`;
  m = /^#([0-9a-f]{6})$/i.exec(t);
  if (m) return `#${m[1].toUpperCase()}`;
  m = /^rgba?\(\s*(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})\s*(?:(?:,|\/)\s*(\d*\.?\d+%?)\s*)?\)$/i.exec(t);
  if (!m) return null;
  const k = [m[1], m[2], m[3]].map(Number);
  if (k.some((x) => x > 255)) return null;
  if (m[4] !== undefined) { const a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]); if (!(a >= 1)) return null; }
  return `#${k.map(hex2).join('')}`;
}

/** Trắng, đen và xám: chênh lớn nhất giữa ba kênh không quá `nguong` trên 255 (đề xuất của 0005 D12, xem lại sau lượt thật đầu). */
export function laMauXam(hex, nguong = 24) {
  const k = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...k) - Math.min(...k) <= nguong;
}

/** Địa chỉ http / https đã bỏ tham số + phần sau dấu thăng (như link W9, 35 P-66b), tuyệt đối theo `goc`; không hợp khuôn → null. */
export function urlSach(raw, goc) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 2000) return null;
  try {
    const u = new URL(raw.trim(), goc);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    u.search = ''; u.hash = '';
    const s = u.toString();
    return s.length <= TRAN_URL && /^https?:\/\/[^?#\s]+$/.test(s) ? s : null;
  } catch { return null; }
}

const dong = (thu, gv) => ({ thu, gia_tri: gv.gia_tri, ca_vang: null, muc_chung_cu: gv.muc, nguon_so: gv.nguon, link: gv.link, ngay_xem: gv.ngayXem });
const vang = (thu, caVang) => ({ thu, gia_tri: null, ca_vang: caVang, muc_chung_cu: null, nguon_so: null, link: null, ngay_xem: null });

/** Sáu dòng cùng một ca vắng. `dia_chi_web` luôn có giá trị khi có `web` đọc được (chỉ ca "không có web" thì cả sáu là ca vắng). */
export function dongCaVang(caVang, { web = null, ngayXem = null } = {}) {
  return CAC_THU.map((thu) => {
    if (thu === 'dia_chi_web' && web && caVang !== CA_VANG.khongCoWeb) {
      const w = urlSach(web);
      return w && ngayXem ? dong(thu, { gia_tri: w, muc: TT, nguon: 1, link: w, ngayXem }) : vang(thu, caVang);
    }
    return vang(thu, caVang);
  });
}

function tenTuTieuDe(tieuDe) {
  const phan = String(tieuDe ?? '').split(/\s[|–—-]\s|[|–—]/)[0];
  return phan;
}

// Danh sách ứng viên màu theo thứ tự nguồn; mỗi ứng viên { mau, nguon, muc }.
function uuTienMau(tho, cfg) {
  const ds = [];
  const them = (raw, nguon, muc) => { const m = chuanMau(raw); if (m && !laMauXam(m, cfg.mau_nguong_xam)) ds.push({ mau: m, nguon, muc }); };
  them(tho.themeColor, 1, TT);
  const bien = tho.bienMau ?? {};
  for (const ten of cfg.mau_bien_ten) them(bien[ten], 2, TT);
  them(tho.nenDau, 3, SL);
  them(tho.nenNut, 3, SL);
  return ds;
}

/**
 * Sáu dòng thương hiệu của một doanh nghiệp ĐỌC ĐƯỢC web.
 * @param tho  dữ liệu thô của trang chủ: { themeColor, bienMau:{'--primary':'rgb(...)'}, nenDau, nenNut, siteName, jsonLd:[{loai,name,logo}], logoDau:{src,alt}|null, bieuTuong:[{rel,href}], tieuDe, moTa }
 * @param ctx  { web, trangUrl, ngayXem, cfg: khối thuong_hieu của config/scout.json }
 */
export function tinhThuongHieu(tho, { web, trangUrl, ngayXem, cfg }) {
  const link = urlSach(trangUrl);
  if (!tho || !link || !ngayXem) return dongCaVang(CA_VANG.chuaThu, { web, ngayXem });
  const toiDa = cfg.chu_toi_da ?? 200;
  const co = (thu, gv) => ({ ...dong(thu, { ...gv, link, ngayXem }) });
  const ra = [];
  const jl = Array.isArray(tho.jsonLd) ? tho.jsonLd : [];
  const chonChu = (ds) => { for (const [raw, nguon, muc] of ds) { const c = chuThuongHieu(raw, toiDa); if (c) return { gia_tri: c, nguon, muc }; } return null; };

  // Tên hiển thị: (1) tên site tự khai, (2) chữ thay thế của ảnh logo, (3) tiêu đề trang chủ phần trước dấu ngăn
  const ten = chonChu([[tho.siteName, 1, TT], ...jl.map((x) => [x?.name, 1, TT]), [tho.logoDau?.alt, 2, SL], [tenTuTieuDe(tho.tieuDe), 3, SL]]);
  ra.push(ten ? co('ten_hien_thi', ten) : vang('ten_hien_thi', CA_VANG.khongRo));

  // Logo: (1) logo trong JSON-LD của tổ chức, (2) ảnh đầu trang nằm trong liên kết về trang chủ, (3) biểu tượng (apple-touch-icon rồi icon). og:image KHÔNG phải nguồn.
  const cacLogo = [...jl.map((x) => [x?.logo, 1, TT]), [tho.logoDau?.src, 2, SL]];
  const bt = Array.isArray(tho.bieuTuong) ? tho.bieuTuong : [];
  for (const rel of ['apple-touch-icon', 'icon']) for (const x of bt.filter((y) => y?.rel === rel)) cacLogo.push([x.href, 3, SL]);
  let logo = null;
  for (const [raw, nguon, muc] of cacLogo) { const u = urlSach(raw, trangUrl); if (u) { logo = { gia_tri: u, nguon, muc }; break; } }
  ra.push(logo ? co('logo', logo) : vang('logo', CA_VANG.khongRo));

  // Màu: màu chủ đạo = ứng viên đầu; màu phụ = ứng viên KẾ TIẾP khác màu chủ đạo (không trộn nguồn)
  const mau = uuTienMau(tho, cfg);
  const chinh = mau[0] ?? null;
  const phu = chinh ? mau.find((m) => m.mau !== chinh.mau) ?? null : null;
  ra.push(chinh ? co('mau_chu_dao', { gia_tri: chinh.mau, nguon: chinh.nguon, muc: chinh.muc }) : vang('mau_chu_dao', CA_VANG.khongRo));
  ra.push(phu ? co('mau_phu', { gia_tri: phu.mau, nguon: phu.nguon, muc: phu.muc }) : vang('mau_phu', CA_VANG.khongRo));

  // Mô tả ngắn: thẻ meta description (chữ thuần, che, cắt)
  const mt = chonChu([[tho.moTa, 1, TT]]);
  ra.push(mt ? co('mo_ta_ngan', mt) : vang('mo_ta_ngan', CA_VANG.khongRo));

  // Địa chỉ web: web hiện có (đã cắt tham số)
  const w = urlSach(web);
  ra.push(w ? dong('dia_chi_web', { gia_tri: w, muc: TT, nguon: 1, link: w, ngayXem }) : vang('dia_chi_web', CA_VANG.khongCoWeb));
  return CAC_THU.map((thu) => ra.find((r) => r.thu === thu));
}

/**
 * Điểm vào duy nhất cho ba nhánh (AC-258).
 * truyCap: 'duoc' | 'khong' (web không truy cập được lần này) | 'chua_soi' (đã soi đủ trước khi có việc này)
 * coWebRieng: false = không có web, hoặc web là nền tảng / mạng xã hội, hoặc web trùng một liên hệ facebook / zalo (R107, 35 P-66b).
 */
export function thuongHieuCuaDoanhNghiep({ coWebRieng, truyCap, tho = null, web = null, trangUrl = null, ngayXem = null, cfg }) {
  if (!coWebRieng) return dongCaVang(CA_VANG.khongCoWeb);
  if (truyCap !== 'duoc') return dongCaVang(CA_VANG.chuaThu, { web, ngayXem });
  return tinhThuongHieu(tho, { web, trangUrl, ngayXem, cfg });
}

/** Hai địa chỉ cùng một trang (bỏ www., tham số, dấu gạch cuối) — dùng để xét web trùng liên hệ facebook / zalo (35 P-66b). */
export function cungTrang(a, b) {
  const kh = (x) => { try { const u = new URL(/^https?:/i.test(x) ? x : `https://${x}`); return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`; } catch { return null; } };
  const ka = kh(String(a ?? '')); const kb = kh(String(b ?? ''));
  return !!ka && ka === kb;
}

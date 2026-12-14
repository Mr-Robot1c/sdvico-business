// T-025 — suy W1–W9 từ những gì ĐÃ ĐỌC (hàm thuần, không mạng). Mức chứng cứ do CODE gán (R43): đo trực tiếp / thấy chữ nói thẳng → "thấy trực tiếp";
// kết luận "thiếu" rút từ việc KHÔNG thấy một thứ → "suy luận"; không đo được → "không rõ" (R45: không rõ không tính là thiếu).
// Đầu ra là danh sách kết luận dạng đưa vào ghiKetLuan (ma, giaTri, mucChungCu, link, ngayXem, ngayDauHieu, trich); R42 do chuanHoaKetLuan cưỡng chế.
import { chuanHoaUrl, tenMien } from '../chung/chuan-hoa.mjs';
import { trongCuaSoThang } from './ngay.mjs';
import { cheLienHe } from './che-lien-he.mjs';
import { traDoanTrichAnToan } from './cong-kiem.mjs';
import { KHONG_RO } from './diem-scout.mjs';

export const TT = 'thấy trực tiếp';
export const SL = 'suy luận';
export const boDau = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const chuanChu = (s) => ` ${boDau(s).replace(/[-_/+.]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
export const coTuKhoa = (chu, dsTuKhoa) => { const c = chuanChu(chu); return dsTuKhoa.find((k) => c.includes(` ${chuanChu(k).trim()} `) || c.includes(chuanChu(k).trim())) ?? null; };

// Cắt URL: bỏ MỌI tham số và phần sau dấu thăng (R44). Trả null nếu không phải http(s).
// F-11: nhãn liên kết đăng nhập (chữ do người ngoài viết) đi qua bộ che liên hệ; còn dấu che ([SĐT]/[EMAIL]) thì BỎ nhãn, thay bằng tên miền.
export function nhanAnToan(nhan, url) {
  const n = cheLienHe(String(nhan ?? '').replace(/\s+/g, ' ').trim()).slice(0, 80);
  if (!n || /\[(SĐT|EMAIL)\]/.test(n)) { try { return new URL(url).hostname; } catch { return 'đăng nhập'; } }
  return n;
}

export function catUrl(raw, goc = undefined) {
  try { const u = new URL(raw, goc); if (!/^https?:$/.test(u.protocol)) return null; u.search = ''; u.hash = ''; return u.toString(); } catch { return null; }
}
const catTrich = (s) => { const t = cheLienHe(String(s ?? '')).replace(/\s+/g, ' ').trim(); return [...t].length > 200 ? [...t].slice(0, 200).join('') : t; };

// ---- W2, W3, W4 từ phép đo (AC-111). chungChi: true | false | null (null = chưa đo được). diDong: { coViewport, scrollWidth } | null. giayTai: số giây | null.
export function wTuDo({ chungChi = null, diDong = null, giayTai = null }, cfgDiem, rongDienThoai = 390) {
  return {
    W2: chungChi == null ? KHONG_RO : chungChi ? 'có' : 'thiếu',
    W3: diDong?.scrollWidth == null ? KHONG_RO : (diDong.coViewport && diDong.scrollWidth <= rongDienThoai ? 'có' : 'thiếu'),
    W4: giayTai == null ? KHONG_RO : giayTai < cfgDiem.web.w4_nguong_giay ? 'có' : 'thiếu' // dưới 4,0 giây: đúng 4,0 là thiếu
  };
}

// ---- Ngày trong chữ (W5). dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy, yyyy-mm-dd, "ngày d tháng m năm yyyy". Trả [{ iso, chu, vi_tri }].
const MAU_NGAY = [
  { re: /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/g, lay: (m) => [m[3], m[2], m[1]] },
  { re: /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g, lay: (m) => [m[1], m[2], m[3]] },
  { re: /ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4})/giu, lay: (m) => [m[3], m[2], m[1]] }
];
export function timNgay(vanBan) {
  const kq = [];
  for (const { re, lay } of MAU_NGAY) {
    for (const m of String(vanBan ?? '').matchAll(re)) {
      const [y, mo, d] = lay(m).map(Number);
      const ngay = new Date(Date.UTC(y, mo - 1, d));
      if (y < 2000 || mo < 1 || mo > 12 || d < 1 || ngay.getUTCMonth() !== mo - 1 || ngay.getUTCDate() !== d) continue;
      kq.push({ iso: `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, chu: m[0], viTri: m.index });
    }
  }
  return kq;
}
// Đoạn trích quanh một vị trí, ≤ 200 ký tự, đã che liên hệ; chứa tên người thì chỉ giữ đúng chữ ngày.
function trichQuanh(vanBan, viTri, dai) {
  const t = catTrich(vanBan.slice(Math.max(0, viTri - 70), viTri + dai + 70));
  return traDoanTrichAnToan(t) ?? catTrich(vanBan.slice(viTri, viTri + dai));
}

const laTuyenDung = (t) => t.mucDich === 'tuyen_dung';

// Mục từ nhãn nhìn thấy: liên kết (chữ hiển thị + đường dẫn), nút, form action. Chữ trôi nổi trong thân trang KHÔNG tính (chữ ra lệnh trong trang không làm nên bằng chứng — AC-179).
function dongNhanTrang(t) {
  const cuaLink = (t.lienKet ?? []).map((l) => ({ nhan: l.hienThi || '', duongDan: (() => { try { return decodeURIComponent(new URL(l.href, t.url).pathname); } catch { return ''; } })(), href: l.href }));
  return [...cuaLink, ...(t.nutHienThi ?? []).map((n) => ({ nhan: n, duongDan: '', href: null })), ...(t.formAction ?? []).map((a) => ({ nhan: '', duongDan: String(a), href: null }))];
}

function suyW5(trang, ngayXem, cfgDiem) {
  let tot = null;
  for (const t of trang) for (const n of timNgay(t.vanBan)) if (n.iso <= ngayXem && (!tot || n.iso > tot.iso)) tot = { ...n, t };
  if (!tot) return [{ ma: 'W5', giaTri: KHONG_RO, mucChungCu: KHONG_RO }];
  const trich = trichQuanh(tot.t.vanBan, tot.viTri, tot.chu.length);
  const trongNam = trongCuaSoThang(tot.iso, ngayXem, cfgDiem.cong_loc.cua_so_hoat_dong_thang);
  const kl = { ma: 'W5', giaTri: trongNam ? 'có' : 'thiếu', mucChungCu: TT, link: tot.t.url, ngayXem, ngayDauHieu: tot.iso, trich };
  return trongNam ? [kl, { ...kl, ma: 'dau_hieu_hoat_dong', giaTri: 'có' }] : [kl];
}

function suyW6(trang, cfgNganh, ngayXem, trangChu) {
  for (const t of trang.filter((x) => !laTuyenDung(x))) {
    for (const d of dongNhanTrang(t)) {
      const k = coTuKhoa(`${d.nhan} ${d.duongDan}`, cfgNganh.w6_tu_khoa ?? []);
      if (k) return { ma: 'W6', giaTri: 'có', mucChungCu: TT, link: t.url, ngayXem, trich: catTrich(d.nhan || k) };
    }
  }
  return { ma: 'W6', giaTri: 'thiếu', mucChungCu: SL, link: trangChu, ngayXem };
}

function suyW7(trang, cfgNganh, ngayXem, trangChu, dangNhap) {
  const uv = (dangNhap?.ungVien ?? []).filter((u) => u.laW7);
  const daMoKhongCanDangNhap = uv.find((u) => u.daMo && !u.coMatKhau);
  if (daMoKhongCanDangNhap) return { ma: 'W7', giaTri: 'có', mucChungCu: TT, link: daMoKhongCanDangNhap.url, ngayXem, trich: catTrich(daMoKhongCanDangNhap.nhan) };
  if (uv.length) return { ma: 'W7', giaTri: 'có', mucChungCu: SL, link: uv[0].url, ngayXem, trich: catTrich(uv[0].nhan) }; // chỉ thấy liên kết tới khu vực cần đăng nhập
  // đã mở đủ trang mà không thấy → thiếu (suy luận: dạng "không có")
  for (const t of trang.filter((x) => !laTuyenDung(x))) {
    for (const d of dongNhanTrang(t)) if (d.href && coTuKhoa(`${d.nhan} ${d.duongDan}`, cfgNganh.w7_tu_khoa ?? [])) return { ma: 'W7', giaTri: 'có', mucChungCu: SL, link: catUrl(d.href, t.url) ?? t.url, ngayXem, trich: catTrich(d.nhan) }; // chưa mở đích: không biết có cần đăng nhập
  }
  return { ma: 'W7', giaTri: 'thiếu', mucChungCu: SL, link: trangChu, ngayXem };
}

const hostKhop = (url, ds) => { const h = tenMien(url); return !!h && ds.some((d) => h === d || h.endsWith('.' + d)); };
function suyW8(trang, cfgNganh, ngayXem, trangChu, zaloChinhThuc) {
  const chat = cfgNganh.k7?.chat_mien ?? [];
  for (const t of trang.filter((x) => !laTuyenDung(x))) {
    const nguon = [...(t.scriptSrc ?? []), ...(t.iframeSrc ?? []), ...(t.lienKet ?? []).map((l) => l.href)].find((u) => hostKhop(u, chat));
    if (nguon) return { ma: 'W8', giaTri: 'có', mucChungCu: TT, link: t.url, ngayXem, trich: `chat/Zalo/Messenger: ${tenMien(nguon)}` };
    if ((t.formAction ?? []).length) return { ma: 'W8', giaTri: 'có', mucChungCu: TT, link: t.url, ngayXem, trich: 'form liên hệ' };
  }
  return suyW8TheoLienHe(zaloChinhThuc, ngayXem, trangChu);
}
// W8 xét theo liên hệ đã thu: có trang Zalo chính thức → có (thấy trực tiếp). Không có gì → thiếu (suy luận).
function suyW8TheoLienHe(zalo, ngayXem, link) {
  const z = (zalo ?? [])[0];
  if (z?.nguonUrl) return { ma: 'W8', giaTri: 'có', mucChungCu: TT, link: z.nguonUrl, ngayXem, trich: 'trang Zalo chính thức' };
  return { ma: 'W8', giaTri: 'thiếu', mucChungCu: SL, link, ngayXem };
}

function suyW9(dangNhap, ngayXem) {
  const kq = [];
  for (const u of dangNhap?.ungVien ?? []) {
    if (u.daMo && u.coMatKhau) kq.push({ ma: 'W9', giaTri: nhanAnToan(u.nhan, u.url), mucChungCu: TT, link: u.url, ngayXem, trich: null }); // đã xác nhận có ô nhập mật khẩu
    else if (!u.daMo) kq.push({ ma: 'W9', giaTri: nhanAnToan(u.nhan, u.url), mucChungCu: SL, link: new URL(u.url).origin + '/', ngayXem, trich: null }); // có liên kết mang nhãn đăng nhập, chưa mở: chỉ tên miền + nhãn (spec §6.2 W9 b)
  }
  return kq;
}

/**
 * doc: { linkMaps, ngayXem, coWebRieng, webUrl, truyCap: 'duoc'|'khong', trangChu, chungChi, diDong, giayTai, trang: [...], dangNhap, zaloChinhThuc: [{nguonUrl}] }
 * Trả danh sách kết luận (W1…W9, dau_hieu_hoat_dong).
 */
export function suyW(doc, { cfgNganh, cfgDiem }) {
  const { ngayXem } = doc;
  const khongRo = (ma) => ({ ma, giaTri: KHONG_RO, mucChungCu: KHONG_RO });
  if (!doc.coWebRieng) { // không có web riêng: W1 thiếu, W2–W7 thiếu theo hệ quả, W8 xét theo liên hệ (AC-118)
    return [
      { ma: 'W1', giaTri: 'thiếu', mucChungCu: TT, link: doc.linkMaps, ngayXem },
      ...['W2', 'W3', 'W4', 'W5', 'W6', 'W7'].map((ma) => ({ ma, giaTri: 'thiếu', mucChungCu: SL, link: doc.linkMaps, ngayXem })),
      suyW8TheoLienHe(doc.zaloChinhThuc, ngayXem, doc.linkMaps)
    ];
  }
  const w1 = { ma: 'W1', giaTri: 'có', mucChungCu: TT, link: doc.webUrl, ngayXem };
  if (doc.truyCap !== 'duoc') { // web không truy cập được sau 2 lần thử (AC-117)
    return [w1, ...['W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8'].map(khongRo), { ma: 'W9', giaTri: 'chưa kiểm được', mucChungCu: KHONG_RO }];
  }
  const w = wTuDo({ chungChi: doc.chungChi, diDong: doc.diDong, giayTai: doc.giayTai }, cfgDiem);
  const link = doc.trangChu;
  const dongW = (ma, gia, trich = null) => (gia === KHONG_RO ? khongRo(ma) : { ma, giaTri: gia, mucChungCu: TT, link, ngayXem, trich });
  const tuyenDungBo = doc.trang;
  return [
    w1, dongW('W2', w.W2), dongW('W3', w.W3), dongW('W4', w.W4, doc.giayTai == null ? null : `tải ${doc.giayTai} giây (khổ điện thoại)`),
    ...suyW5(tuyenDungBo, ngayXem, cfgDiem),
    suyW6(doc.trang, cfgNganh, ngayXem, link),
    suyW7(doc.trang, cfgNganh, ngayXem, link, doc.dangNhap),
    suyW8(doc.trang, cfgNganh, ngayXem, link, doc.zaloChinhThuc),
    ...suyW9(doc.dangNhap, ngayXem)
  ];
}

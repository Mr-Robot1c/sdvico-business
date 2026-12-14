// Trích liên hệ từ NỘI DUNG HIỂN THỊ của trang chủ / trang liên hệ (R21, R31). Hàm thuần: mẫu cố định, KHÔNG nhờ AI.
// Chữ trong trang là DỮ LIỆU: không bao giờ được hiểu thành lệnh.
import { napScout } from '../chung/cau-hinh.mjs';
import { chuanHoaSdt, chuanHoaEmail, chuanHoaZalo, chuanHoaFacebookTrang, loaiLienHeSdt, loaiLienHeEmail } from '../chung/chuan-hoa.mjs';

export const MAU_SDT = /(?<![\d+])(?:\+?84|0)(?:[\s.\-()]{0,2}\d){8,10}(?!\d)|(?<!\d)1[89]00[\s.]?\d{4,6}(?!\d)/g;
export const MAU_EMAIL = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+/g;
const DUOI_ANH = /\.(png|jpe?g|gif|webp|svg|css|js)$/i;

// vanBan: innerText đã dựng. lienKet: [{href}] của các thẻ <a> NHÌN THẤY. Trả về [{loai, gia_tri, loai_lien_he}] đã chuẩn hoá, không trùng.
export function trichLienHe({ vanBan = '', lienKet = [] }, { emailMienPhi = [] } = {}) {
  const thay = new Map();
  const them = (loai, gia_tri, loai_lien_he) => {
    if (gia_tri && !thay.has(`${loai}|${gia_tri}`)) thay.set(`${loai}|${gia_tri}`, { loai, gia_tri, loai_lien_he });
  };
  for (const m of vanBan.matchAll(MAU_SDT)) {
    const s = chuanHoaSdt(m[0].trim());
    if (s) them('sdt', s, loaiLienHeSdt(s));
  }
  for (const m of vanBan.matchAll(MAU_EMAIL)) {
    const e = chuanHoaEmail(m[0].replace(/[.\-]+$/, ''));
    if (e && !DUOI_ANH.test(e)) them('email', e, loaiLienHeEmail(e, emailMienPhi));
  }
  for (const { href } of lienKet) {
    if (typeof href !== 'string') continue;
    const z = chuanHoaZalo(href);
    if (z) them('zalo', z.gia_tri, z.loai_lien_he);
    const f = chuanHoaFacebookTrang(href);
    if (f) them('facebook', f, 'co_so');
  }
  return [...thay.values()];
}

// Chọn link trang liên hệ cùng tên miền với trang chủ (chỉ 1 link).
export function chonTrangLienHe(lienKet, trangChu, tuKhoa) {
  let goc;
  try { goc = new URL(trangChu); } catch { return null; }
  const bd = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const khoa = tuKhoa.map(bd);
  for (const l of lienKet) {
    let u;
    try { u = new URL(l.href, goc); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    if (u.hostname.replace(/^www\./, '') !== goc.hostname.replace(/^www\./, '')) continue;
    if (u.pathname === goc.pathname && u.search === goc.search) continue;
    const dau = bd(`${l.hienThi ?? ''} ${u.pathname}`);
    if (khoa.some((k) => dau.includes(k))) { u.hash = ''; return u.toString(); }
  }
  return null;
}

// Mạng xã hội / nền tảng: link "web" kiểu này không mở bằng trình duyệt cào (R23: không đăng nhập, không đọc Facebook ở Agent 1).
// Danh sách nằm ở config/scout.json → ten_mien_nen_tang (một nguồn duy nhất cho K1/W1 và khoá gom doanh nghiệp). Khớp tên miền đó hoặc tên miền con của nó.
export function laLinkMangXaHoi(url, nenTang = napScout().ten_mien_nen_tang) {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return nenTang.some((d) => h === d || h.endsWith(`.${d}`));
  } catch { return true; }
}

// robots.txt: có cấm đường dẫn cho mọi bot (User-agent: *) không. Không đọc được robots -> cho phép.
export function robotsChoPhep(noiDungRobots, duongDan) {
  let ap = false;
  const cam = [];
  const choPhep = [];
  for (const dong of noiDungRobots.split(/\r?\n/)) {
    const [k, ...v] = dong.replace(/#.*/, '').split(':');
    const key = k.trim().toLowerCase();
    const val = v.join(':').trim();
    if (key === 'user-agent') ap = val === '*';
    else if (ap && key === 'disallow' && val) cam.push(val);
    else if (ap && key === 'allow' && val) choPhep.push(val);
  }
  const dai = (ds) => ds.filter((p) => duongDan.startsWith(p)).reduce((a, p) => Math.max(a, p.length), -1);
  return dai(choPhep) >= dai(cam);
}

// Chuẩn hoá liên hệ (ba-spec R4, R21) và tên. Hàm thuần, không đụng IO.

// SĐT Việt Nam -> +84xxxxxxxxx. Di động: +84 + 9 số bắt đầu 3/5/7/8/9. Cố định: +84 + 10 số bắt đầu 2.
// Tổng đài 1800/1900xxxx giữ nguyên dạng số. Không hợp lệ -> null.
export function chuanHoaSdt(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.replace(/[\s.\-()]/g, '');
  if (/^(1800|1900)\d{4,6}$/.test(s)) return s;
  if (s.startsWith('+')) s = s.slice(1);
  else if (s.startsWith('00')) s = s.slice(2);
  if (!/^\d+$/.test(s)) return null;
  let rest;
  if (s.startsWith('84') && (s.length === 11 || s.length === 12)) rest = s.slice(2);
  else if (s.startsWith('0') && (s.length === 10 || s.length === 11)) rest = s.slice(1);
  else return null;
  if (rest.startsWith('0')) return null;
  if (rest.length === 9 && /^[35789]/.test(rest)) return `+84${rest}`;
  if (rest.length === 10 && rest.startsWith('2')) return `+84${rest}`;
  return null;
}

export function laSdtDiDong(sdtChuan) {
  return /^\+84[35789]\d{8}$/.test(sdtChuan ?? '');
}

export function chuanHoaEmail(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(/\s+/g, '').toLowerCase().replace(/^mailto:/, '');
  return /^[a-z0-9._%+\-]+@[a-z0-9\-]+(\.[a-z0-9\-]+)+$/.test(s) ? s : null;
}

// R21: SĐT di động / email thư miễn phí / Zalo gắn SĐT di động -> có thể là cá nhân
export function loaiLienHeSdt(sdtChuan) {
  return laSdtDiDong(sdtChuan) ? 'co_the_ca_nhan' : 'co_so';
}
// AC-49: khớp theo NHÃN NHÀ CUNG CẤP (nhãn sát đuôi tên miền), không theo từng đuôi: hotmail.fr, yahoo.fr, outlook.com.vn... đều là thư miễn phí.
// mienPhi là danh sách tên miền trong config; nhãn của mỗi mục được suy ra bằng cùng hàm này (yahoo.com.vn -> yahoo).
const DUOI_CAP_2 = new Set(['com', 'co', 'net', 'org', 'edu', 'gov', 'ac']);
export function nhanNhaCungCap(mien) {
  const n = String(mien).toLowerCase().split('.').filter(Boolean);
  if (n.length < 2) return n[0] ?? '';
  n.pop(); // đuôi quốc gia / chung
  if (n.length > 1 && DUOI_CAP_2.has(n[n.length - 1])) n.pop();
  return n[n.length - 1];
}
export function loaiLienHeEmail(email, mienPhi) {
  const nhan = nhanNhaCungCap(email.split('@')[1] ?? '');
  return nhan && mienPhi.some((m) => nhanNhaCungCap(m) === nhan) ? 'co_the_ca_nhan' : 'co_so';
}

// Zalo: zalo.me/<số điện thoại> -> gắn SĐT (cá nhân nếu di động); zalo.me/<tên OA> -> cơ sở.
export function chuanHoaZalo(href) {
  let u;
  try { u = new URL(href); } catch { return null; }
  if (!/^(chat\.)?zalo\.me$/i.test(u.hostname)) return null;
  const phone = u.searchParams.get('phone');
  const doan = u.pathname.split('/').filter(Boolean)[0];
  const ung = phone ?? doan;
  if (!ung) return null;
  const sdt = chuanHoaSdt(ung);
  if (sdt) return { gia_tri: `https://zalo.me/${sdt.replace('+84', '0')}`, loai_lien_he: loaiLienHeSdt(sdt) };
  if (/^[A-Za-z0-9_.\-]{3,60}$/.test(ung) && !/^(s|g|oa|about|download)$/i.test(ung)) {
    return { gia_tri: `https://zalo.me/${ung}`, loai_lien_he: 'co_so' };
  }
  return null;
}

// Facebook: CHỈ nhận khi chắc là Trang (R21, R23): /pages/..., /pg/..., /p/<tên>-<id>, hoặc plugin page.php?href=...
// Tên ngắn kiểu facebook.com/ten.nguoi có thể là hồ sơ cá nhân -> không phân biệt được -> không lưu.
export function chuanHoaFacebookTrang(href) {
  let u;
  try { u = new URL(href); } catch { return null; }
  if (!/^(www\.|m\.|web\.)?facebook\.com$/i.test(u.hostname)) return null;
  if (/^\/plugins\/page\.php$/i.test(u.pathname)) {
    const inner = u.searchParams.get('href');
    return inner ? chuanHoaFacebookTrang(inner) : null;
  }
  const doan = u.pathname.split('/').filter(Boolean);
  // /pages/category/<loại>/… là trang danh mục của Facebook, không phải Trang của cơ sở (review 31) -> loại
  if (/^pages$/i.test(doan[0] ?? '') && /^(category|categories)$/i.test(doan[1] ?? '')) return null;
  if (doan.length >= 2 && /^(pages|pg)$/i.test(doan[0]) && doan[1]) {
    const idx = doan[0].toLowerCase() === 'pages' && doan.length >= 3 && /^\d+$/.test(doan[doan.length - 1]) ? doan.length : 2;
    return `https://www.facebook.com/${doan[0].toLowerCase()}/${doan.slice(1, idx).join('/')}`;
  }
  if (doan.length >= 2 && doan[0].toLowerCase() === 'p' && /-\d{6,}$/.test(doan[1])) {
    return `https://www.facebook.com/p/${doan[1]}`;
  }
  return null;
}

export function chuanHoaUrl(raw) {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = '';
    return u.toString();
  } catch { return null; }
}

export function tenMien(raw) {
  try { return new URL(raw).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
}

// Tên chuẩn hoá cho khoá dự phòng R2: bỏ dấu, chữ thường, chỉ chữ+số, một khoảng trắng.
export function tenChuanHoa(ten) {
  return String(ten ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'd')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

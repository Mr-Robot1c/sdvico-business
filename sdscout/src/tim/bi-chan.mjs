// Phát hiện Google chặn (AC-7, ADR 0002): /sorry/, reCAPTCHA, "unusual traffic", trang đồng ý.
// Gặp -> dừng, KHÔNG vượt rào, KHÔNG tự thử lại.
export class BiChanError extends Error {
  constructor(lyDo, anh = null) {
    super(`Google chặn: ${lyDo}`);
    this.name = 'BiChanError';
    this.lyDo = lyDo;
    this.anh = anh;
  }
}

const MAU_CHU = [
  [/unusual traffic/i, 'trang "unusual traffic"'],
  [/lưu lượng truy cập bất thường/i, 'trang "lưu lượng truy cập bất thường"'],
  [/our systems have detected/i, 'trang hệ thống phát hiện lưu lượng bất thường'],
  [/hệ thống của chúng tôi đã phát hiện/i, 'trang hệ thống phát hiện lưu lượng bất thường'],
  [/i'?m not a robot|tôi không phải là người máy/i, 'trang xác minh người thật']
];

// Trả về lý do (chuỗi) nếu bị chặn, ngược lại null. coKhungCaptcha: trang có iframe/phần tử reCAPTCHA.
export function phatHienBiChan({ url = '', tieuDe = '', vanBan = '', coKhungCaptcha = false }) {
  let u = null;
  try { u = new URL(url); } catch { /* url rỗng khi trang chưa tải */ }
  if (u) {
    if (/(^|\.)google\.[a-z.]+$/i.test(u.hostname) && u.pathname.startsWith('/sorry')) return 'chuyển tới /sorry/ (Google yêu cầu xác minh)';
    if (/^consent\.(google|youtube)\.com$/i.test(u.hostname)) return 'trang đồng ý (consent) của Google';
  }
  if (coKhungCaptcha) return 'có khung reCAPTCHA';
  const noiDung = `${tieuDe}\n${vanBan}`;
  for (const [mau, ly] of MAU_CHU) if (mau.test(noiDung)) return ly;
  return null;
}

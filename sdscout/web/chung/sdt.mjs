// Chuẩn hoá số điện thoại cho trang (ADR 0005 D11; 35 P-57, X-11). BẢN SAO của `chuanHoaSdt` ở `src/chung/chuan-hoa.mjs`, vì `web/` không import `src/`.
// Hai hàm PHẢI cho cùng kết quả trên mọi đầu vào: test tests/unit/trang-ho-so.test.mjs chạy cả hai trên cùng một bảng ca.
// nợ: hai bản sao, gộp về một file khi F-002 đã commit (src/chung/chuan-hoa.mjs thành nguồn duy nhất và web/ nhận bản sao lúc build).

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

/** Số cố định Việt Nam đã chuẩn hoá. Cùng mẫu với cột sinh `chi_nguoi_goi` của `trang.o_sua_tay` (35 §3.5 X-11). */
export const KHUON_SO_CO_DINH = /^\+842[0-9]{9}$/;
/** Hỏng về phía CÓ cờ: mọi số gõ tay không phải số cố định VN (di động, nước ngoài, lạ) đều là "chỉ người gọi — máy không nhắn" (QD-022). */
export const chiNguoiGoi = (sdtChuan) => typeof sdtChuan === 'string' && !KHUON_SO_CO_DINH.test(sdtChuan);

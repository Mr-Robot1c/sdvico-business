// Liên kết an toàn (35 P-46, 34 R93). Cùng nghĩa với `hrefAnToan` ở src/cli/bao-cao-html.mjs: chỉ http / https, còn lại → null.
// Trả về href đã chuẩn hoá (URL.href), không bao giờ trả chuỗi người dùng nguyên văn. File không import gì: chạy được cả ở trình duyệt, ở máy chủ của trang và ở Mac mini.
export function hrefAnToan(u) {
  try { const x = new URL(String(u ?? '').trim()); return /^https?:$/.test(x.protocol) && x.hostname ? x.href : null; } catch { return null; }
}

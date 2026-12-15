// `luc` (Date, tuỳ chọn): đồng hồ giả của test / vòng chạy nền; mặc định giờ DB.
// Nhật ký mọi thao tác tự động -> scout.nhat_ky (+ in một dòng). KHÔNG ghi SĐT/email vào nhật ký.
import { dinhDangVn } from './gio-vn.mjs';

export async function ghiNhatKy(db, { luotId = null, agent = 'tim', loai, muc = 'info', noiDung, chiTiet = null, anh = null, luc = null }) {
  console.log(`[${dinhDangVn()}] ${muc === 'info' ? '' : muc.toUpperCase() + ' '}${agent}/${loai}: ${noiDung}`);
  await db.query(
    `INSERT INTO scout.nhat_ky (luot_id, agent, loai, muc, noi_dung, chi_tiet, anh, tao_luc) VALUES ($1,$2,$3,$4,$5,$6,$7, COALESCE($8::timestamptz, now()))`,
    [luotId, agent, loai, muc, noiDung, chiTiet ? JSON.stringify(chiTiet) : null, anh, luc]
  );
}

// Email thư miễn phí gõ tay mang nhãn "có thể là cá nhân" (34 R102; 35 P-57). Danh sách ngắn, hỏng về phía CÓ nhãn khi tên miền nằm trong đó.
// nợ: danh sách cố định ở đây; nếu cần thêm tên miền thì thêm vào, không đọc từ cấu hình ngoài.
const THU_MIEN_PHI = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.com.vn', 'ymail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
  'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'zoho.com', 'gmx.com', 'mail.com'
]);
export function coTheLaCaNhan(email) {
  if (typeof email !== 'string') return false;
  const mien = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return THU_MIEN_PHI.has(mien);
}

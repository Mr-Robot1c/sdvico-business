// R37(b): thay SĐT và email trong nội dung hiển thị bằng nhãn che TRƯỚC khi đưa vào bước AI (và trước khi lưu đoạn trích).
import { MAU_SDT, MAU_EMAIL } from '../tim/lien-he-web.mjs';

export const NHAN_SDT = '[SĐT]';
export const NHAN_EMAIL = '[EMAIL]';

export function cheLienHe(chu) {
  return String(chu ?? '').replace(MAU_EMAIL, NHAN_EMAIL).replace(MAU_SDT, NHAN_SDT);
}

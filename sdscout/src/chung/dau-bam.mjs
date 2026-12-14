// Dấu băm HMAC-SHA-256 của giá trị liên hệ đã chuẩn hoá (R26). Khoá = SCOUT_HMAC_KEY ở file env ngoài repo, không nằm trong DB.
import { createHmac } from 'node:crypto';

export function dauBam(giaTri, khoa) {
  return createHmac('sha256', khoa).update(giaTri).digest('hex');
}

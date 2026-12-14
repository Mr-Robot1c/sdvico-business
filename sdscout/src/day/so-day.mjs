// Dòng "chưa đẩy / đã đẩy lúc …" cho `scout xem` và `scout bao-cao` (T-070). Đọc `scout.luot_day_trang` (migration 0009).
// Chưa áp 0009 (bảng chưa có) → trả null: không in dòng, không làm hỏng lệnh xem.
import { dinhDangVn } from '../chung/gio-vn.mjs';

export async function cauDayTrang(pool, luotId) {
  let r;
  try { ({ rows: [r] } = await pool.query('SELECT day_luc, day_du, so_dong FROM scout.luot_day_trang WHERE luot_id = $1', [luotId])); } catch (e) { if (e?.code === '42P01') return null; throw e; }
  return r ? `Trang theo dõi: đã đẩy lúc ${dinhDangVn(r.day_luc)} (${r.day_du ? 'bản đầy đủ' : 'bản rút gọn'}, ${r.so_dong} dòng)` : 'Trang theo dõi: chưa đẩy';
}

/** F-15: đã từng đẩy lượt THẬT lên trang chưa (`scout.luot_day_trang` có dòng). Đã từng thì bước kho của xoa-lien-he / don / --thu-hoi là BẮT BUỘC bất kể `trang_theo_doi.bat`. Bảng chưa có (chưa áp 0009) → false. */
export async function daTungDayTrang(pool) {
  try { return (await pool.query('SELECT EXISTS (SELECT 1 FROM scout.luot_day_trang) AS co')).rows[0].co === true; } catch (e) { if (e?.code === '42P01') return false; throw e; }
}

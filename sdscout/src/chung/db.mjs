// Kết nối Postgres RIÊNG của SDScout (QD-018). Worker dùng role scout_worker (không DELETE co_so); admin chỉ để migrate.
import pg from 'pg';
import { canBiMat } from './env.mjs';

// timestamptz -> Date, numeric -> số (điểm sao 4.7), int8 -> số (đếm; không có id nào vượt 2^53)
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

export function cauHinhKetNoi(vaiTro = 'worker', database) {
  const admin = vaiTro === 'admin';
  return {
    host: process.env.SCOUT_DB_HOST || '127.0.0.1',
    port: Number(process.env.SCOUT_DB_PORT || 55432),
    database: database || process.env.SCOUT_DB_NAME || 'sdscout',
    user: admin ? process.env.SCOUT_DB_ADMIN_USER || 'scout_admin' : 'scout_worker',
    password: canBiMat(admin ? 'SCOUT_DB_ADMIN_PASSWORD' : 'SCOUT_DB_WORKER_PASSWORD'),
    options: '-c timezone=Asia/Ho_Chi_Minh',
    max: 4
  };
}

export function moPool(vaiTro = 'worker', database) {
  return new pg.Pool(cauHinhKetNoi(vaiTro, database));
}

// Chạy fn trong một giao dịch; lỗi -> ROLLBACK (không mất dữ liệu nửa chừng).
export async function giaoDich(pool, fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const kq = await fn(c);
    await c.query('COMMIT');
    return kq;
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch { /* kết nối đã hỏng */ }
    throw e;
  } finally {
    c.release();
  }
}

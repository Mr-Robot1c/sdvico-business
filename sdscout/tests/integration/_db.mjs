// Postgres TẠM cho integration test. SCOUT_TEST_DATABASE_URL trỏ tới một Postgres dùng-rồi-bỏ trong Docker
// (KHÔNG phải sdscout-db thật). Mỗi lần gọi tạo một database riêng rồi xoá. Không có biến -> test được bỏ qua.
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { migrateLen } from '../../src/chung/migrate.mjs';

export const URL_TEST = process.env.SCOUT_TEST_DATABASE_URL;
export const BO_QUA = URL_TEST ? false : 'đặt SCOUT_TEST_DATABASE_URL (Postgres tạm trong Docker) để chạy';

function cfg(database, user, password) {
  const u = new URL(URL_TEST);
  return { host: u.hostname, port: Number(u.port || 5432), user: user ?? decodeURIComponent(u.username), password: password ?? decodeURIComponent(u.password), database, options: '-c timezone=Asia/Ho_Chi_Minh' };
}

export async function taoDbTam({ migrate = true } = {}) {
  const ten = `sdscout_t_${randomBytes(5).toString('hex')}`;
  const quanTri = new pg.Pool(cfg(new URL(URL_TEST).pathname.slice(1) || 'postgres'));
  await quanTri.query(`CREATE DATABASE ${ten}`);
  const admin = new pg.Pool(cfg(ten));
  admin.on('error', () => {});
  const matKhauWorker = randomBytes(12).toString('hex');
  if (migrate) await migrateLen(admin, { matKhauWorker });
  const worker = migrate ? new pg.Pool(cfg(ten, 'scout_worker', matKhauWorker)) : null;
  worker?.on('error', () => {});
  return {
    ten, admin, worker, matKhauWorker, cfgKetNoi: (u, p) => cfg(ten, u, p),
    async bo() {
      await worker?.end(); await admin.end();
      for (let i = 0; ; i++) { // đợi kết nối đóng hẳn rồi mới xoá (không FORCE: FORCE giết kết nối đang đóng -> lỗi bất đồng bộ)
        try { await quanTri.query(`DROP DATABASE IF EXISTS ${ten}`); break; } catch (e) {
          if (i >= 20) throw e;
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      await quanTri.end();
    }
  };
}

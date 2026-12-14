// scout db up | migrate [--lui [N]]
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { duongDanEnv, napEnv, taoEnvNeuThieu, canBiMat } from '../chung/env.mjs';
import { moPool } from '../chung/db.mjs';
import { migrateLen, migrateLui } from '../chung/migrate.mjs';

import { saoLuu } from '../chung/sao-luu.mjs';
import { napScout } from '../chung/cau-hinh.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';

const chay = promisify(execFile);

// Ghi nhật ký vào DB nếu nối được (lỗi sao lưu thường là do DB/docker hỏng nên có thể không ghi được; stderr vẫn có).
async function ghiLoi(muc, noiDung) {
  let pool;
  try {
    pool = moPool('worker');
    await ghiNhatKy(pool, { agent: 'cli', loai: 'sao_luu', muc, noiDung });
  } catch { /* DB không nối được: bỏ qua, lỗi đã báo qua mã thoát */ } finally { await pool?.end().catch(() => {}); }
}
const GOC = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

async function doiDbSan(pool, toiDaGiay = 60) {
  const han = Date.now() + toiDaGiay * 1000;
  for (;;) {
    try { await pool.query('SELECT 1'); return; } catch (e) {
      if (Date.now() > han) throw new Error(`Postgres chưa sẵn sàng sau ${toiDaGiay}s: ${e.message}`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

export async function lenhDb(tham) {
  const [con, ...doi] = tham.vitri;
  if (con === 'up') {
    const them = taoEnvNeuThieu();
    if (them.length) console.log(`Đã tạo/bổ sung ${them.length} khoá trong ${duongDanEnv()} (quyền 600, không in giá trị).`);
    napEnv();
    await chay('docker', ['compose', '--env-file', duongDanEnv(), '-f', join(GOC, 'ops', 'docker-compose.yml'), 'up', '-d']);
    const pool = moPool('admin');
    try { await doiDbSan(pool); } finally { await pool.end(); }
    console.log('sdscout-db sẵn sàng (127.0.0.1:' + process.env.SCOUT_DB_PORT + ').');
    return;
  }
  if (con === 'migrate') {
    napEnv({ admin: true });
    canBiMat('SCOUT_DB_ADMIN_PASSWORD');
    let soLui = 0;
    if (tham.co.lui) {
      soLui = tham.co.lui === true ? 1 : Number(tham.co.lui);
      if (!Number.isInteger(soLui) || soLui < 1) throw new Error('--lui cần số bước nguyên dương');
      // tier RED: lùi migration = DROP dữ liệu. Kiểm xác nhận TRƯỚC khi kết nối.
      if (tham.co.xac_nhan !== process.env.SCOUT_DB_NAME) {
        throw new Error(`TỪ CHỐI (tier RED: lùi migration = DROP dữ liệu). Gõ lại tên database để xác nhận: --xac-nhan ${process.env.SCOUT_DB_NAME}`);
      }
    }
    const pool = moPool('admin');
    try {
      await doiDbSan(pool, 10);
      if (soLui) {
        const lui = await migrateLui(pool, { soBuoc: soLui });
        console.log(lui.length ? `Đã lùi: ${lui.join(', ')}` : 'Không có migration nào để lùi.');
      } else {
        const ap = await migrateLen(pool, { matKhauWorker: canBiMat('SCOUT_DB_WORKER_PASSWORD') });
        console.log(ap.length ? `Đã áp: ${ap.join(', ')}` : 'Không có migration mới (đã cập nhật).');
      }
    } finally {
      await pool.end();
    }
    return;
  }
  if (con === 'sao-luu') {
    napEnv({ admin: true });
    try {
      const giu = napScout().sao_luu.so_ban_giu;
      if (process.env.SCOUT_DB_ADMIN_PASSWORD) process.env.PGPASSWORD = process.env.SCOUT_DB_ADMIN_PASSWORD;
      const kq = await saoLuu({ giu });
      console.log(`Đã sao lưu: ${kq.file} (${kq.kichThuoc} byte, quyền 600). Giữ ${giu} bản gần nhất, đã xoá ${kq.daXoa.length} bản cũ.`);
      await ghiLoi('info', `sao lưu xong ${kq.kichThuoc} byte, xoá ${kq.daXoa.length} bản cũ`);
    } catch (e) {
      await ghiLoi('loi', `sao lưu LỖI: ${String(e.message).slice(0, 300)}`);
      throw e; // scout.mjs in lỗi + thoát mã 1
    }
    return;
  }
  throw new Error('Dùng: scout db up | migrate [--lui N --xac-nhan <tên DB>] | sao-luu');
}

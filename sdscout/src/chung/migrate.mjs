// Chạy migration SQL thuần ở db/migrations/ (NNNN_ten.up.sql + NNNN_ten.down.sql). Mỗi file một giao dịch.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { giaoDich } from './db.mjs';

const THU_MUC = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'db', 'migrations');

export function dsMigration(thuMuc = THU_MUC) {
  return readdirSync(thuMuc)
    .filter((f) => f.endsWith('.up.sql'))
    .map((f) => f.replace(/\.up\.sql$/, ''))
    .sort();
}

async function chuanBiBangTheoDoi(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS public.scout_migrations (ten text PRIMARY KEY, ap_luc timestamptz NOT NULL DEFAULT now())`);
}

// Đặt mật khẩu cho role worker từ biến môi trường; không bao giờ in ra.
export async function datMatKhauWorker(pool, matKhau) {
  const { rows } = await pool.query(`SELECT format('ALTER ROLE scout_worker WITH LOGIN PASSWORD %L', $1::text) AS q`, [matKhau]);
  await pool.query(rows[0].q);
}

export async function migrateLen(pool, { thuMuc = THU_MUC, matKhauWorker = null } = {}) {
  await chuanBiBangTheoDoi(pool);
  const daAp = new Set((await pool.query('SELECT ten FROM public.scout_migrations')).rows.map((r) => r.ten));
  const moi = dsMigration(thuMuc).filter((t) => !daAp.has(t));
  for (const ten of moi) {
    const sql = readFileSync(join(thuMuc, `${ten}.up.sql`), 'utf8');
    await giaoDich(pool, async (c) => {
      await c.query(sql);
      await c.query('INSERT INTO public.scout_migrations (ten) VALUES ($1)', [ten]);
    });
  }
  if (matKhauWorker) await datMatKhauWorker(pool, matKhauWorker);
  return moi;
}

// Lùi `soBuoc` migration gần nhất (mặc định 1). MẤT DỮ LIỆU của các bảng bị lùi.
export async function migrateLui(pool, { thuMuc = THU_MUC, soBuoc = 1 } = {}) {
  await chuanBiBangTheoDoi(pool);
  const daAp = (await pool.query('SELECT ten FROM public.scout_migrations ORDER BY ten DESC LIMIT $1', [soBuoc])).rows.map((r) => r.ten);
  for (const ten of daAp) {
    const sql = readFileSync(join(thuMuc, `${ten}.down.sql`), 'utf8');
    await giaoDich(pool, async (c) => {
      await c.query(sql);
      await c.query('DELETE FROM public.scout_migrations WHERE ten = $1', [ten]);
    });
  }
  return daAp;
}

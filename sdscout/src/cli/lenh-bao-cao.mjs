// scout bao-cao <lượt> [--day-du] [--ra <file>]: một file HTML tự chứa từ bảng xếp hạng scout. Mặc định bản RÚT GỌN (không W9, không liên hệ — AC-181); --day-du có W9 + liên hệ, vẫn quyền 600.
import { writeFileSync, chmodSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { moPool } from '../chung/db.mjs';
import { dungThuMuc } from '../chung/env.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { layBangScout } from '../soi/bang-scout.mjs';
import { dungBaoCao } from './bao-cao-html.mjs';
import { cauDayTrang } from '../day/so-day.mjs';

// Ghi báo cáo. thuMucXuat mặc định = SCOUT_DATA_DIR/xuat (quyền 700, hạn lưu theo config, `scout don` dọn). --ra ra ngoài thư mục đó là việc của chủ: không được dọn tự động.
export async function xuatBaoCao(pool, luotId, { ra = null, thuMucXuat = null, dayDu = false } = {}) {
  const du = await layBangScout(pool, luotId, { dayDu });
  du.dayTrang = await cauDayTrang(pool, luotId);
  const html = dungBaoCao(du);
  const f = ra ? resolve(String(ra)) : join(thuMucXuat ?? dungThuMuc('xuat'), `bao-cao-luot-${luotId}${dayDu ? '-day-du' : ''}-${Date.now()}.html`);
  writeFileSync(f, html, { mode: 0o600 });
  chmodSync(f, 0o600);
  const byte = Buffer.byteLength(html);
  await ghiNhatKy(pool, { luotId, agent: 'cli', loai: 'bao_cao', noiDung: `xuất báo cáo HTML lượt ${luotId}${dayDu ? ' (đầy đủ)' : ''}: ${du.bang.length} doanh nghiệp, ${byte} byte` });
  return { file: f, soDoanhNghiep: du.bang.length, byte, ngoaiThuMucXuat: Boolean(ra), html, du };
}

export async function lenhBaoCao(tham) {
  const id = Number(tham.vitri[0]);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Dùng: scout bao-cao <số lượt> [--day-du] [--ra <file>]');
  if (tham.co.ra === true) throw new Error('--ra cần đường dẫn file');
  const pool = moPool('worker');
  try {
    const kq = await xuatBaoCao(pool, id, { ra: tham.co.ra, dayDu: tham.co.day_du === true });
    console.log(`Đã ghi báo cáo (${kq.soDoanhNghiep} doanh nghiệp, ${(kq.byte / 1024).toFixed(0)} KB, quyền 600): ${kq.file}`);
    if (kq.ngoaiThuMucXuat) console.log('Lưu ý: file ngoài thư mục xuất không được `scout don` dọn tự động; xoá tay khi hết hạn lưu.');
  } finally {
    await pool.end();
  }
}

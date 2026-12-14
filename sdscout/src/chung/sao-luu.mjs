// Sao lưu DB riêng: pg_dump CHẠY BÊN TRONG container sdscout-db (docker exec), định dạng custom, ghi NGOÀI repo.
// Không mật khẩu trên dòng lệnh/log: pg_dump trong container nối qua socket nội bộ của image Postgres.
import { spawn } from 'node:child_process';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { dinhDangVn } from './gio-vn.mjs';
import { napScout } from './cau-hinh.mjs';

export const SO_BAN_GIU = 14; // mặc định khi chưa có config; số thật đọc từ config/scout.json (sao_luu.so_ban_giu)
const MAU_TEN = /^sdscout-\d{8}-\d{6}\.dump$/;

export function thuMucSaoLuu() {
  return process.env.SCOUT_BACKUP_DIR || join(homedir(), 'sdvico-sao-luu', 'sdscout');
}

// sdscout-YYYYMMDD-HHMMSS.dump theo giờ VN
export function tenFileSaoLuu(date = new Date()) {
  return `sdscout-${dinhDangVn(date).replace(/[-:]/g, '').replace(' ', '-')}.dump`;
}

// Luật giữ N bản gần nhất: trả danh sách tên cần xoá. Chỉ đụng file đúng mẫu tên của mình, file lạ trong thư mục không bao giờ bị xoá.
export function chonBanCanXoa(dsTen, giu = SO_BAN_GIU) {
  return dsTen.filter((t) => MAU_TEN.test(t)).sort().reverse().slice(giu);
}

function chayDump(container, user, db, fileTam) {
  return new Promise((ok, loi) => {
    const fd = openSync(fileTam, 'w', 0o600);
    // -e PGPASSWORD (không kèm giá trị): docker lấy từ môi trường của tiến trình (nạp từ SCOUT_ENV_FILE), không lên dòng lệnh
    const p = spawn('docker', ['exec', ...(process.env.PGPASSWORD ? ['-e', 'PGPASSWORD'] : []), container, 'pg_dump', '-U', user, '-d', db, '-Fc'], { stdio: ['ignore', fd, 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { closeSync(fd); loi(new Error(`không chạy được docker: ${e.message}`)); });
    p.on('close', (ma) => { closeSync(fd); ma === 0 ? ok() : loi(new Error(`pg_dump thoát mã ${ma}: ${err.trim().split('\n').slice(-3).join(' | ')}`)); });
  });
}

function laDumpHopLe(file) {
  if (!existsSync(file) || statSync(file).size < 100) return false;
  const fd = openSync(file, 'r');
  const b = Buffer.alloc(5);
  readSync(fd, b, 0, 5, 0);
  closeSync(fd);
  return b.toString() === 'PGDMP'; // định dạng custom của pg_dump
}

export async function saoLuu({ container = process.env.SCOUT_DB_CONTAINER || 'sdscout-db', user = process.env.SCOUT_DB_ADMIN_USER || 'scout_admin', db = process.env.SCOUT_DB_NAME || 'sdscout', thuMuc = thuMucSaoLuu(), giu = napScout().sao_luu.so_ban_giu, now = new Date(), chayLenh = chayDump } = {}) {
  mkdirSync(thuMuc, { recursive: true, mode: 0o700 });
  chmodSync(thuMuc, 0o700);
  const ten = tenFileSaoLuu(now);
  const dich = join(thuMuc, ten);
  const tam = `${dich}.tmp`;
  try {
    await chayLenh(container, user, db, tam);
    if (!laDumpHopLe(tam)) throw new Error('file sao lưu rỗng hoặc không đúng định dạng pg_dump');
    chmodSync(tam, 0o600);
    renameSync(tam, dich);
  } catch (e) {
    rmSync(tam, { force: true });
    throw e;
  }
  const xoa = chonBanCanXoa(readdirSync(thuMuc), giu);
  for (const t of xoa) rmSync(join(thuMuc, t), { force: true });
  return { file: dich, kichThuoc: statSync(dich).size, daXoa: xoa };
}

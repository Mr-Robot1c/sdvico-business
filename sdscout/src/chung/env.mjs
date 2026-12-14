// Bí mật ở file NGOÀI repo: SCOUT_ENV_FILE (mặc định ~/.config/sdscout/.env). Không bao giờ in giá trị ra màn hình.
import { readFileSync, writeFileSync, mkdirSync, existsSync, chmodSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

export function duongDanEnv() {
  return process.env.SCOUT_ENV_FILE || join(homedir(), '.config', 'sdscout', '.env');
}

export function phanTichEnv(noiDung) {
  const kq = {};
  for (const dong of noiDung.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(dong);
    if (m && !dong.trim().startsWith('#')) kq[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return kq;
}

const MAC_DINH = {
  SCOUT_DB_HOST: '127.0.0.1',
  SCOUT_DB_PORT: '55432',
  SCOUT_DB_NAME: 'sdscout',
  SCOUT_DB_ADMIN_USER: 'scout_admin'
};
// KHÔNG có SCOUT_TRANG_DAY_PASSWORD (mật khẩu kho do chủ tự đặt, X-3) và KHÔNG có SCOUT_TRANG_DINH_DANH_KEY: khoá băm định danh chỉ do `layKhoaDinhDanh` sinh, sau chốt "khoá mới mà kho có dữ liệu thì dừng" (F-14)
const BI_MAT = ['SCOUT_DB_ADMIN_PASSWORD', 'SCOUT_DB_WORKER_PASSWORD', 'SCOUT_HMAC_KEY'];

// Tạo file env nếu chưa có; có rồi thì chỉ bổ sung khoá còn thiếu. Trả về danh sách khoá đã thêm (không có giá trị).
export function taoEnvNeuThieu(file = duongDanEnv()) {
  const co = existsSync(file) ? phanTichEnv(readFileSync(file, 'utf8')) : {};
  const them = [];
  for (const [k, v] of Object.entries(MAC_DINH)) if (!(k in co)) them.push([k, v]);
  for (const k of BI_MAT) if (!(k in co)) them.push([k, randomBytes(24).toString('base64url')]);
  if (!them.length) return [];
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const dongMoi = them.map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
  if (existsSync(file)) appendFileSync(file, dongMoi);
  else writeFileSync(file, dongMoi, { mode: 0o600 });
  chmodSync(file, 0o600);
  return them.map(([k]) => k);
}

// Nạp vào process.env (không ghi đè biến đã có). Mật khẩu scout_admin CHỈ nạp khi admin=true (lệnh `scout db …`);
// các lệnh khác chỉ có thông tin của scout_worker.
// `trang` (T-070, 35 X-9): các biến SCOUT_TRANG_* CHỈ nạp cho `day-trang`, `xoa-lien-he`, `don`; lệnh khác (chay tim/soi, …) không có chúng.
export function napEnv({ tuSinh = false, admin = false, trang = false } = {}) {
  const file = duongDanEnv();
  if (tuSinh) taoEnvNeuThieu(file);
  if (existsSync(file)) {
    for (const [k, v] of Object.entries(phanTichEnv(readFileSync(file, 'utf8')))) {
      if (k === 'SCOUT_DB_ADMIN_PASSWORD' && !admin) continue;
      if (k.startsWith('SCOUT_TRANG_') && !trang) continue;
      if (!(k in process.env)) process.env[k] = v;
    }
  }
  for (const [k, v] of Object.entries(MAC_DINH)) if (!(k in process.env)) process.env[k] = v;
  return file;
}

// Khoá băm định danh cho trang (SCOUT_TRANG_DINH_DANH_KEY). Chưa có thì SINH ngẫu nhiên nhưng CHƯA ghi: trả { khoa, vuaSinh: true, luu }.
// Lệnh gọi phải DỪNG (không gọi luu) nếu kho đã có dữ liệu — băm khác khoá cũ nên thu hồi không khớp gì; chỉ khi an toàn mới gọi `luu()` (ghi file env quyền 600 + nạp process.env).
export function layKhoaDinhDanh(file = duongDanEnv()) {
  const ten = 'SCOUT_TRANG_DINH_DANH_KEY';
  if (process.env[ten]) return { khoa: process.env[ten], vuaSinh: false, luu() {} };
  const khoa = randomBytes(24).toString('base64url');
  return { khoa, vuaSinh: true, luu() {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    if (existsSync(file)) appendFileSync(file, `${ten}=${khoa}\n`); else writeFileSync(file, `${ten}=${khoa}\n`, { mode: 0o600 });
    chmodSync(file, 0o600);
    process.env[ten] = khoa;
  } };
}

// Gốc repo theo VỊ TRÍ FILE (không theo cwd): launchd và chạy tay ra cùng một hồ sơ Chrome (R33 "một phiên trình duyệt").
export const GOC_REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function thuMucDuLieu() {
  return resolve(GOC_REPO, process.env.SCOUT_DATA_DIR || 'data');
}

// Tạo thư mục (quyền 700) nếu chưa có; trả về đường dẫn.
export function dungThuMuc(...phan) {
  const d = join(thuMucDuLieu(), ...phan);
  mkdirSync(d, { recursive: true, mode: 0o700 });
  chmodSync(thuMucDuLieu(), 0o700);
  return d;
}

// Môi trường cho tiến trình con (Chrome): bỏ mọi biến SCOUT_* (mật khẩu DB, khoá HMAC) khỏi tay trình duyệt.
export function moiTruongSach() {
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('SCOUT_')));
}

export function canBiMat(ten) {
  const v = process.env[ten];
  if (!v) throw new Error(`Thiếu biến ${ten}. Chạy "scout db up" để tạo file ${duongDanEnv()} (hoặc đặt SCOUT_ENV_FILE).`);
  return v;
}

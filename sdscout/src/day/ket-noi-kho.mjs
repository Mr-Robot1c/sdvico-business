// Nối kho của trang (ADR 0005 D5): role `trang_day`, TLS kiểm chứng chỉ, một kết nối, giao dịch dài được.
// Bí mật chỉ đến từ biến môi trường `SCOUT_TRANG_*` (nạp từ file env ngoài repo); KHÔNG tự sinh mật khẩu (35 X-3), KHÔNG in giá trị nào.
import { readFileSync } from 'node:fs';
import pg from 'pg';

// Lỗi mà thông điệp do CHÍNH code này viết (không chứa dữ liệu hay bí mật) → in được nguyên văn.
export class LoiNghiepVu extends Error { constructor(msg, ma = 1) { super(msg); this.name = 'LoiNghiepVu'; this.maThoat = ma; } }

export const TEN_BIEN_BAT_BUOC = ['SCOUT_TRANG_DB_HOST', 'SCOUT_TRANG_DB_NAME', 'SCOUT_TRANG_DAY_PASSWORD'];
/** Pooler của Supabase (Supavisor): tên đăng nhập có dạng `<role>.<mã dự án>`, và không dựa vào tham số khởi động của phiên. */
export const laPoolerSupabase = (h) => /\.pooler\.supabase\.com$/i.test(h);
const VONG_LAP = new Set(['127.0.0.1', 'localhost', '::1']);

/** @returns cấu hình `pg`. Thiếu biến → ném LoiNghiepVu chỉ nêu TÊN biến (không bao giờ nêu giá trị). */
export function cauHinhKetNoiKho(env = process.env) {
  const thieu = TEN_BIEN_BAT_BUOC.filter((k) => !env[k]);
  if (thieu.length) throw new LoiNghiepVu(`Thiếu biến ${thieu.join(', ')} trong file env (SCOUT_ENV_FILE). Mật khẩu role trang_day do chủ tự đặt ở kho; lệnh không tự sinh.`);
  const port = env.SCOUT_TRANG_DB_PORT === undefined ? 5432 : Number(env.SCOUT_TRANG_DB_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new LoiNghiepVu('SCOUT_TRANG_DB_PORT không phải số cổng hợp lệ.');
  const host = env.SCOUT_TRANG_DB_HOST;
  // Tuỳ chọn (không phá cấu hình cũ): SCOUT_TRANG_DAY_USER = tên đăng nhập đầy đủ qua pooler (vd `trang_day.<mã dự án>`; mặc định `trang_day`);
  // SCOUT_TRANG_DB_CA_FILE = đường dẫn file PEM chứng chỉ gốc của máy chủ kho (Supabase dùng CA riêng). Vẫn kiểm chứng chỉ + tên máy chủ.
  const user = env.SCOUT_TRANG_DAY_USER || 'trang_day';
  if (!/^trang_day(\.[A-Za-z0-9_-]{1,64})?$/.test(user)) throw new LoiNghiepVu('SCOUT_TRANG_DAY_USER phải là `trang_day` hoặc `trang_day.<mã dự án>`.');
  let ca;
  if (env.SCOUT_TRANG_DB_CA_FILE) {
    try { ca = readFileSync(env.SCOUT_TRANG_DB_CA_FILE, 'utf8'); } catch { throw new LoiNghiepVu('Không đọc được file ở SCOUT_TRANG_DB_CA_FILE.'); }
    if (!ca.includes('BEGIN CERTIFICATE')) throw new LoiNghiepVu('File ở SCOUT_TRANG_DB_CA_FILE không phải chứng chỉ PEM.');
  }
  const cauHinh = {
    host, port, database: env.SCOUT_TRANG_DB_NAME, user, password: env.SCOUT_TRANG_DAY_PASSWORD,
    // Ra mạng: PHẢI TLS và kiểm chuỗi chứng chỉ + tên máy chủ. Chỉ máy chủ vòng lặp (Postgres dev ở ops/docker-compose.trang-dev.yml) được bỏ TLS.
    ssl: VONG_LAP.has(host) ? false : { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    max: 1, connectionTimeoutMillis: 15000
  };
  // Qua pooler Supabase: múi giờ và statement_timeout do ROLE đặt (web/kho/supabase-khoi-tao.sql), không gửi tham số khởi động.
  if (!laPoolerSupabase(host)) Object.assign(cauHinh, { statement_timeout: 60000, options: '-c timezone=Asia/Ho_Chi_Minh' });
  return cauHinh;
}

export function moKho(env = process.env) {
  const p = new pg.Pool(cauHinhKetNoiKho(env));
  p.on('error', () => {}); // lỗi kết nối rảnh không được làm sập tiến trình, và cũng không được in (có thể mang địa chỉ)
  return p;
}

/** Mô tả lỗi để IN: chỉ SQLSTATE + tên ràng buộc + tên bảng (35 §3.3 điểm 1). KHÔNG BAO GIỜ message / detail / where / tham số của lỗi Postgres. */
export function moTaLoi(e) {
  if (e instanceof LoiNghiepVu) return e.message;
  if (e && typeof e === 'object' && typeof e.code === 'string') {
    const phan = [`mã ${e.code}`];
    if (typeof e.constraint === 'string') phan.push(`ràng buộc ${e.constraint}`);
    if (typeof e.table === 'string') phan.push(`bảng ${e.table}`);
    return `lỗi kho (${phan.join(', ')})`;
  }
  return 'lỗi không rõ (không in thông điệp để không lộ dữ liệu)';
}

// R144: một chỗ dùng chung lúc khởi động lệnh `scout` — DB đã áp migration mới nhất của bản mã chưa. Chưa áp → dừng NGAY, trước khi mở Chrome / nối kho / đổi dòng / ghi nhật ký.
import { dsMigration } from './migrate.mjs';

const MIGRATION_CAP_QUYEN_DOC_SO = '0011';
const DAU_0010 = 'scout.thuong_hieu'; // bảng do migration 0010 tạo // migration cấp SELECT sổ migration cho scout_worker

/** Ném lỗi với đúng câu của R144. `db` có `.query`. */
export async function kiemDaApMigration(db, thuMuc) {
  const can = thuMuc ? dsMigration(thuMuc) : dsMigration();
  let rows;
  try {
    ({ rows } = await db.query('SELECT ten FROM public.scout_migrations'));
  } catch (e) {
    // Worker chỉ đọc được sổ migration từ migration 0011 (nó cấp quyền đọc): thiếu quyền = DB chưa áp tới 0011.
    // Không biết chính xác số cũ nhất còn thiếu, nên dò dấu của 0010 (bảng scout.thuong_hieu): có → thiếu đúng 0011; không → thiếu 0010 hoặc cũ hơn (câu báo không khẳng định sai số).
    if (e?.code === '42501') {
      const { rows: [r] } = await db.query(`SELECT to_regclass('${DAU_0010}') IS NOT NULL AS co`);
      throw new Error(r.co ? `DB chưa áp migration ${MIGRATION_CAP_QUYEN_DOC_SO} — chạy scout db migrate` : `DB chưa áp migration 0010 hoặc cũ hơn — chạy scout db migrate`);
    }
    throw e;
  }
  const da = new Set(rows.map((r) => r.ten));
  const thieu = can.filter((t) => !da.has(t));
  if (thieu.length) throw new Error(`DB chưa áp migration ${thieu[0].slice(0, 4)} — chạy scout db migrate`);
  const bietTruoc = new Set(can);
  if ([...da].some((t) => !bietTruoc.has(t))) throw new Error('DB mới hơn bản mã — cập nhật mã');
}

// Lệnh KHÔNG bị chặn: mọi `db …` (chính nó là cách áp / sao lưu), `dung-khan` (công tắc an toàn phải luôn bấm được), trợ giúp.
export const LENH_BO_KIEM_MIGRATION = new Set(['db', 'dung-khan', 'help', '--help', undefined]);

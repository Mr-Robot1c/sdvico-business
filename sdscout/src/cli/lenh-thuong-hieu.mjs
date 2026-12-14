// `scout thuong-hieu go-logo <mã doanh nghiệp>` (QD-041, 37 AC-269): gỡ bản sao logo của MỘT doanh nghiệp ở Mac mini.
// Các thứ khác của thông tin thương hiệu (tên, màu, địa chỉ logo dạng chữ) giữ nguyên. Logo trên trang mất ở lần đẩy / thu hồi kế tiếp
// (`thu_hoi.logo_con` không còn doanh nghiệp này). Chỉ in SỐ ĐẾM; không in tên doanh nghiệp.
import { moPool } from '../chung/db.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';

const CACH_DUNG = 'Dùng: scout thuong-hieu go-logo <mã doanh nghiệp>   (mã = cột "mã doanh nghiệp" của scout xem; gỡ bản sao logo ở Mac mini, lần đẩy sau gỡ ở trang)';

/** @returns số bản sao logo đã xoá (0 nếu doanh nghiệp không có bản sao hoặc không tồn tại). */
export async function goLogo(pool, doanhNghiepId) {
  const { rowCount } = await pool.query('DELETE FROM scout.logo WHERE ho_so_id IN (SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id = $1)', [doanhNghiepId]);
  if (rowCount) await ghiNhatKy(pool, { agent: 'cli', loai: 'go_logo', noiDung: `chủ gỡ bản sao logo của doanh nghiệp ${doanhNghiepId} (${rowCount} bản)` });
  return rowCount;
}

export async function lenhThuongHieu({ vitri }) {
  const [viec, ma] = vitri;
  const id = Number(ma);
  if (viec !== 'go-logo' || !Number.isSafeInteger(id) || id < 1 || vitri.length !== 2) { console.error(CACH_DUNG); process.exitCode = 2; return; }
  const pool = moPool('worker');
  try {
    const n = await goLogo(pool, id);
    console.log(n ? `Đã gỡ ${n} bản sao logo của doanh nghiệp ${id} ở Mac mini. Chạy "scout day-trang <lượt>" (hoặc --thu-hoi) để gỡ ở trang.` : `Doanh nghiệp ${id} không có bản sao logo ở Mac mini. Không đổi gì.`);
  } finally { await pool.end(); }
}

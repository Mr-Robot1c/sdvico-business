// Đếm công ty Đã duyệt sẽ mất và câu nhắc thu hồi (ADR 0005 D11; 35 P-60 e, P-67). `trang_day` KHÔNG đọc được bảng duyệt (P-70, X-2):
// chỉ có hai hàm hẹp `SECURITY DEFINER` ở kho, mỗi hàm trả MỘT số nguyên. Mac mini chỉ biết con số, không biết công ty nào.
// Không in gì ở đây: hàm trả chữ / số, lệnh gọi quyết định in (và chỉ in số, không in định danh, mã công ty, tên).

/** P-60 e: câu CỐ ĐỊNH `scout xoa-lien-he` in sau khi thu hồi xong (lệnh không biết tình trạng duyệt nên không nói "có" hay "không"). */
export const CAU_NHAC_THU_HOI = 'Nếu công ty này đã được duyệt, báo sếp gỡ ở hệ thống của sếp trong 72 giờ.';

/** Số công ty Đã duyệt (không tính mẫu) mà MỌI bản chụp sẽ hết hạn trong `ngay` ngày tới, với hạn lưu `thang` tháng (`scout don --thu`, P-67). */
export async function demDaDuyetSapMat(pool, { thang, ngay = 30 }) {
  const { rows: [r] } = await pool.query('SELECT trang.dem_da_duyet_sap_mat($1::int, $2::int) AS n', [thang, ngay]);
  return Number(r.n);
}

/** Số công ty Đã duyệt chỉ còn ở lượt `ma` (gỡ lượt đó là mất hồ sơ của chúng) — cho `day-trang --go-luot`. */
export async function demDaDuyetChiOLuot(pool, ma, mau = false) {
  const { rows: [r] } = await pool.query('SELECT trang.dem_da_duyet_chi_o_luot($1::bigint, $2::boolean) AS n', [ma, mau]);
  return Number(r.n);
}

/** Câu in cho người chạy lệnh; chỉ có số. */
export const cauDaDuyetSeMat = (n, hanhDong) => (n > 0 ? `CẢNH BÁO: ${hanhDong} sẽ làm mất hồ sơ của ${n} công ty Đã duyệt (kèm ô sửa tay, nhật ký, logo). Báo sếp trước nếu cần.` : `Không có công ty Đã duyệt nào bị mất do ${hanhDong}.`);

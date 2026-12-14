// R68 / L4: cờ "không liên hệ" của MỘT cơ sở lan ra cả doanh nghiệp. Đặt ở một chỗ để gom, xoá theo yêu cầu và quét lại cùng dùng.
// Đã loại = ẩn kèm lý do, KHÔNG xoá bản ghi (R48). db: pool hoặc client trong giao dịch. ids = null → mọi doanh nghiệp.
export async function lanCoKhongLienHe(db, doanhNghiepIds = null) {
  const { rows } = await db.query(
    `UPDATE scout.doanh_nghiep d SET trang_thai = 'Đã loại', ly_do_loai = 'L4', cap_nhat_luc = now()
      WHERE d.trang_thai <> 'Đã loại'
        AND EXISTS (SELECT 1 FROM scout.co_so c WHERE c.doanh_nghiep_id = d.id AND c.co_khong_lien_he)
        AND ($1::bigint[] IS NULL OR d.id = ANY($1::bigint[]))
      RETURNING d.id`, [doanhNghiepIds]);
  return rows.map((r) => r.id);
}

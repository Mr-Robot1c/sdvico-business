-- 0005 (additive): dừng thích ứng theo lợi suất (T-010). Không đổi/xoá dữ liệu có sẵn.
--  o_tim.so_moi_ca_luot: số cơ sở (không bị loại) MỚI so với cả lượt mà truy vấn của ô tìm thêm được.
--  o_tim.trang_thai thêm 'bo_qua_loi_suat': ô không quét vì từ khoá/tầng đã hết lợi suất hoặc ô cha ít cơ sở mới.
--  luot_tim.ly_do_dung ('quet_het' | 'loi_suat') + so_o_bo_qua: lượt Hoàn tất vì đâu và bỏ qua bao nhiêu ô.
ALTER TABLE scout.o_tim DROP CONSTRAINT IF EXISTS o_tim_trang_thai_check;
ALTER TABLE scout.o_tim ADD CONSTRAINT o_tim_trang_thai_check
  CHECK (trang_thai IN ('cho', 'xong', 'da_chia', 'xong_bao_hoa_toi_da', 'loi', 'bo_qua_loi_suat'));
ALTER TABLE scout.o_tim ADD COLUMN IF NOT EXISTS so_moi_ca_luot integer;
ALTER TABLE scout.luot_tim ADD COLUMN IF NOT EXISTS ly_do_dung text CHECK (ly_do_dung IN ('quet_het', 'loi_suat'));
ALTER TABLE scout.luot_tim ADD COLUMN IF NOT EXISTS so_o_bo_qua integer;

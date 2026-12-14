-- Lùi 0005: ô 'bo_qua_loi_suat' trở lại 'cho' (quét như trước), bỏ cột, trả CHECK cũ.
UPDATE scout.o_tim SET trang_thai = 'cho' WHERE trang_thai = 'bo_qua_loi_suat';
ALTER TABLE scout.luot_tim DROP COLUMN IF EXISTS so_o_bo_qua, DROP COLUMN IF EXISTS ly_do_dung;
ALTER TABLE scout.o_tim DROP COLUMN IF EXISTS so_moi_ca_luot;
ALTER TABLE scout.o_tim DROP CONSTRAINT IF EXISTS o_tim_trang_thai_check;
ALTER TABLE scout.o_tim ADD CONSTRAINT o_tim_trang_thai_check
  CHECK (trang_thai IN ('cho', 'xong', 'da_chia', 'xong_bao_hoa_toi_da', 'loi'));

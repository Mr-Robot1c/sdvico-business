-- Lùi 0007: MẤT sổ lần chạy; lượt scout (nếu có) thành lượt thường (cột bo_cham, muc_tieu_phut, pham_vi bị bỏ).
DROP TRIGGER IF EXISTS phieu_danh_gia_khong_cho_luot_scout ON scout.phieu_danh_gia;
DROP FUNCTION IF EXISTS scout.chan_phieu_cho_luot_scout();
DROP TABLE IF EXISTS scout.lan_chay;
ALTER TABLE scout.co_so_luot DROP COLUMN IF EXISTS phan_khuc;
ALTER TABLE scout.o_tim DROP COLUMN IF EXISTS phan_khuc;
ALTER TABLE scout.luot_tim DROP COLUMN IF EXISTS pham_vi, DROP COLUMN IF EXISTS muc_tieu_phut, DROP COLUMN IF EXISTS bo_cham;

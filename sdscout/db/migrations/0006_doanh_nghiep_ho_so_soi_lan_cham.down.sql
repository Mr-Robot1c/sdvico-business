-- Lùi 0006: MẤT dữ liệu doanh nghiệp, hồ sơ soi, kết luận, lần chấm (bảng mới của F-002). Bảng F-001 giữ nguyên.
DROP FUNCTION IF EXISTS scout.don_ho_so_soi_qua_han(integer);
DROP VIEW IF EXISTS scout.v_bang_scout;
DROP VIEW IF EXISTS scout.v_lien_he_soan_tin;
ALTER TABLE scout.lien_he DROP COLUMN IF EXISTS chi_nguoi_goi;
DROP TABLE IF EXISTS scout.lan_cham;
DROP TABLE IF EXISTS scout.ket_luan;
DROP TABLE IF EXISTS scout.ho_so_soi;
DROP TABLE IF EXISTS scout.ten_mien_nghi;
DROP INDEX IF EXISTS scout.co_so_theo_doanh_nghiep;
ALTER TABLE scout.co_so DROP COLUMN IF EXISTS doanh_nghiep_id;
DROP TABLE IF EXISTS scout.doanh_nghiep;

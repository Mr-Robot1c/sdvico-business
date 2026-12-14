-- 0008 (DESTRUCTIVE, QD-030, F-002 T-031): gỡ bộ chấm cũ F-001 (thang K1–K7 60/40, điểm cơ hội, nhóm ưu tiên).
-- Bảng scout.phieu_danh_gia + view scout.v_bang_xep_hang + trigger chặn của 0007 không còn đường ghi / đọc nào trong code (bảng scout là v_bang_scout).
-- Dữ liệu bảng đã được chủ cho xoá (QD-030: sao lưu rồi TRUNCATE). KHÔNG áp lên DB thật khi chủ chưa duyệt.
-- Lượt mới mặc định là lượt scout (bo_cham = 'scout'); giá trị 'co_hoi' còn hợp lệ để đọc lượt cũ.
DROP TRIGGER IF EXISTS phieu_danh_gia_khong_cho_luot_scout ON scout.phieu_danh_gia;
DROP FUNCTION IF EXISTS scout.chan_phieu_cho_luot_scout();
DROP VIEW IF EXISTS scout.v_bang_xep_hang;
DROP TABLE IF EXISTS scout.phieu_danh_gia;
ALTER TABLE scout.luot_tim ALTER COLUMN bo_cham SET DEFAULT 'scout';

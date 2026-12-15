-- Lùi 0011: MẤT mục tiêu kết quả, lúc chốt, cờ "thẻ có số điện thoại" và từ khoá đầu tiên của cơ sở.
-- Lượt đang "Chốt sớm" về "Đang chạy" (KHÔNG về "Hoàn tất": nó chưa đầy đủ) và lý do dừng mới bị xoá để CHECK cũ nhận lại được.
ALTER TABLE scout.co_so_luot DROP COLUMN IF EXISTS tu_khoa;
ALTER TABLE scout.co_so DROP COLUMN IF EXISTS co_sdt_the;
ALTER TABLE scout.luot_tim DROP CONSTRAINT IF EXISTS luot_tim_chot_som_khop_ly_do;
ALTER TABLE scout.luot_tim DROP CONSTRAINT IF EXISTS luot_tim_muc_tieu_di_cung;
UPDATE scout.luot_tim SET trang_thai = 'Đang chạy' WHERE trang_thai = 'Chốt sớm';
UPDATE scout.luot_tim SET ly_do_dung = NULL WHERE ly_do_dung IN ('du_muc_tieu', 'chu_chot');
ALTER TABLE scout.luot_tim DROP COLUMN IF EXISTS chot_so_dat, DROP COLUMN IF EXISTS chot_luc, DROP COLUMN IF EXISTS muc_tieu_diem, DROP COLUMN IF EXISTS muc_tieu_so;
ALTER TABLE scout.luot_tim DROP CONSTRAINT IF EXISTS luot_tim_ly_do_dung_check;
ALTER TABLE scout.luot_tim ADD CONSTRAINT luot_tim_ly_do_dung_check CHECK (ly_do_dung IN ('quet_het', 'loi_suat'));
ALTER TABLE scout.luot_tim DROP CONSTRAINT IF EXISTS luot_tim_trang_thai_check;
ALTER TABLE scout.luot_tim ADD CONSTRAINT luot_tim_trang_thai_check CHECK (trang_thai IN ('Đang chạy', 'Bị chặn', 'Vượt trần', 'Hoàn tất'));
REVOKE SELECT ON public.scout_migrations FROM scout_worker;

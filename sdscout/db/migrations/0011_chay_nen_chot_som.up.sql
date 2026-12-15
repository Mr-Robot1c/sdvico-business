-- 0011 (YELLOW, F-002 R112–R117, spec 32 §6.8; CHƯA áp DB thật — chủ duyệt rồi mới `scout db migrate`): chạy nền + chốt sớm theo mục tiêu kết quả.
-- Chỉ THÊM cột nullable / nới CHECK; không đổi hay xoá dữ liệu có sẵn (lượt đang "Hoàn tất" với ly_do_dung trống vẫn hợp lệ).
--  luot_tim.trang_thai thêm 'Chốt sớm'; luot_tim.ly_do_dung thêm 'du_muc_tieu', 'chu_chot' (R115).
--  Luật đặt ở DB (CLAUDE.md quy tắc 8): 'Chốt sớm' CHỈ đi với một trong hai lý do mới; 'Hoàn tất' KHÔNG đi với lý do nào trong hai.
--  luot_tim.muc_tieu_so / muc_tieu_diem: mục tiêu kết quả của lượt (R114); NULL cả hai = không mục tiêu, chạy tới đầy đủ. Điểm là bội của 2,5 như lan_cham.diem_scout.
--  luot_tim.chot_luc / chot_so_dat: lúc ngừng việc trên Maps (đủ mục tiêu hoặc chủ chốt) và số doanh nghiệp đạt mục tiêu lúc đó — để nhãn "chốt sớm" nói đúng lúc và số.
--  co_so.co_sdt_the: thẻ danh sách có hiện số điện thoại hay không (R112). CHỈ cờ, KHÔNG lưu số (AC-278); NULL = chưa ghi (cơ sở lưu trước 0011) → xếp như bậc B.
--  co_so_luot.tu_khoa: từ khoá ĐẦU TIÊN tìm thấy cơ sở trong lượt (R119); NULL = lượt cũ chưa ghi.
ALTER TABLE scout.luot_tim DROP CONSTRAINT IF EXISTS luot_tim_trang_thai_check;
ALTER TABLE scout.luot_tim ADD CONSTRAINT luot_tim_trang_thai_check CHECK (trang_thai IN ('Đang chạy', 'Bị chặn', 'Vượt trần', 'Hoàn tất', 'Chốt sớm'));
ALTER TABLE scout.luot_tim DROP CONSTRAINT IF EXISTS luot_tim_ly_do_dung_check;
ALTER TABLE scout.luot_tim ADD CONSTRAINT luot_tim_ly_do_dung_check CHECK (ly_do_dung IN ('quet_het', 'loi_suat', 'du_muc_tieu', 'chu_chot'));
ALTER TABLE scout.luot_tim
  ADD COLUMN muc_tieu_so   integer CHECK (muc_tieu_so IS NULL OR muc_tieu_so >= 1),
  ADD COLUMN muc_tieu_diem numeric(4,1) CHECK (muc_tieu_diem IS NULL OR (muc_tieu_diem BETWEEN 0 AND 100 AND mod(muc_tieu_diem, 2.5) = 0)),
  ADD COLUMN chot_luc      timestamptz,
  ADD COLUMN chot_so_dat   integer CHECK (chot_so_dat IS NULL OR chot_so_dat >= 0);
ALTER TABLE scout.luot_tim ADD CONSTRAINT luot_tim_muc_tieu_di_cung CHECK ((muc_tieu_so IS NULL) = (muc_tieu_diem IS NULL));
ALTER TABLE scout.luot_tim ADD CONSTRAINT luot_tim_chot_som_khop_ly_do CHECK (
  (trang_thai <> 'Chốt sớm' OR COALESCE(ly_do_dung, '') IN ('du_muc_tieu', 'chu_chot'))
  AND (trang_thai <> 'Hoàn tất' OR COALESCE(ly_do_dung, '') NOT IN ('du_muc_tieu', 'chu_chot')));
ALTER TABLE scout.co_so ADD COLUMN co_sdt_the boolean;
ALTER TABLE scout.co_so_luot ADD COLUMN tu_khoa text;
-- Quyền: GRANT SELECT, INSERT, UPDATE ở 0001 là cấp bảng, cột mới thừa hưởng; không cần GRANT thêm.
-- Kiểm "DB đã áp migration mới nhất chưa" lúc khởi động lệnh `scout` (worker chỉ ĐỌC sổ migration, không ghi).
GRANT SELECT ON public.scout_migrations TO scout_worker;

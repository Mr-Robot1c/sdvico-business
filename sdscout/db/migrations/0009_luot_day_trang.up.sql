-- 0009 (F-003 / ADR 0005 D5, T-070): nhớ lượt scout nào đã được đẩy lên trang theo dõi, lúc nào, bản rút gọn hay đầy đủ.
-- Chỉ THÊM bảng; không đổi bảng cũ. Không chứa liên hệ hay tên: chỉ mã lượt, thời điểm, cờ, số dòng.
CREATE TABLE scout.luot_day_trang (
  luot_id   bigint PRIMARY KEY REFERENCES scout.luot_tim (id),
  day_luc   timestamptz NOT NULL DEFAULT now(),   -- lần đẩy gần nhất (đẩy lại thay bản chụp thì cập nhật dòng này)
  day_du    boolean NOT NULL,                     -- lần đẩy gần nhất có liên hệ + W9 không
  so_dong   integer NOT NULL CHECK (so_dong >= 0)
);
GRANT SELECT, INSERT, UPDATE ON scout.luot_day_trang TO scout_worker;

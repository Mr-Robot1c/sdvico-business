-- 0007 (additive, F-002 / ADR 0004 D3, D7b): lượt scout (bộ chấm, thời gian MỤC TIÊU, phạm vi), sổ lần chạy, phân khúc của ô và của cơ sở.
-- Không thêm trạng thái lượt: vượt mục tiêu chỉ là ghi nhận (R69, §6.8). Cột thêm đều nullable hoặc có DEFAULT.
ALTER TABLE scout.luot_tim
  ADD COLUMN bo_cham      text NOT NULL DEFAULT 'co_hoi' CHECK (bo_cham IN ('co_hoi', 'scout')),
  ADD COLUMN muc_tieu_phut integer CHECK (muc_tieu_phut IS NULL OR muc_tieu_phut > 0),   -- chỉ để báo cáo (QD-027), KHÔNG phải hạn dừng
  ADD COLUMN pham_vi      jsonb;
ALTER TABLE scout.o_tim ADD COLUMN phan_khuc text;
ALTER TABLE scout.co_so_luot ADD COLUMN phan_khuc text;

-- Mỗi lần chạy của mỗi agent trên một lượt → thời gian chạy thực tế = tổng các khoảng (AC-186). Không dùng nhat_ky vì nhật ký bị dọn sau 90 ngày.
CREATE TABLE scout.lan_chay (
  id            bigserial PRIMARY KEY,
  luot_id       bigint NOT NULL REFERENCES scout.luot_tim (id),
  agent         text NOT NULL CHECK (agent IN ('tim', 'soi')),
  bat_dau_luc   timestamptz NOT NULL DEFAULT now(),
  ket_thuc_luc  timestamptz,
  ly_do_dung    text,
  CONSTRAINT lan_chay_khoang_hop_le CHECK (ket_thuc_luc IS NULL OR ket_thuc_luc >= bat_dau_luc)
);
CREATE INDEX lan_chay_theo_luot ON scout.lan_chay (luot_id, bat_dau_luc);

-- R62 / AC-168 ở ràng buộc DB: lượt scout không có phiếu đánh giá K1–K7 (điểm cơ hội, nhóm ưu tiên là của lượt F-001).
CREATE FUNCTION scout.chan_phieu_cho_luot_scout() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM scout.luot_tim WHERE id = NEW.luot_id AND bo_cham = 'scout') THEN
    RAISE EXCEPTION 'luot % la luot scout (bo_cham = scout): khong ghi phieu danh gia K1-K7 / diem co hoi (R62)', NEW.luot_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER phieu_danh_gia_khong_cho_luot_scout BEFORE INSERT ON scout.phieu_danh_gia
  FOR EACH ROW EXECUTE FUNCTION scout.chan_phieu_cho_luot_scout();

GRANT SELECT, INSERT, UPDATE ON scout.lan_chay TO scout_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA scout TO scout_worker;

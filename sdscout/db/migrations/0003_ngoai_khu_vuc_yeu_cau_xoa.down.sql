DROP VIEW IF EXISTS scout.v_luot_dem;
DROP TABLE IF EXISTS scout.yeu_cau_xoa;
ALTER TABLE scout.luot_ngoai_khu_vuc DROP COLUMN IF EXISTS ly_do;
ALTER TABLE scout.luot_tim ADD COLUMN IF NOT EXISTS so_chua_ro_khu_vuc integer NOT NULL DEFAULT 0;

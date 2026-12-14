-- 0003: R36 (đếm "ngoài khu vực" + "chưa rõ khu vực" chỉ bằng mã địa điểm + lý do), NV10 (sổ yêu cầu xoá, AC-59/63), view số đếm lượt.
ALTER TABLE scout.luot_ngoai_khu_vuc
  ADD COLUMN ly_do text NOT NULL DEFAULT 'ngoai_da_giac' CHECK (ly_do IN ('ngoai_da_giac', 'chua_ro_toa_do'));
ALTER TABLE scout.luot_ngoai_khu_vuc ALTER COLUMN ly_do DROP DEFAULT;
ALTER TABLE scout.luot_tim DROP COLUMN so_chua_ro_khu_vuc;   -- thay bằng dòng ly_do = 'chua_ro_toa_do' (đếm không trùng)

-- Sổ yêu cầu xoá: chỉ thời điểm + số đếm, KHÔNG lưu SĐT/email (dấu băm nằm ở dau_bam_xoa).
CREATE TABLE scout.yeu_cau_xoa (
  id                   bigserial PRIMARY KEY,
  nhan_luc             timestamptz NOT NULL,
  xong_luc             timestamptz,
  so_co_so             integer NOT NULL DEFAULT 0,
  so_lien_he_da_xoa    integer NOT NULL DEFAULT 0,
  so_file_xuat_da_xoa  integer NOT NULL DEFAULT 0
);

CREATE VIEW scout.v_luot_dem AS
SELECT l.id AS luot_id, l.nganh, l.khu_vuc, l.trang_thai,
  (SELECT count(*) FROM scout.co_so_luot x WHERE x.luot_id = l.id)::int AS so_tim_thay,
  (SELECT count(*) FROM scout.co_so_luot x WHERE x.luot_id = l.id AND x.la_moi)::int AS so_moi,
  (SELECT count(*) FROM scout.co_so_luot x JOIN scout.co_so c ON c.id = x.co_so_id WHERE x.luot_id = l.id AND c.trang_thai = 'Đã loại')::int AS so_da_loai,
  (SELECT count(*) FROM scout.luot_ngoai_khu_vuc n WHERE n.luot_id = l.id AND n.ly_do = 'ngoai_da_giac')::int AS so_ngoai_khu_vuc,
  (SELECT count(*) FROM scout.luot_ngoai_khu_vuc n WHERE n.luot_id = l.id AND n.ly_do = 'chua_ro_toa_do')::int AS so_chua_ro_khu_vuc
FROM scout.luot_tim l;

GRANT SELECT, INSERT, UPDATE ON scout.yeu_cau_xoa TO scout_worker;
GRANT SELECT ON scout.v_luot_dem TO scout_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA scout TO scout_worker;

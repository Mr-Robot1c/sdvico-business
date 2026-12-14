-- 0004 (additive): Agent 2. Kết luận bước AI, đầu vào AI đã dùng (R35), nguồn Facebook,
-- và view bảng xếp hạng thêm cờ không liên hệ + ghi chú (AC-64).
ALTER TABLE scout.phieu_danh_gia
  ADD COLUMN ket_luan_ai      text NOT NULL DEFAULT 'khong_ap_dung' CHECK (ket_luan_ai IN ('da_do', 'chua_do_duoc', 'khong_ap_dung')),
  ADD COLUMN ai_dau_vao_ky_tu integer NOT NULL DEFAULT 0 CHECK (ai_dau_vao_ky_tu >= 0),
  ADD COLUMN nguon_facebook   text NOT NULL DEFAULT 'khong_co' CHECK (nguon_facebook IN ('da_doc', 'chua_kiem_duoc', 'khong_co'));

CREATE OR REPLACE VIEW scout.v_bang_xep_hang AS
WITH moi AS (
  SELECT DISTINCT ON (co_so_id, luot_id) * FROM scout.phieu_danh_gia ORDER BY co_so_id, luot_id, lan_danh_gia DESC
), lh AS (
  SELECT co_so_id,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'sdt' AND dung_duoc)      AS sdt,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'email' AND dung_duoc)    AS email,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'zalo' AND dung_duoc)     AS zalo,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'facebook' AND dung_duoc) AS facebook,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'sdt' AND dung_duoc AND loai_lien_he = 'co_so')   AS sdt_rg,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'email' AND dung_duoc AND loai_lien_he = 'co_so') AS email_rg,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'zalo' AND dung_duoc AND loai_lien_he = 'co_so')  AS zalo_rg
  FROM scout.lien_he GROUP BY co_so_id
)
SELECT row_number() OVER (PARTITION BY m.luot_id
                          ORDER BY m.diem_co_hoi DESC, c.so_danh_gia DESC NULLS LAST, c.ten) AS hang,
       m.luot_id, c.id AS co_so_id, c.ten, c.dia_chi, c.trang_thai,
       m.diem_co_hoi, m.lop_2, m.lop_3, m.phan_thieu_web, m.diem_so_hoa, m.phan_suc_song, m.diem_quy_mo,
       m.nhom_uu_tien, m.k1, m.k2, m.k3, m.k4, m.k5, m.k6, m.k7,
       m.muc_so_hoa, m.dau_hieu_so_hoa, m.bac_quy_mo, m.dau_hieu_quy_mo, m.viec_lam_duoc,
       c.diem_sao, c.so_danh_gia, c.web_url,
       lh.sdt, lh.email, lh.zalo, lh.facebook, lh.sdt_rg, lh.email_rg, lh.zalo_rg, c.link_maps,
       c.co_khong_lien_he, m.ghi_chu, m.nguon_facebook, m.ket_luan_ai
FROM moi m
JOIN scout.co_so c ON c.id = m.co_so_id
LEFT JOIN lh ON lh.co_so_id = c.id
WHERE c.trang_thai <> 'Đã loại';
GRANT SELECT ON scout.v_bang_xep_hang TO scout_worker;

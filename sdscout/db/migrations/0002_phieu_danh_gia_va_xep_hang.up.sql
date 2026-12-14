-- 0002: phiếu đánh giá (Agent 2 ghi sau) + view bảng xếp hạng, dựng sẵn để Agent 2 không phải đổi schema (ADR 0001, 0003).
CREATE TABLE scout.phieu_danh_gia (
  id                bigserial PRIMARY KEY,
  co_so_id          bigint NOT NULL REFERENCES scout.co_so (id),
  luot_id           bigint NOT NULL REFERENCES scout.luot_tim (id),
  lan_danh_gia      integer NOT NULL DEFAULT 1,
  danh_gia_luc      timestamptz NOT NULL DEFAULT now(),
  -- K1–K7 (§6.3): 'dat' | 'khong_dat' | 'khong_ap_dung' | 'chua_do_duoc' | 'co' | 'khong' | 'khong_truy_cap_duoc'
  k1                text NOT NULL,
  k2                text,
  so_lan_thu_k2     integer NOT NULL DEFAULT 1,
  k2_giay           numeric(5,1),
  k3                text,
  k4                text,
  k5                text,
  k6                text,
  k6_giay           numeric(5,1),
  k7                text,
  phan_thieu_web    smallint NOT NULL CHECK (phan_thieu_web BETWEEN 0 AND 40),
  muc_so_hoa        text NOT NULL CHECK (muc_so_hoa IN ('đã số hoá', 'không thấy dấu hiệu công khai', 'chưa kiểm được')),
  diem_so_hoa       smallint NOT NULL CHECK (diem_so_hoa BETWEEN 0 AND 20),
  dau_hieu_so_hoa   jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{phan_mem, url, trich}]
  trang_da_mo       jsonb NOT NULL DEFAULT '[]'::jsonb,
  so_chi_nhanh      integer,                              -- NULL = không rõ
  so_nhan_su        integer,
  co_muc_khach_hang boolean,
  so_khach_cong_bo  integer,
  dau_hieu_quy_mo   jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{loai, gia_tri, url, trich}]
  bac_quy_mo        text NOT NULL CHECK (bac_quy_mo IN ('lớn', 'vừa', 'nhỏ', 'không rõ')),
  phan_suc_song     smallint NOT NULL CHECK (phan_suc_song BETWEEN 0 AND 20),
  diem_quy_mo       smallint NOT NULL CHECK (diem_quy_mo BETWEEN 0 AND 20),
  lop_1             smallint,                             -- GĐ2: NULL, không cộng điểm
  lop_2             smallint NOT NULL CHECK (lop_2 BETWEEN 0 AND 60),
  lop_3             smallint NOT NULL CHECK (lop_3 BETWEEN 0 AND 40),
  diem_co_hoi       smallint NOT NULL CHECK (diem_co_hoi BETWEEN 0 AND 100),
  nhom_uu_tien      text NOT NULL CHECK (nhom_uu_tien IN ('cao', 'vừa', 'thấp')),
  viec_lam_duoc     jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{viec, tro_toi}]
  anh_may_tinh      text,
  anh_dien_thoai    text,
  anh_chup_luc      timestamptz,
  ghi_chu           text,
  CONSTRAINT phieu_duy_nhat UNIQUE (co_so_id, luot_id, lan_danh_gia)
);
CREATE INDEX phieu_theo_luot ON scout.phieu_danh_gia (luot_id, diem_co_hoi DESC);

-- Bảng xếp hạng (R18): điểm cơ hội giảm dần; đồng điểm -> nhiều đánh giá hơn; vẫn đồng -> tên A–Z; không gồm Đã loại.
CREATE VIEW scout.v_bang_xep_hang AS
WITH moi AS (
  SELECT DISTINCT ON (co_so_id, luot_id) * FROM scout.phieu_danh_gia ORDER BY co_so_id, luot_id, lan_danh_gia DESC
), lh AS (
  SELECT co_so_id,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'sdt' AND dung_duoc)      AS sdt,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'email' AND dung_duoc)    AS email,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'zalo' AND dung_duoc)     AS zalo,
         string_agg(gia_tri, ' | ') FILTER (WHERE loai = 'facebook' AND dung_duoc) AS facebook,
         -- bản rút gọn (R28): chỉ liên hệ loại "cơ sở"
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
       lh.sdt, lh.email, lh.zalo, lh.facebook, lh.sdt_rg, lh.email_rg, lh.zalo_rg, c.link_maps
FROM moi m
JOIN scout.co_so c ON c.id = m.co_so_id
LEFT JOIN lh ON lh.co_so_id = c.id
WHERE c.trang_thai <> 'Đã loại';

GRANT SELECT, INSERT, UPDATE ON scout.phieu_danh_gia TO scout_worker;
GRANT SELECT ON scout.v_bang_xep_hang TO scout_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA scout TO scout_worker;

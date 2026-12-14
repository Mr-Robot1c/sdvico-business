-- 0010 (F-003, ADR 0005 D12, spec 37): thông tin thương hiệu của doanh nghiệp, thu lúc soi web. CHỈ THÊM bảng; không đụng bảng cũ.
-- Không dùng scout.ket_luan: view v_bang_scout đếm mọi dòng ket_luan vào tỉ lệ suy luận (37 R110). Hai bảng này theo hồ sơ soi, mất theo cascade khi hồ sơ soi bị dọn.
CREATE TABLE scout.thuong_hieu (
  ho_so_id     bigint NOT NULL REFERENCES scout.ho_so_soi (id) ON DELETE CASCADE,
  thu          text NOT NULL CHECK (thu IN ('ten_hien_thi', 'logo', 'mau_chu_dao', 'mau_phu', 'mo_ta_ngan', 'dia_chi_web')),
  gia_tri      text CHECK (char_length(gia_tri) BETWEEN 1 AND 500),
  ca_vang      text CHECK (ca_vang IN ('không có web', 'không rõ', 'chưa thu')),
  muc_chung_cu text CHECK (muc_chung_cu IN ('thấy trực tiếp', 'suy luận')),
  nguon_so     smallint CHECK (nguon_so BETWEEN 1 AND 3),
  link         text CHECK (char_length(link) <= 500 AND link ~ '^https?://[^?#[:space:]]+$'),
  ngay_xem     date,
  PRIMARY KEY (ho_so_id, thu),
  CONSTRAINT thuong_hieu_gia_tri_hoac_ca_vang CHECK ((gia_tri IS NULL) <> (ca_vang IS NULL)),
  CONSTRAINT thuong_hieu_co_nguon CHECK (gia_tri IS NULL OR (muc_chung_cu IS NOT NULL AND link IS NOT NULL AND ngay_xem IS NOT NULL)),
  CONSTRAINT thuong_hieu_khuon_mau CHECK (thu NOT IN ('mau_chu_dao', 'mau_phu') OR gia_tri IS NULL OR gia_tri ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT thuong_hieu_khuon_url CHECK (thu NOT IN ('logo', 'dia_chi_web') OR gia_tri IS NULL OR gia_tri ~ '^https?://[^[:space:]]+$'),
  CONSTRAINT thuong_hieu_khuon_chu CHECK (thu NOT IN ('ten_hien_thi', 'mo_ta_ngan') OR gia_tri IS NULL OR char_length(gia_tri) <= 200)
);
-- Bản sao logo (QD-041): bytes nằm TRONG DB, không trên đĩa (P-64) nên xoá theo khoá ngoại và đi cùng pg_dump.
CREATE TABLE scout.logo (
  ho_so_id bigint PRIMARY KEY REFERENCES scout.ho_so_soi (id) ON DELETE CASCADE,
  loai     text NOT NULL CHECK (loai IN ('png', 'jpeg', 'webp')),
  rong     integer NOT NULL CHECK (rong BETWEEN 1 AND 2000),
  cao      integer NOT NULL CHECK (cao BETWEEN 1 AND 2000),
  du_lieu  bytea NOT NULL CHECK (octet_length(du_lieu) BETWEEN 1 AND 102400)
);
-- DELETE để soi lại thay trọn bộ cũ và để xoá theo yêu cầu (37 AC-262).
GRANT SELECT, INSERT, UPDATE, DELETE ON scout.thuong_hieu, scout.logo TO scout_worker;

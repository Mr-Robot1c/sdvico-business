-- 0001: schema scout, role worker, bảng của Agent 1 (ADR 0001 mục "Bảng trong schema scout").
-- Luật chống trùng / không xoá / email có nguồn nằm ở ràng buộc DB, không vá ở caller.
CREATE SCHEMA IF NOT EXISTS scout;

-- Role chạy hằng ngày. NOLOGIN ở đây; `scout db migrate` bật LOGIN + đặt mật khẩu từ file env (không có bí mật trong SQL).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scout_worker') THEN
    CREATE ROLE scout_worker NOLOGIN;
  END IF;
END $$;

-- Công tắc dừng khẩn: đúng một dòng.
CREATE TABLE scout.cau_hinh_chay (
  id           smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  dung_khan    boolean NOT NULL DEFAULT false,
  ghi_chu      text,
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
INSERT INTO scout.cau_hinh_chay (id) VALUES (1);

CREATE TABLE scout.luot_tim (
  id                bigserial PRIMARY KEY,
  nganh             text NOT NULL,
  khu_vuc           text NOT NULL,
  tu_khoa           jsonb NOT NULL,          -- bản chụp từ khoá lúc mở lượt (AC-4)
  trang_thai        text NOT NULL DEFAULT 'Đang chạy'
                    CHECK (trang_thai IN ('Đang chạy', 'Bị chặn', 'Vượt trần', 'Hoàn tất')),
  ngay_mo           date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date),
  mo_luc            timestamptz NOT NULL DEFAULT now(),
  bi_chan_luc       timestamptz,
  ly_do_chan        text,
  hoan_tat_luc      timestamptz,
  so_chua_ro_khu_vuc integer NOT NULL DEFAULT 0,   -- kết quả không đọc được toạ độ (R36)
  CONSTRAINT mot_luot_moi_khu_vuc_moi_ngay UNIQUE (khu_vuc, ngay_mo)   -- R33
);

CREATE TABLE scout.o_tim (
  id          bigserial PRIMARY KEY,
  luot_id     bigint NOT NULL REFERENCES scout.luot_tim (id),
  tu_khoa     text NOT NULL,
  o_ma        text NOT NULL,                 -- r<hàng>c<cột>[.<0-3>...] cây tứ phân
  do_sau      integer NOT NULL DEFAULT 0,
  cha_id      bigint REFERENCES scout.o_tim (id),
  lat_s       double precision NOT NULL,
  lat_n       double precision NOT NULL,
  lng_w       double precision NOT NULL,
  lng_e       double precision NOT NULL,
  zoom        integer NOT NULL,
  trang_thai  text NOT NULL DEFAULT 'cho'
              CHECK (trang_thai IN ('cho', 'xong', 'da_chia', 'xong_bao_hoa_toi_da', 'loi')),
  so_ket_qua  integer,
  so_trong_khu integer,
  so_lan_loi  integer NOT NULL DEFAULT 0,
  quet_luc    timestamptz,
  CONSTRAINT o_tim_duy_nhat UNIQUE (luot_id, tu_khoa, o_ma)
);
CREATE INDEX o_tim_cho ON scout.o_tim (luot_id, trang_thai, id);

CREATE TABLE scout.co_so (
  id                bigserial PRIMARY KEY,
  ma_dia_diem_maps  text NOT NULL,           -- khoá nghiệp vụ R2: mã đặc trưng 0x…:0x… đọc từ link Maps
  place_id          text,                    -- ChIJ… nếu link có
  ten               text NOT NULL,
  ten_chuan_hoa     text NOT NULL,
  dia_chi           text,
  loai_hinh         text,
  link_maps         text NOT NULL,
  plus_code         text,
  lat               double precision NOT NULL,
  lng               double precision NOT NULL,
  web_url           text,
  gio_mo_cua        text,
  diem_sao          numeric(2,1) CHECK (diem_sao BETWEEN 1.0 AND 5.0),   -- NULL = chưa có đánh giá (không phải 0)
  so_danh_gia       integer CHECK (so_danh_gia >= 0),
  nganh             text NOT NULL,
  khu_vuc           text NOT NULL,
  luot_dau_tien_id  bigint NOT NULL REFERENCES scout.luot_tim (id),
  trang_thai        text NOT NULL DEFAULT 'Đã tìm thấy'
                    CHECK (trang_thai IN ('Đã tìm thấy', 'Đã loại', 'Đã đánh giá', 'Được chọn', 'Có web mẫu',
                                          'Lỗi web mẫu', 'Chờ gửi', 'Chờ người gửi', 'Không có kênh liên hệ',
                                          'Đã gửi', 'Có phản hồi', 'Không phản hồi', 'Từ chối nhận')),
  ly_do_loai        text,
  co_khong_lien_he  boolean NOT NULL DEFAULT false,   -- NV10
  truong_ghi_chu    jsonb NOT NULL DEFAULT '{}'::jsonb,  -- {"sdt":"khong_co_tren_maps","dia_chi":"chua_doc_duoc",…} (§6.1)
  chi_tiet_luc      timestamptz,             -- lần cuối đọc trang chi tiết Maps
  lien_he_web_luc   timestamptz,             -- lần cuối đọc web cơ sở lấy liên hệ
  tim_xong_luc      timestamptz,             -- Agent 1 xong cơ sở này (H1: Agent 2 chỉ lấy cơ sở đã có mốc này)
  tao_luc           timestamptz NOT NULL DEFAULT now(),
  cap_nhat_luc      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT co_so_ma_dia_diem_duy_nhat UNIQUE (ma_dia_diem_maps),
  CONSTRAINT da_loai_phai_co_ly_do CHECK (trang_thai <> 'Đã loại' OR ly_do_loai IS NOT NULL)
);
-- Khoá dự phòng R2: cùng plus code + cùng tên chuẩn hoá = cùng một cơ sở.
CREATE UNIQUE INDEX co_so_du_phong_r2 ON scout.co_so (plus_code, ten_chuan_hoa) WHERE plus_code IS NOT NULL;
CREATE INDEX co_so_hang_doi ON scout.co_so (trang_thai, tim_xong_luc);

-- Cơ sở xuất hiện ở lượt nào; AC-2: unique (cơ sở, lượt); "mới" = chưa có dòng co_so trước lượt.
CREATE TABLE scout.co_so_luot (
  co_so_id  bigint NOT NULL REFERENCES scout.co_so (id),
  luot_id   bigint NOT NULL REFERENCES scout.luot_tim (id),
  la_moi    boolean NOT NULL,
  thay_luc  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (co_so_id, luot_id)
);
CREATE INDEX co_so_luot_theo_luot ON scout.co_so_luot (luot_id);

-- Kết quả ngoài đa giác: CHỈ lưu mã địa điểm (không có trường nào khác) để đếm 1 lần/lượt (R36, §6.3).
CREATE TABLE scout.luot_ngoai_khu_vuc (
  luot_id           bigint NOT NULL REFERENCES scout.luot_tim (id),
  ma_dia_diem_maps  text NOT NULL,
  PRIMARY KEY (luot_id, ma_dia_diem_maps)
);

CREATE TABLE scout.lien_he (
  id             bigserial PRIMARY KEY,
  co_so_id       bigint NOT NULL REFERENCES scout.co_so (id),
  loai           text NOT NULL CHECK (loai IN ('sdt', 'email', 'zalo', 'facebook')),
  gia_tri        text NOT NULL,              -- đã chuẩn hoá R4
  loai_lien_he   text NOT NULL CHECK (loai_lien_he IN ('co_so', 'co_the_ca_nhan')),   -- R21
  dung_duoc      boolean NOT NULL DEFAULT true,
  nguon_url      text,                       -- nguồn đầu tiên; mọi nguồn ở lien_he_nguon
  lay_luc        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lien_he_duy_nhat UNIQUE (co_so_id, loai, gia_tri),
  -- AC-6 / R5: email "dùng được" bắt buộc có URL nguồn công khai
  CONSTRAINT email_dung_duoc_phai_co_nguon CHECK (loai <> 'email' OR dung_duoc = false OR nguon_url IS NOT NULL)
);

CREATE TABLE scout.lien_he_nguon (
  id          bigserial PRIMARY KEY,
  lien_he_id  bigint NOT NULL REFERENCES scout.lien_he (id) ON DELETE CASCADE,
  nguon       text NOT NULL CHECK (nguon IN ('maps', 'web')),
  url         text NOT NULL,                 -- Maps: link Maps của cơ sở; web: URL trang chứa giá trị
  lay_luc     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lien_he_nguon_duy_nhat UNIQUE (lien_he_id, nguon, url)
);

-- Dấu băm HMAC của SĐT/email đã có yêu cầu xoá (R26) — Agent 1 không lưu liên hệ khớp.
CREATE TABLE scout.dau_bam_xoa (
  dau_bam  text PRIMARY KEY,
  tao_luc  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE scout.nhat_ky (
  id        bigserial PRIMARY KEY,
  tao_luc   timestamptz NOT NULL DEFAULT now(),
  luot_id   bigint,
  agent     text NOT NULL,
  loai      text NOT NULL,
  muc       text NOT NULL DEFAULT 'info' CHECK (muc IN ('info', 'canh_bao', 'loi')),
  noi_dung  text NOT NULL,
  chi_tiet  jsonb,
  anh       text
);
CREATE INDEX nhat_ky_theo_loai ON scout.nhat_ky (loai, tao_luc);

-- Quyền: worker KHÔNG DELETE co_so (R3). DELETE chỉ cho liên hệ (hạn lưu R25 / yêu cầu xoá R26) và nhật ký (hạn 90 ngày).
GRANT USAGE ON SCHEMA scout TO scout_worker;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA scout TO scout_worker;
GRANT DELETE ON scout.lien_he, scout.lien_he_nguon, scout.nhat_ky TO scout_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA scout TO scout_worker;

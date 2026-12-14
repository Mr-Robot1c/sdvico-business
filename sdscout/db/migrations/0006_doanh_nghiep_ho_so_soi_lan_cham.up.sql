-- 0006 (additive, F-002 / ADR 0004 D3): đơn vị chấm là DOANH NGHIỆP. Doanh nghiệp, tên miền nghi dùng chung, hồ sơ soi,
-- kết luận (mỗi dòng có link + ngày xem, R42), lần chấm (điểm scout, hạng), cờ "chỉ người gọi" của số di động (R50), view bảng scout.
-- Không đổi/xoá bảng hay cột có sẵn của F-001. Luật đặt ở ràng buộc DB, không vá ở caller.

CREATE TABLE scout.doanh_nghiep (
  id                  bigserial PRIMARY KEY,
  khoa                text NOT NULL,   -- 'mst:<mã>' | 'web:<tên máy chủ>' | 'maps:<mã địa điểm>' (R41; gom ở T-024)
  loai_khoa           text NOT NULL CHECK (loai_khoa IN ('mst', 'web', 'maps')),
  ten                 text NOT NULL,
  nganh               text NOT NULL,
  trang_thai          text NOT NULL DEFAULT 'Chờ xét'
                      CHECK (trang_thai IN ('Chờ xét', 'Chưa đủ dữ liệu', 'Không nhận', 'Đã loại', 'Đã nhận', 'Đã chấm')),   -- §6.7
  ly_do_loai          text CHECK (ly_do_loai IN ('L1', 'L3', 'L4', 'L5')),
  dieu_kien_thieu     jsonb NOT NULL DEFAULT '[]'::jsonb,        -- ["N1"] khi Chưa đủ dữ liệu
  dieu_kien_khong_dat jsonb NOT NULL DEFAULT '[]'::jsonb,        -- ["N3"] khi Không nhận
  nhom_khach          text CHECK (nhom_khach IN ('Ngách', 'Nhỏ', 'Lớn bị bỏ rơi')),
  ghi_chu             text,
  chua_gop            boolean NOT NULL DEFAULT false,            -- "chưa gộp" (R41 bậc 3)
  gop_vao_id          bigint REFERENCES scout.doanh_nghiep (id), -- gộp mềm khi khoá đổi; không xoá dòng
  tao_luc             timestamptz NOT NULL DEFAULT now(),
  cap_nhat_luc        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT doanh_nghiep_khoa_duy_nhat UNIQUE (khoa),
  CONSTRAINT doanh_nghiep_loai_phai_co_ly_do CHECK ((trang_thai = 'Đã loại') = (ly_do_loai IS NOT NULL)),   -- R48: loại = có lý do; lý do chỉ đi với Đã loại
  CONSTRAINT doanh_nghiep_khong_gop_vao_chinh_no CHECK (gop_vao_id IS NULL OR gop_vao_id <> id)
);
CREATE INDEX doanh_nghiep_theo_trang_thai ON scout.doanh_nghiep (trang_thai);

ALTER TABLE scout.co_so ADD COLUMN doanh_nghiep_id bigint REFERENCES scout.doanh_nghiep (id);
CREATE INDEX co_so_theo_doanh_nghiep ON scout.co_so (doanh_nghiep_id) WHERE doanh_nghiep_id IS NOT NULL;

-- Tên máy chủ nghi dùng chung (trang danh bạ, bộ dựng web): thôi làm khoá gom (R41, ADR D2). Chủ xác nhận rồi thêm vào config.
CREATE TABLE scout.ten_mien_nghi (
  ten_may_chu   text PRIMARY KEY,
  ly_do         text NOT NULL,
  chu_xac_nhan  boolean NOT NULL DEFAULT false,
  tao_luc       timestamptz NOT NULL DEFAULT now()
);

-- Một lần soi của một doanh nghiệp trong một lượt. soi_du suy từ trang_thai_soi (CHECK) và là đích của FK kép từ lan_cham.
CREATE TABLE scout.ho_so_soi (
  id               bigserial PRIMARY KEY,
  doanh_nghiep_id  bigint NOT NULL REFERENCES scout.doanh_nghiep (id),
  luot_id          bigint NOT NULL REFERENCES scout.luot_tim (id),
  lan              integer NOT NULL DEFAULT 1 CHECK (lan >= 1),
  phan_khuc        text,
  trang_thai_soi   text NOT NULL DEFAULT 'chờ soi' CHECK (trang_thai_soi IN ('chờ soi', 'đang soi', 'soi dở', 'soi đủ')),
  soi_du           boolean NOT NULL DEFAULT false,
  buoc_da_xong     jsonb NOT NULL DEFAULT '{}'::jsonb,   -- bước nào đã ghi xong, để lần chạy sau soi tiếp (AC-184)
  nguon            jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {"loi_danh_gia_maps": "chua_kiem_duoc", ...}
  bat_dau_luc      timestamptz,
  ket_thuc_luc     timestamptz,
  tao_luc          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ho_so_soi_duy_nhat UNIQUE (doanh_nghiep_id, luot_id, lan),
  CONSTRAINT ho_so_soi_id_soi_du UNIQUE (id, soi_du),
  CONSTRAINT ho_so_soi_soi_du_khop CHECK (soi_du = (trang_thai_soi = 'soi đủ'))
);
CREATE INDEX ho_so_soi_theo_luot ON scout.ho_so_soi (luot_id, trang_thai_soi);

-- Kết luận: mỗi dòng một điều máy khẳng định. R42: mức khác "không rõ" thì BẮT BUỘC link + ngày xem. Đoạn trích ≤ 200 ký tự (R61).
-- Quy ước mã (ma): xem src/soi/CLAUDE.md. Không cột nào lưu chữ trang, tên người, SĐT, email (R22, R37, R61).
CREATE TABLE scout.ket_luan (
  id               bigserial PRIMARY KEY,
  ho_so_id         bigint NOT NULL REFERENCES scout.ho_so_soi (id),
  ma               text NOT NULL,
  gia_tri          text,
  muc_chung_cu     text NOT NULL CHECK (muc_chung_cu IN ('thấy trực tiếp', 'suy luận', 'không rõ')),
  link             text,
  ngay_xem         date,
  ngay_dau_hieu    date,
  trich            text,
  tao_luc          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ket_luan_phai_co_link_va_ngay_xem CHECK (muc_chung_cu = 'không rõ' OR (link IS NOT NULL AND ngay_xem IS NOT NULL)),   -- R42
  CONSTRAINT ket_luan_trich_toi_da_200 CHECK (trich IS NULL OR char_length(trich) <= 200)
);
CREATE UNIQUE INDEX ket_luan_duy_nhat ON scout.ket_luan (ho_so_id, ma, COALESCE(link, ''));   -- W9 nhiều dòng khác link
CREATE INDEX ket_luan_theo_ma ON scout.ket_luan (ma);

-- Lần chấm. FK kép (ho_so_id, soi_du) → ho_so_soi(id, soi_du) cùng CHECK soi_du: DB không cho tồn tại lần chấm của hồ sơ soi dở (R71, AC-185),
-- và không cho hồ sơ đã có lần chấm quay về soi dở. Điểm scout riêng với điểm cơ hội F-001 (AC-143).
CREATE TABLE scout.lan_cham (
  id               bigserial PRIMARY KEY,
  ho_so_id         bigint NOT NULL,
  soi_du           boolean NOT NULL DEFAULT true CHECK (soi_du),
  lan              integer NOT NULL DEFAULT 1 CHECK (lan >= 1),
  t1 numeric(3,1) NOT NULL CHECK (t1 >= 0), t2 numeric(3,1) NOT NULL CHECK (t2 >= 0),
  t3 numeric(3,1) NOT NULL CHECK (t3 >= 0), t4 numeric(3,1) NOT NULL CHECK (t4 >= 0),
  t5 numeric(3,1) NOT NULL CHECK (t5 >= 0), t6 numeric(3,1) NOT NULL CHECK (t6 >= 0),
  t7 numeric(3,1) NOT NULL CHECK (t7 >= 0), t8 numeric(3,1) NOT NULL CHECK (t8 >= 0),
  diem_scout       numeric(4,1) NOT NULL CHECK (diem_scout BETWEEN 0 AND 100 AND mod(diem_scout, 2.5) = 0),   -- bước 2,5
  hang             text NOT NULL CHECK (hang IN ('A', 'B', 'C')),
  ly_do_hang       text,                                    -- 'luật cứng 1' | 'luật cứng 2' | NULL
  cho_xem_lai      boolean NOT NULL DEFAULT false,          -- luật cứng 3
  ti_le_suy_luan   numeric(4,3) CHECK (ti_le_suy_luan BETWEEN 0 AND 1),
  ghi_chu_tieu_chi jsonb NOT NULL DEFAULT '{}'::jsonb,      -- {"T6": {"ly_do": "nguồn chưa mở"}, ...}; không giá trị liên hệ
  nguon_thieu      jsonb NOT NULL DEFAULT '[]'::jsonb,      -- [{"tieu_chi": "T6", "nguon": "loi_danh_gia_maps"}]
  cau_hinh         jsonb NOT NULL,                          -- bản chụp config/diem-scout.json + mẫu ngành lúc chấm
  xac_nhan_luc     timestamptz,                             -- chủ xác nhận hồ sơ chờ xem lại (AC-133)
  xac_nhan_ket_qua text CHECK (xac_nhan_ket_qua IN ('xac_nhan', 'bac')),
  xac_nhan_ghi_chu text,
  cham_luc         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lan_cham_ho_so_soi_du FOREIGN KEY (ho_so_id, soi_du) REFERENCES scout.ho_so_soi (id, soi_du),
  CONSTRAINT lan_cham_duy_nhat UNIQUE (ho_so_id, lan),
  CONSTRAINT lan_cham_tong_diem CHECK (diem_scout = t1 + t2 + t3 + t4 + t5 + t6 + t7 + t8),
  CONSTRAINT lan_cham_xac_nhan_di_cung CHECK ((xac_nhan_luc IS NULL) = (xac_nhan_ket_qua IS NULL))
);

-- R50 / QD-022: số di động công khai là kênh cấp doanh nghiệp nhưng CHỈ người gọi. Cờ là cột SINH từ loại + đầu số (cùng mẫu với
-- chuan-hoa.mjs laSdtDiDong): không INSERT/UPDATE được, nên tiến trình của máy không tắt được.
ALTER TABLE scout.lien_he ADD COLUMN chi_nguoi_goi boolean GENERATED ALWAYS AS (loai = 'sdt' AND gia_tri ~ '^\+84[35789][0-9]{8}$') STORED;

-- Đường đọc dành cho việc soạn tin của máy (GĐ2): không bao giờ trả số có cờ, không trả liên hệ của cơ sở / doanh nghiệp có cờ không liên hệ, hay doanh nghiệp Đã loại.
CREATE VIEW scout.v_lien_he_soan_tin AS
SELECT lh.id AS lien_he_id, lh.co_so_id, c.doanh_nghiep_id, lh.loai, lh.gia_tri, lh.loai_lien_he
FROM scout.lien_he lh JOIN scout.co_so c ON c.id = lh.co_so_id
WHERE lh.dung_duoc AND NOT lh.chi_nguoi_goi AND NOT c.co_khong_lien_he
  -- F-13 (review 33): cờ không liên hệ xét ở cấp DOANH NGHIỆP — cơ sở gom vào SAU (chi nhánh mới) của doanh nghiệp đã từ chối cũng không được trả; doanh nghiệp Đã loại cũng không.
  AND (c.doanh_nghiep_id IS NULL OR (
        NOT EXISTS (SELECT 1 FROM scout.co_so c2 WHERE c2.doanh_nghiep_id = c.doanh_nghiep_id AND c2.co_khong_lien_he)
        AND NOT EXISTS (SELECT 1 FROM scout.doanh_nghiep d WHERE d.id = c.doanh_nghiep_id AND d.trang_thai = 'Đã loại')));

-- Bảng xếp hạng scout (bản rút gọn: không liên hệ, không W9 — P-27d). Mỗi (lượt, doanh nghiệp) lấy lần chấm MỚI NHẤT của hồ sơ soi MỚI NHẤT;
-- chỉ doanh nghiệp Đã chấm. Soi dở không có dòng (FK). trong_danh_sach_a: hạng A và (không chờ xem lại, hoặc chủ đã xác nhận) — R53.
CREATE VIEW scout.v_bang_scout AS
WITH moi AS (
  SELECT DISTINCT ON (h.doanh_nghiep_id, h.luot_id) h.id AS ho_so_id, h.doanh_nghiep_id, h.luot_id, h.phan_khuc, lc.id AS lan_cham_id, lc.lan,
         lc.t1, lc.t2, lc.t3, lc.t4, lc.t5, lc.t6, lc.t7, lc.t8, lc.diem_scout, lc.hang, lc.ly_do_hang, lc.cho_xem_lai, lc.ti_le_suy_luan,
         lc.nguon_thieu, lc.xac_nhan_luc, lc.xac_nhan_ket_qua, lc.cham_luc
  FROM scout.ho_so_soi h JOIN scout.lan_cham lc ON lc.ho_so_id = h.id
  ORDER BY h.doanh_nghiep_id, h.luot_id, lc.cham_luc DESC, lc.id DESC
), kl AS (
  SELECT ho_so_id,
         count(*) FILTER (WHERE muc_chung_cu = 'thấy trực tiếp')::int AS so_truc_tiep,
         count(*) FILTER (WHERE muc_chung_cu = 'suy luận')::int       AS so_suy_luan,
         count(*) FILTER (WHERE muc_chung_cu = 'không rõ')::int       AS so_khong_ro
  FROM scout.ket_luan GROUP BY ho_so_id
)
SELECT row_number() OVER (PARTITION BY m.luot_id ORDER BY m.diem_scout DESC, d.ten) AS thu_tu,
       m.luot_id, d.id AS doanh_nghiep_id, d.ten, d.nhom_khach, m.phan_khuc,
       m.t1, m.t2, m.t3, m.t4, m.t5, m.t6, m.t7, m.t8, m.diem_scout, m.hang, m.ly_do_hang,
       m.cho_xem_lai, m.xac_nhan_luc, m.xac_nhan_ket_qua,
       (m.hang = 'A' AND (NOT m.cho_xem_lai OR m.xac_nhan_ket_qua = 'xac_nhan')) AS trong_danh_sach_a,
       m.nguon_thieu, m.ti_le_suy_luan, COALESCE(kl.so_truc_tiep, 0) AS so_truc_tiep, COALESCE(kl.so_suy_luan, 0) AS so_suy_luan, COALESCE(kl.so_khong_ro, 0) AS so_khong_ro,
       m.cham_luc
FROM moi m
JOIN scout.doanh_nghiep d ON d.id = m.doanh_nghiep_id
LEFT JOIN kl ON kl.ho_so_id = m.ho_so_id
WHERE d.trang_thai = 'Đã chấm';

-- Quyền: worker KHÔNG DELETE doanh_nghiep / ho_so_soi / lan_cham (R48, R3). DELETE chỉ trên ket_luan (yêu cầu xoá cấp doanh nghiệp R68, hạn lưu).
GRANT SELECT, INSERT, UPDATE ON scout.doanh_nghiep, scout.ten_mien_nghi, scout.ho_so_soi, scout.ket_luan, scout.lan_cham TO scout_worker;
GRANT DELETE ON scout.ket_luan TO scout_worker; -- lan_cham / ho_so_soi: worker KHÔNG DELETE trực tiếp; dọn quá hạn chỉ qua hàm hẹp bên dưới (T-050, security-expert lượt 10)
GRANT SELECT ON scout.v_lien_he_soan_tin, scout.v_bang_scout TO scout_worker;

-- R74 / AC-195 / T-050: dọn hồ sơ soi quá hạn lưu. Worker không có DELETE trên lan_cham / ho_so_soi; hàm này chạy bằng quyền chủ sở hữu và chỉ trả lời MỘT câu hỏi:
-- "doanh nghiệp nào có lần soi gần nhất quá `thang` tháng". Từ chối khi `thang` null (chưa đặt hạn) hoặc dưới sàn 6 tháng. Không xoá doanh_nghiep / co_so (giữ khoá, trạng thái, cờ không liên hệ).
CREATE FUNCTION scout.don_ho_so_soi_qua_han(thang integer)
RETURNS TABLE (lan_cham_da_xoa integer, ket_luan_da_xoa integer, ho_so_da_xoa integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = scout, pg_temp AS $$
DECLARE ids bigint[]; a integer := 0; b integer := 0; c integer := 0;
BEGIN
  IF thang IS NULL OR thang < 6 THEN
    RAISE EXCEPTION 'hạn lưu hồ sơ soi phải là số tháng >= 6 (R74); nhận %', thang USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(h.id) INTO ids FROM scout.ho_so_soi h
   WHERE h.doanh_nghiep_id IN (SELECT doanh_nghiep_id FROM scout.ho_so_soi GROUP BY doanh_nghiep_id HAVING max(tao_luc) < now() - make_interval(months => thang));
  IF ids IS NOT NULL THEN
    DELETE FROM scout.lan_cham WHERE ho_so_id = ANY (ids); GET DIAGNOSTICS a = ROW_COUNT;
    DELETE FROM scout.ket_luan WHERE ho_so_id = ANY (ids); GET DIAGNOSTICS b = ROW_COUNT;
    DELETE FROM scout.ho_so_soi WHERE id = ANY (ids); GET DIAGNOSTICS c = ROW_COUNT;
  END IF;
  RETURN QUERY SELECT a, b, c;
END $$;
REVOKE ALL ON FUNCTION scout.don_ho_so_soi_qua_han(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION scout.don_ho_so_soi_qua_han(integer) TO scout_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA scout TO scout_worker;

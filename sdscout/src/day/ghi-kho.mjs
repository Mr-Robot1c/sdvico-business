// Ghi lô vào kho của trang (ADR 0005 D5 "Ghi kho"). MỘT giao dịch, lỗi ở đâu cũng ROLLBACK (AC-199). Chỉ SQL tham số.
// Quyền của role `trang_day`: ghi năm bảng gương; KHÔNG có quyền nào trên bảng theo dõi / ghi chú / nhật ký — việc thu hồi đi qua cascade (X-2).
// Hàm ở đây tin lô ĐÃ qua `kiemLo` (web/chung/khuon-lo.mjs); CHECK của kho là lớp thứ hai. Không in gì, chỉ trả số đếm.
import { giaoDich } from '../chung/db.mjs';
import { LoiNghiepVu } from './ket-noi-kho.mjs';

const KHOA_KHOA_GHI = "pg_advisory_xact_lock(hashtext('sdscout.trang.day'))"; // hai lệnh đẩy không chồng nhau

const json = (x) => JSON.stringify(x ?? []);

// 35 §3.5 X-12 / ADR D11: trigger dòng báo thu hồi MẶC ĐỊNH SINH khi xoá doanh nghiệp Đã duyệt. Chỉ các đường xoá vì hết hạn / gỡ lượt / gỡ mẫu / dọn mồ côi được khai `het_han`,
// và khai NGAY TRƯỚC câu xoá rồi đặt lại rỗng NGAY SAU (SET LOCAL sống hết giao dịch; thu hồi và dọn hết hạn chung một giao dịch). Câu thu hồi (L4, xoá theo yêu cầu) KHÔNG BAO GIỜ nằm trong khoảng khai.
async function xoaVanHetHan(c, viec) {
  await c.query("SELECT set_config('trang.ly_do_xoa', 'het_han', true)");
  const kq = await viec();
  await c.query("SELECT set_config('trang.ly_do_xoa', '', true)");
  return kq;
}

// Thu hồi toàn cục (bước 2 của D5) — CHỈ trong phạm vi la_mau của lô (đẩy lô thật không đụng mẫu và ngược lại).
async function thuHoiTrongGd(c, th, laMau) {
  const so = {};
  // F-14b: khoá băm sai (chép file env của máy khác, khôi phục bản cũ) thì KHÔNG định danh nào của scout khớp kho: thu hồi sẽ im lặng bỏ sót mọi yêu cầu xoá.
  // Kho có doanh nghiệp THẬT mà không định danh nào khớp (cả `co` lẫn `hien_trang`) → DỪNG, chưa ghi / xoá gì (giao dịch bị huỷ). Kho trống hoặc chỉ có mẫu: không chặn.
  if (!laMau) {
    const { rows: [k] } = await c.query('SELECT count(*)::int AS n, count(*) FILTER (WHERE dinh_danh = ANY($1::text[]))::int AS khop FROM trang.doanh_nghiep WHERE NOT la_mau', [[...th.co, ...th.hien_trang.map((h) => h.dinh_danh)]]);
    if (k.n > 0 && k.khop === 0) throw new LoiNghiepVu(`Kho của trang có ${k.n} doanh nghiệp thật nhưng KHÔNG định danh nào của DB scout khớp: khoá băm SCOUT_TRANG_DINH_DANH_KEY có thể sai (file env của máy khác / bản cũ). DỪNG, chưa xoá gì, chưa ghi gì. Kiểm khoá rồi chạy lại; nếu đổi khoá có chủ ý thì gỡ từng lượt bằng "scout day-trang --go-luot <mã> --xac-nhan" rồi đẩy lại.`);
  }
  so.xoaDoanhNghiep = (await c.query('DELETE FROM trang.doanh_nghiep WHERE la_mau = $1 AND dinh_danh = ANY($2::text[])', [laMau, th.co])).rowCount; // cascade: P-49, P-51
  so.capNhat = (await c.query(
    `UPDATE trang.doanh_nghiep d SET loai_ly_do = h.loai_ly_do, co_so_goi_duoc = h.co_so_goi_duoc, cap_nhat_luc = now()
       FROM jsonb_to_recordset($2::jsonb) AS h(dinh_danh text, loai_ly_do text, co_so_goi_duoc boolean)
      WHERE d.la_mau = $1 AND d.dinh_danh = h.dinh_danh AND (d.loai_ly_do IS DISTINCT FROM h.loai_ly_do OR d.co_so_goi_duoc IS DISTINCT FROM h.co_so_goi_duoc)`,
    [laMau, json(th.hien_trang)])).rowCount;
  let lienHe = 0; let w9 = 0;
  for (const [bang, dem] of [['lien_he', (n) => { lienHe += n; }], ['w9', (n) => { w9 += n; }]]) {
    dem((await c.query(`DELETE FROM trang.${bang} x USING trang.doanh_nghiep d WHERE d.dinh_danh = x.dinh_danh AND d.la_mau = $1 AND d.loai_ly_do IS NOT NULL`, [laMau])).rowCount); // đã loại → không còn liên hệ
    dem((await c.query(`DELETE FROM trang.${bang} x USING trang.doanh_nghiep d WHERE d.dinh_danh = x.dinh_danh AND d.la_mau = $1 AND NOT (x.dau_van = ANY($2::text[]))`, [laMau, th.dau_van_con])).rowCount); // hết hạn lưu ở Mac mini (P-50)
  }
  so.xoaLienHe = lienHe; so.xoaW9 = w9;
  // D12: logo của doanh nghiệp ngoài danh sách còn logo ở Mac mini bị xoá trên kho (chỉ khi lô có khai `logo_con`).
  so.xoaLogo = Array.isArray(th.logo_con)
    ? (await c.query('DELETE FROM trang.logo l USING trang.doanh_nghiep d WHERE d.dinh_danh = l.dinh_danh AND d.la_mau = $1 AND NOT (l.dinh_danh = ANY($2::text[]))', [laMau, th.logo_con])).rowCount
    : 0;
  return so;
}

// Bước 6: doanh nghiệp không còn dòng nào ở lượt nào → xoá (kéo theo theo dõi, ghi chú, nhật ký).
async function donMoCoi(c, laMau) {
  return xoaVanHetHan(c, async () => (await c.query('DELETE FROM trang.doanh_nghiep d WHERE d.la_mau = $1 AND NOT EXISTS (SELECT 1 FROM trang.dn_trong_luot t WHERE t.dinh_danh = d.dinh_danh)', [laMau])).rowCount);
}

/** Chỉ chạy bước thu hồi toàn cục (không ghi dữ liệu mới). @param thuHoi { co[], hien_trang[], dau_van_con[] } */
export async function thuHoi(pool, thuHoiLo, { laMau = false } = {}) {
  return giaoDich(pool, async (c) => {
    await c.query(`SELECT ${KHOA_KHOA_GHI}`);
    const so = await thuHoiTrongGd(c, thuHoiLo, laMau);
    so.moCoi = await donMoCoi(c, laMau);
    return so;
  });
}

/** Ghi trọn một lô (đã qua kiemLo). Trả số đếm, không trả dữ liệu. Trùng mã lượt khác mo_luc → ném LoiNghiepVu (AC-200). */
export async function ghiLo(pool, lo) {
  const { luot, dong } = lo;
  const laMau = luot.la_mau;
  return giaoDich(pool, async (c) => {
    await c.query(`SELECT ${KHOA_KHOA_GHI}`);
    const so = { thuHoi: await thuHoiTrongGd(c, lo.thu_hoi, laMau) };

    // Lượt: chưa có → INSERT; có và trùng mo_luc → UPDATE (đẩy lại thay trọn, AC-197); có mà khác mo_luc → từ chối (AC-200).
    const { rows: [cu] } = await c.query('SELECT id, mo_luc FROM trang.ban_chup_luot WHERE ma_luot = $1 AND la_mau = $2 FOR UPDATE', [luot.ma_luot, laMau]);
    let luotId;
    if (!cu) {
      luotId = (await c.query(
        `INSERT INTO trang.ban_chup_luot (ma_luot, la_mau, mo_luc, nganh, khu_vuc, trang_thai_luot, ly_do_dung, day_du, phan_phu) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [luot.ma_luot, laMau, luot.mo_luc, luot.nganh, luot.khu_vuc, luot.trang_thai_luot, luot.ly_do_dung ?? null, luot.day_du, JSON.stringify(luot.phan_phu)])).rows[0].id;
      so.luot = 'moi';
    } else {
      if (new Date(cu.mo_luc).getTime() !== Date.parse(luot.mo_luc)) throw new LoiNghiepVu(`Trùng mã lượt ${luot.ma_luot} với một lượt KHÁC đã có trên trang (khác thời điểm mở lượt). Không ghi đè. Muốn đẩy lượt này: gỡ lượt cũ trước bằng "scout day-trang --go-luot ${luot.ma_luot} --xac-nhan".`);
      luotId = cu.id;
      await c.query(
        `UPDATE trang.ban_chup_luot SET nganh=$2, khu_vuc=$3, trang_thai_luot=$4, ly_do_dung=$5, day_du=$6, phan_phu=$7, day_luc=now() WHERE id=$1`,
        [luotId, luot.nganh, luot.khu_vuc, luot.trang_thai_luot, luot.ly_do_dung ?? null, luot.day_du, JSON.stringify(luot.phan_phu)]);
      await c.query('DELETE FROM trang.dn_trong_luot WHERE luot_id = $1', [luotId]);
      so.luot = 'thay';
    }

    // Doanh nghiệp: tên, nhóm khách, trạng thái hiện tại (một nơi — P-48). Theo dõi / ghi chú không bị đụng (không cùng bảng).
    const hien = new Map(lo.thu_hoi.hien_trang.map((h) => [h.dinh_danh, h]));
    // Hai liên kết công khai (kho 0004): chỉ ghi khi lô mang khoá đó (lô cũ / không khai thì kho giữ nguyên cái đang có, và kho chưa áp 0004 vẫn nhận lô cũ). Mang khoá mà kho chưa có cột → báo rõ, giao dịch huỷ.
    const coLink = dong.some((d) => 'link_maps' in d || 'web_url' in d);
    // Kho 0005 (web_url nhận cả http). Kho CHƯA áp 0005 vẫn có CHECK cũ (chỉ https): một link http làm hỏng cả lô → dò định nghĩa ràng buộc ở catalog trước, để null các link http và đếm (so.webHttpChuaDay).
    // Không có ràng buộc nào nhắc web_url (cột chưa có / đã bỏ) thì không đụng gì.
    let boHttp = false;
    if (coLink) {
      const { rows: ct } = await c.query(`SELECT pg_get_constraintdef(c.oid) AS def FROM pg_constraint c WHERE c.conrelid = to_regclass('trang.doanh_nghiep') AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%web_url%'`);
      boHttp = ct.length > 0 && ct.some((r) => !/\^https\?:/.test(r.def));
    }
    so.webHttpChuaDay = 0;
    const webChoKho = (d) => { if (boHttp && typeof d.web_url === 'string' && /^http:/i.test(d.web_url)) { so.webHttpChuaDay += 1; return null; } return d.web_url ?? null; };
    const dn = dong.map((d) => ({ dinh_danh: d.dinh_danh, ten: d.ten, nhom_khach: d.nhom_khach ?? null, loai_ly_do: d.ly_do_loai ?? hien.get(d.dinh_danh)?.loai_ly_do ?? null, co_so_goi_duoc: hien.get(d.dinh_danh)?.co_so_goi_duoc ?? null, nganh_hien_thi: d.nganh_hien_thi ?? null, link_maps: d.link_maps ?? null, web_url: webChoKho(d) }));
    try {
      await c.query(
        `INSERT INTO trang.doanh_nghiep (dinh_danh, ten, nhom_khach, loai_ly_do, co_so_goi_duoc, nganh_hien_thi${coLink ? ', link_maps, web_url' : ''})
         SELECT dinh_danh, ten, nhom_khach, loai_ly_do, co_so_goi_duoc, nganh_hien_thi${coLink ? ', link_maps, web_url' : ''} FROM jsonb_to_recordset($1::jsonb) AS x(dinh_danh text, ten text, nhom_khach text, loai_ly_do text, co_so_goi_duoc boolean, nganh_hien_thi text${coLink ? ', link_maps text, web_url text' : ''})
         ON CONFLICT (dinh_danh) DO UPDATE SET ten = EXCLUDED.ten, nhom_khach = EXCLUDED.nhom_khach, loai_ly_do = EXCLUDED.loai_ly_do, co_so_goi_duoc = EXCLUDED.co_so_goi_duoc, nganh_hien_thi = EXCLUDED.nganh_hien_thi${coLink ? ', link_maps = EXCLUDED.link_maps, web_url = EXCLUDED.web_url' : ''}, cap_nhat_luc = now()`,
        [json(dn)]);
    } catch (e) {
      if (coLink && e?.code === '42703') throw new LoiNghiepVu('Kho của trang chưa có cột link_maps / web_url (migration web/kho/0004_link_doanh_nghiep.up.sql chưa được áp). Áp 0004 lên kho rồi đẩy lại; chưa ghi gì.');
      throw e;
    }
    await c.query(
      `INSERT INTO trang.dn_trong_luot (luot_id, la_mau, dinh_danh, ma_may, loai_dong, phan_khuc, diem, hang_may, hang, cho_xem_lai, xac_nhan_ket_qua, ghi_chu_xac_nhan, ly_do_hang, tieu_chi, so_truc_tiep, so_suy_luan, so_khong_ro, nguon_thieu, dieu_kien, ly_do_loai)
       SELECT $2, $3, dinh_danh, ma_may, loai_dong, phan_khuc, diem, hang_may, hang, cho_xem_lai, xac_nhan_ket_qua, ghi_chu_xac_nhan, ly_do_hang, tieu_chi, so_truc_tiep, so_suy_luan, so_khong_ro, nguon_thieu, dieu_kien, ly_do_loai
         FROM jsonb_to_recordset($1::jsonb) AS x(dinh_danh text, ma_may bigint, loai_dong text, phan_khuc text, diem numeric, hang_may text, hang text, cho_xem_lai boolean, xac_nhan_ket_qua text, ghi_chu_xac_nhan text, ly_do_hang text, tieu_chi jsonb, so_truc_tiep int, so_suy_luan int, so_khong_ro int, nguon_thieu jsonb, dieu_kien jsonb, ly_do_loai text)`,
      [json(dong), luotId, laMau]);
    so.dong = dong.length;

    // Liên hệ + W9: lô đầy đủ → thay trọn của các doanh nghiệp có trong lô. Lô rút gọn → KHÔNG ghi liên hệ / W9 mới, nhưng GỠ liên hệ + W9 của doanh nghiệp
    // trong lô mà không còn ở bản chụp đầy đủ của lượt nào khác (T-101 / L12; P-48: liên hệ gắn doanh nghiệp, không gắn lượt).
    so.lienHe = 0; so.w9 = 0; so.lienHeGo = 0; so.w9Go = 0;
    if (luot.day_du) {
      const ids = dong.map((d) => d.dinh_danh);
      await c.query('DELETE FROM trang.lien_he WHERE dinh_danh = ANY($1::text[])', [ids]);
      await c.query('DELETE FROM trang.w9 WHERE dinh_danh = ANY($1::text[])', [ids]);
      so.lienHe = (await c.query(
        `INSERT INTO trang.lien_he (dinh_danh, dau_van, loai, gia_tri, chi_nguoi_goi, co_the_ca_nhan, thu_tu)
         SELECT dinh_danh, dau_van, loai, gia_tri, chi_nguoi_goi, COALESCE(co_the_ca_nhan, true), COALESCE(thu_tu, 0) FROM jsonb_to_recordset($1::jsonb) AS x(dinh_danh text, dau_van text, loai text, gia_tri text, chi_nguoi_goi boolean, co_the_ca_nhan boolean, thu_tu int)`, [json(lo.lien_he)])).rowCount;
      so.w9 = (await c.query(
        `INSERT INTO trang.w9 (dinh_danh, dau_van, nhan, link) SELECT dinh_danh, dau_van, nhan, link FROM jsonb_to_recordset($1::jsonb) AS x(dinh_danh text, dau_van text, nhan text, link text)`, [json(lo.w9)])).rowCount;
    }
    else {
      // L12 (ADR 0005): đẩy bản RÚT GỌN là cách duy nhất để RÚT liên hệ khỏi kho. Gỡ liên hệ + W9 của doanh nghiệp trong lô mà KHÔNG còn ở bản chụp đầy đủ nào KHÁC (liên hệ gắn doanh nghiệp, không gắn lượt).
      const ids = dong.map((d) => d.dinh_danh);
      const conO = 'AND NOT EXISTS (SELECT 1 FROM trang.dn_trong_luot t JOIN trang.ban_chup_luot b ON b.id = t.luot_id WHERE t.dinh_danh = x.dinh_danh AND b.day_du AND b.id <> $2)';
      so.lienHeGo = (await c.query(`DELETE FROM trang.lien_he x WHERE x.dinh_danh = ANY($1::text[]) ${conO}`, [ids, luotId])).rowCount;
      so.w9Go = (await c.query(`DELETE FROM trang.w9 x WHERE x.dinh_danh = ANY($1::text[]) ${conO}`, [ids, luotId])).rowCount;
    }
    // Thương hiệu + logo (D12; đi cùng cả bản rút gọn): thay trọn của các doanh nghiệp có trong lô; lô không khai khoá thì không đụng cái đang có.
    // Doanh nghiệp đang để trống ô Logo (sếp xoá) bị trigger `logo_bo_qua_khi_da_xoa` bỏ qua dòng logo — đẩy lại không đưa logo lên lại (35 §3.5 X-10).
    so.thuongHieu = 0; so.logo = 0;
    const idsLo = dong.map((d) => d.dinh_danh);
    if (lo.thuong_hieu !== undefined) {
      await c.query('DELETE FROM trang.thuong_hieu WHERE dinh_danh = ANY($1::text[])', [idsLo]);
      so.thuongHieu = (await c.query(
        `INSERT INTO trang.thuong_hieu (dinh_danh, thu, gia_tri, ca_vang, muc_chung_cu, nguon_so, link, ngay_xem)
         SELECT dinh_danh, thu, gia_tri, ca_vang, muc_chung_cu, nguon_so, link, ngay_xem FROM jsonb_to_recordset($1::jsonb) AS x(dinh_danh text, thu text, gia_tri text, ca_vang text, muc_chung_cu text, nguon_so int, link text, ngay_xem date)`,
        [json(lo.thuong_hieu)])).rowCount;
    }
    if (lo.logo !== undefined) {
      // Logo còn ở Mac mini (`thu_hoi.logo_con`) mà lô không đưa lên (vượt trần tổng, 37 R111) thì bản cũ ở kho GIỮ nguyên; còn lại thay trọn.
      await c.query('DELETE FROM trang.logo WHERE dinh_danh = ANY($1::text[]) AND NOT (dinh_danh = ANY($2::text[]))', [idsLo, lo.thu_hoi.logo_con ?? []]);
      for (const g of lo.logo) {
        so.logo += (await c.query(
          `INSERT INTO trang.logo (dinh_danh, loai, rong, cao, du_lieu) VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (dinh_danh) DO UPDATE SET loai = EXCLUDED.loai, rong = EXCLUDED.rong, cao = EXCLUDED.cao, du_lieu = EXCLUDED.du_lieu`,
          [g.dinh_danh, g.loai, g.rong, g.cao, Buffer.from(g.du_lieu)])).rowCount;
      }
    }
    so.moCoi = await donMoCoi(c, laMau);
    return so;
  });
}

/** `--go-mau`: DELETE … WHERE la_mau trên hai bảng gốc; cascade gỡ sạch cả theo dõi / ghi chú / nhật ký của doanh nghiệp mẫu (R91, AC-206). Không đụng lượt thật. */
export async function goMau(pool) {
  return giaoDich(pool, async (c) => {
    await c.query(`SELECT ${KHOA_KHOA_GHI}`);
    const luot = (await c.query('DELETE FROM trang.ban_chup_luot WHERE la_mau')).rowCount;
    const doanhNghiep = await xoaVanHetHan(c, async () => (await c.query('DELETE FROM trang.doanh_nghiep WHERE la_mau')).rowCount); // thương hiệu, logo, duyệt, hồ sơ của mẫu mất theo cascade
    return { luot, doanhNghiep };
  });
}

/** `--go-luot <mã>`: gỡ hẳn MỘT lượt THẬT khỏi trang (lượt mẫu chỉ gỡ bằng `goMau`), rồi dọn doanh nghiệp mồ côi. */
export async function goLuot(pool, maLuot) {
  return giaoDich(pool, async (c) => {
    await c.query(`SELECT ${KHOA_KHOA_GHI}`);
    const luot = (await c.query('DELETE FROM trang.ban_chup_luot WHERE ma_luot = $1 AND NOT la_mau', [maLuot])).rowCount;
    const moCoi = luot ? await donMoCoi(c, false) : 0;
    return { luot, doanhNghiep: moCoi };
  });
}

/** `scout don --thu`: số bản chụp lượt THẬT quá hạn lưu (`thang` tháng kể từ lần đẩy gần nhất, P-50). Chỉ SELECT count. */
export async function demBanChupHetHan(pool, { thang }) {
  const { rows: [r] } = await pool.query('SELECT count(*)::int AS n FROM trang.ban_chup_luot WHERE NOT la_mau AND day_luc < now() - make_interval(months => $1::int)', [thang]);
  return r.n;
}

/** `scout don`: xoá bản chụp lượt thật quá hạn rồi dọn doanh nghiệp mồ côi, MỘT giao dịch. Đường hết hạn: không sinh dòng báo thu hồi (D11). */
export async function xoaBanChupHetHan(pool, { thang }) {
  return giaoDich(pool, async (c) => {
    await c.query(`SELECT ${KHOA_KHOA_GHI}`);
    const luot = (await xoaVanHetHan(c, async () => c.query('DELETE FROM trang.ban_chup_luot WHERE NOT la_mau AND day_luc < now() - make_interval(months => $1::int)', [thang]))).rowCount;
    const doanhNghiep = luot ? await donMoCoi(c, false) : 0;
    return { luot, doanhNghiep };
  });
}

// Dựng dữ liệu + trình giả cho test spec 32 (R112–R119, R144). Postgres TẠM (taoDbTam), không Chrome, không mạng, số / địa chỉ GIẢ.
import { taoDbTam } from './_db.mjs';
import { napKhuVuc, napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { moLuot } from '../../src/tim/luu.mjs';

process.env.SCOUT_HMAC_KEY = process.env.SCOUT_HMAC_KEY || 'khoa-thu-chay-nen-0123456789abcdef';
export const cfgScout = napScout();
export const cfgKhuVuc = napKhuVuc('q3-hcm');
export const cfgFnb = { ...napNganh('fnb'), nhom_nganh: 'pho_bien' };
export const PHAN_KHUC = cfgFnb.phan_khuc.map((p) => p.ma);
let dem = 0;

/** Cấu hình thử: chạy cả ngày (trừ khi cho khung giờ), KHÔNG đổi nhịp / trần của Google trừ khi test nêu rõ. */
export const cfgT = (them = {}) => ({ ...cfgScout, gio_chay: { tu: '00:00', den: '24:00' }, ...them, maps: { ...cfgScout.maps, ...(them.maps ?? {}) } });

/** Mỗi test một DB riêng (trạng thái cổng bị chặn là của cả máy). */
export async function moi(fn) {
  const d = await taoDbTam();
  const n_ = async (sql, t = []) => (await d.admin.query(sql, t)).rows[0].n;
  const mo = async (muc, soOCho = null) => {
    const id = (await moLuot(d.worker, { nganh: 'fnb', khuVuc: `kv-${++dem}`, cfgNganh: cfgFnb, cfgKhuVuc, cfgScout, ...(muc === undefined ? {} : { mucTieu: muc }) })).luotId;
    await d.admin.query(`UPDATE scout.luot_tim SET khu_vuc = 'q3-hcm', ngay_mo = current_date - $2::int WHERE id = $1`, [id, ++dem]);
    if (soOCho != null) await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now() WHERE luot_id = $1 AND id NOT IN (SELECT id FROM scout.o_tim WHERE luot_id = $1 ORDER BY id LIMIT $2)`, [id, soOCho]);
    return id;
  };
  /** cơ sở chưa mở chi tiết (tim = true: đã mở, chờ gom). */
  const coSo = async (luotId, { web = null, sdt = null, tim = false, moLuc = null } = {}) => {
    const { rows: [c] } = await d.admin.query(
      `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, web_url, co_sdt_the, tim_xong_luc, chi_tiet_luc)
       VALUES ($1,$2,$2,'https://www.google.com/maps/place/z',10.77,106.68,'fnb','q3-hcm',$3,$4,$5,$6::timestamptz,$6::timestamptz) RETURNING id`,
      [`0xc${++dem}`, `Quán ${dem}`, luotId, web, sdt, tim ? (moLuc ?? new Date()) : null]);
    await d.admin.query(`INSERT INTO scout.co_so_luot (luot_id, co_so_id, la_moi, phan_khuc) VALUES ($1,$2,true,'nha-hang')`, [luotId, c.id]);
    return Number(c.id);
  };
  const cham = async (luotId, dnId, diem, { lan = 1, hsId = null, phanKhuc = 'nha-hang' } = {}) => {
    await d.admin.query(`UPDATE scout.doanh_nghiep SET trang_thai = 'Đã chấm' WHERE id = $1`, [dnId]);
    const hs = hsId ?? (await d.admin.query(`INSERT INTO scout.ho_so_soi (doanh_nghiep_id, luot_id, phan_khuc, trang_thai_soi, soi_du) VALUES ($1,$2,$3,'soi đủ',true) RETURNING id`, [dnId, luotId, phanKhuc])).rows[0].id;
    const tran = [15, 15, 15, 15, 10, 10, 10, 10]; let con = diem; const t = tran.map((x) => { const v = Math.min(x, con); con -= v; return v; });
    const hang = diem >= 70 ? 'A' : diem >= 40 ? 'B' : 'C';
    await d.admin.query(`INSERT INTO scout.lan_cham (ho_so_id, lan, t1,t2,t3,t4,t5,t6,t7,t8, diem_scout, hang, cho_xem_lai, ghi_chu_tieu_chi, nguon_thieu, cau_hinh) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,false,'{}'::jsonb,'[]'::jsonb,'{}')`, [hs, lan, ...t, diem, hang]);
    return hs;
  };
  /** doanh nghiệp: diem số = Đã chấm; null = Chờ xét (chờ soi); 'khong-nhan' | 'thieu' = trạng thái cuối không điểm. */
  const dn = async (luotId, diem, { phanKhuc = 'nha-hang', tuKhoa = null, web = null } = {}) => {
    const k = ++dem;
    const tt = typeof diem === 'number' ? 'Đã chấm' : diem === 'khong-nhan' ? 'Không nhận' : diem === 'thieu' ? 'Chưa đủ dữ liệu' : 'Chờ xét';
    const id = (await d.admin.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh, trang_thai) VALUES ($1,'maps',$2,'fnb',$3) RETURNING id`, [`maps:0xd${k}`, `DN ${k}`, tt])).rows[0].id;
    const cs = (await d.admin.query(
      `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, doanh_nghiep_id, tim_xong_luc, chi_tiet_luc, web_url)
       VALUES ($1,$2,$2,'https://www.google.com/maps/place/z',10.77,106.68,'fnb','q3-hcm',$3,$4,now(),now(),$5) RETURNING id`, [`0xe${k}`, `DN ${k}`, luotId, id, web])).rows[0].id;
    await d.admin.query(`INSERT INTO scout.co_so_luot (luot_id, co_so_id, la_moi, phan_khuc, tu_khoa) VALUES ($1,$2,true,$3,$4)`, [luotId, cs, phanKhuc, tuKhoa]);
    if (typeof diem === 'number') await cham(luotId, id, diem, { phanKhuc });
    else if (tt !== 'Chờ xét') await d.admin.query(`INSERT INTO scout.ho_so_soi (doanh_nghiep_id, luot_id, phan_khuc, trang_thai_soi, soi_du) VALUES ($1,$2,$3,'soi đủ',true)`, [id, luotId, phanKhuc]);
    return id;
  };
  const trinhDuyet = () => { const s = { mo: 0, dong: 0 }; return { s, moTrinhDuyet: async () => { s.mo++; return { ctx: { close: async () => { s.dong++; } }, page: { isClosed: () => false } }; } }; };
  try { await fn({ d, n_, mo, coSo, dn, cham, trinhDuyet }); } finally { await d.bo(); }
}

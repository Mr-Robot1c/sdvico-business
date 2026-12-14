// T-024 — gom cơ sở thành DOANH NGHIỆP (R41, ADR 0004 D2). Khoá = tên máy chủ của web + MỘT dấu hiệu khớp thứ hai; không có dấu hiệu → "chưa gộp".
// Phần chia nhóm là HÀM THUẦN (chiaNhomDoanhNghiep); phần DB (gomDoanhNghiep) tải lại cả nhóm cùng tên máy chủ rồi chia lại, nên chạy lại bao nhiêu lần cũng ra cùng kết quả.
// Chữ của web (vanBanWeb) do bước soi web đã đọc đưa vào: Agent 1 của lượt scout KHÔNG tự mở web (R70), nên ở đây không có mạng.
import { giaoDich } from '../chung/db.mjs';
import { tenChuanHoa, tenMien } from '../chung/chuan-hoa.mjs';
import { lanCoKhongLienHe } from '../chung/co-khong-lien-he.mjs';
import { trichLienHe, laLinkMangXaHoi } from './lien-he-web.mjs';

export const SO_CO_SO_KHAC_TEN_NGHI_DUNG_CHUNG = 3; // R41: từ 3 cơ sở khác tên trên cùng một tên máy chủ → tên máy chủ nghi dùng chung
const CHUA_GOP = 'chưa gộp';

// Các từ còn lại của tên sau khi bỏ cụm "tu_bo_khi_so_ten" (nhà hàng, quán...). Tên chuẩn hoá đã bỏ dấu.
export function tuCuaTen(ten, tuBo = []) {
  let s = ` ${tenChuanHoa(ten)} `;
  for (const c of tuBo.map(tenChuanHoa).filter(Boolean).sort((a, b) => b.length - a.length)) s = s.split(` ${c} `).join(' ');
  return new Set(s.split(' ').filter((w) => w.length >= 2));
}
const chungTu = (a, b) => [...a].some((w) => b.has(w));

// Các thành phần liên thông của đồ thị "chung ít nhất một từ tên". Trả mảng các mảng chỉ số.
function thanhPhanTheoTen(tu) {
  const cha = tu.map((_, i) => i);
  const goc = (i) => (cha[i] === i ? i : (cha[i] = goc(cha[i])));
  for (let i = 0; i < tu.length; i++) for (let j = i + 1; j < tu.length; j++) if (chungTu(tu[i], tu[j])) cha[goc(i)] = goc(j);
  const nhom = new Map();
  tu.forEach((_, i) => nhom.set(goc(i), [...(nhom.get(goc(i)) ?? []), i]));
  return [...nhom.values()];
}

// Dấu hiệu thứ hai (b): SĐT hoặc địa chỉ của cơ sở xuất hiện trên chính web đó.
export function webLietKeCoSo(cs, vanBan) {
  if (!vanBan) return false;
  const sdtTrenWeb = new Set(trichLienHe({ vanBan }).filter((l) => l.loai === 'sdt').map((l) => l.gia_tri));
  if ((cs.sdt ?? []).some((s) => sdtTrenWeb.has(s))) return true;
  const phanDau = tenChuanHoa(String(cs.diaChi ?? '').split(',')[0]);
  return phanDau.length >= 6 && ` ${tenChuanHoa(vanBan)} `.includes(` ${phanDau} `);
}

/**
 * dsCoSo: [{ id, ma, ten, diaChi, webUrl, sdt: [+84…], dangGiuKhoaWeb }]; opt: { tenMienNenTang, tenMienNghi:Set, tuBoKhiSoTen, vanBanWeb: Map<tên máy chủ, chữ> }
 * Trả { nhom: [{ khoa, loaiKhoa, coSoIds, chuaGop }], tenMienNghiMoi: [{ tenMayChu, lyDo }] }. Mỗi cơ sở thuộc đúng một nhóm.
 */
export function chiaNhomDoanhNghiep(dsCoSo, { tenMienNenTang, tenMienNghi = new Set(), tuBoKhiSoTen = [], vanBanWeb = new Map() } = {}) {
  const nhom = [];
  const tenMienNghiMoi = [];
  const rieng = (cs, chuaGop = false) => nhom.push({ khoa: `maps:${cs.ma}`, loaiKhoa: 'maps', coSoIds: [cs.id], chuaGop });
  const theoMay = new Map();
  for (const cs of dsCoSo) {
    const host = cs.webUrl ? tenMien(cs.webUrl) : null;
    if (!host || laLinkMangXaHoi(cs.webUrl, tenMienNenTang) || tenMienNghi.has(host)) { rieng(cs); continue; }
    theoMay.set(host, [...(theoMay.get(host) ?? []), cs]);
  }
  for (const [host, ds] of theoMay) {
    if (ds.length === 1) { nhom.push({ khoa: `web:${host}`, loaiKhoa: 'web', coSoIds: [ds[0].id], chuaGop: false }); continue; }
    const tu = ds.map((c) => tuCuaTen(c.ten, tuBoKhiSoTen));
    const tp = thanhPhanTheoTen(tu);
    if (ds.length >= SO_CO_SO_KHAC_TEN_NGHI_DUNG_CHUNG && tp.length >= SO_CO_SO_KHAC_TEN_NGHI_DUNG_CHUNG) { // trang danh bạ / bộ dựng web: thôi làm khoá
      tenMienNghiMoi.push({ tenMayChu: host, lyDo: `${tp.length} cơ sở khác tên cùng khai tên máy chủ này` });
      ds.forEach((c) => rieng(c));
      continue;
    }
    const cungTen = new Set(tp.filter((t) => t.length >= 2).flat());
    const web = [];
    ds.forEach((c, i) => {
      if (c.dangGiuKhoaWeb || cungTen.has(i) || webLietKeCoSo(c, vanBanWeb.get(host))) web.push(c);
      else rieng(c, true);
    });
    if (web.length) nhom.push({ khoa: `web:${host}`, loaiKhoa: 'web', coSoIds: web.map((c) => c.id), chuaGop: false });
  }
  return { nhom, tenMienNghiMoi };
}

const HOST_SQL = `lower(regexp_replace(substring(c.web_url from '://([^/:]+)'), '^www\\.', ''))`;

// Gom các cơ sở trong coSoIds (+ mọi cơ sở khác cùng tên máy chủ, vì kết quả của một cơ sở phụ thuộc cả nhóm). Ghi doanh_nghiep + co_so.doanh_nghiep_id.
// Cờ không liên hệ của bất kỳ cơ sở nào → doanh nghiệp Đã loại L4 (R68). Trả [{ id, khoa, coSoIds, soDiemKinhDoanh, chuaGop }].
export async function gomDoanhNghiep(pool, coSoIds, { cfgScout, cfgNganh, vanBanWeb = new Map() }) {
  return giaoDich(pool, async (c) => {
    const { rows: goc } = await c.query(`SELECT c.id, ${HOST_SQL} AS host FROM scout.co_so c WHERE c.id = ANY($1::bigint[])`, [coSoIds]);
    const hosts = [...new Set(goc.map((r) => r.host).filter(Boolean))];
    const { rows } = await c.query(
      `SELECT c.id, c.ma_dia_diem_maps AS ma, c.ten, c.dia_chi, c.web_url, c.nganh, d.khoa AS khoa_hien_tai
         FROM scout.co_so c LEFT JOIN scout.doanh_nghiep d ON d.id = c.doanh_nghiep_id
        WHERE c.id = ANY($1::bigint[]) OR ${HOST_SQL} = ANY($2::text[]) ORDER BY c.id`, [coSoIds, hosts]);
    const ids = rows.map((r) => r.id);
    const sdt = new Map();
    for (const l of (await c.query(`SELECT co_so_id, gia_tri FROM scout.lien_he WHERE loai = 'sdt' AND co_so_id = ANY($1::bigint[])`, [ids])).rows) sdt.set(l.co_so_id, [...(sdt.get(l.co_so_id) ?? []), l.gia_tri]);
    const tenMienNghi = new Set((await c.query('SELECT ten_may_chu FROM scout.ten_mien_nghi')).rows.map((r) => r.ten_may_chu));
    const ds = rows.map((r) => ({ id: r.id, ma: r.ma, ten: r.ten, diaChi: r.dia_chi, webUrl: r.web_url, sdt: sdt.get(r.id) ?? [], dangGiuKhoaWeb: r.khoa_hien_tai === `web:${tenMien(r.web_url ?? '')}` }));
    const kq = chiaNhomDoanhNghiep(ds, { tenMienNenTang: cfgScout.ten_mien_nen_tang, tenMienNghi, tuBoKhiSoTen: cfgNganh?.tu_bo_khi_so_ten ?? [], vanBanWeb });
    for (const m of kq.tenMienNghiMoi) await c.query('INSERT INTO scout.ten_mien_nghi (ten_may_chu, ly_do) VALUES ($1,$2) ON CONFLICT DO NOTHING', [m.tenMayChu, m.lyDo]);
    const theoId = new Map(rows.map((r) => [r.id, r]));
    const ra = [];
    for (const n of kq.nhom) {
      const dau = theoId.get(n.coSoIds[0]);
      const { rows: [dn] } = await c.query(
        `INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh, chua_gop, ghi_chu) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (khoa) DO UPDATE SET cap_nhat_luc = now(), chua_gop = EXCLUDED.chua_gop, ghi_chu = EXCLUDED.ghi_chu RETURNING id`,
        [n.khoa, n.loaiKhoa, dau.ten, dau.nganh, n.chuaGop, n.chuaGop ? CHUA_GOP : null]);
      await c.query('UPDATE scout.co_so SET doanh_nghiep_id = $2, cap_nhat_luc = now() WHERE id = ANY($1::bigint[]) AND doanh_nghiep_id IS DISTINCT FROM $2', [n.coSoIds, dn.id]);
      ra.push({ id: dn.id, khoa: n.khoa, coSoIds: n.coSoIds, soDiemKinhDoanh: n.coSoIds.length, chuaGop: n.chuaGop });
    }
    await lanCoKhongLienHe(c, ra.map((r) => r.id));
    return ra;
  });
}

// Hàng quét lại hạng B (R68, AC-140, AC-172): doanh nghiệp Đã chấm, lần chấm mới nhất hạng B từ đủ `sauNgay` ngày, KHÔNG có cơ sở nào mang cờ không liên hệ.
// Chỉ đọc DB: lập hàng không mở trang nào. bay: giờ hiện tại (đồng hồ giả trong test).
export async function hangQuetLai(db, { sauNgay, bay = new Date() }) {
  const { rows } = await db.query(
    `SELECT d.id AS doanh_nghiep_id, m.hang, m.cham_luc
       FROM scout.doanh_nghiep d
       JOIN LATERAL (SELECT lc.hang, lc.cham_luc FROM scout.ho_so_soi h JOIN scout.lan_cham lc ON lc.ho_so_id = h.id
                      WHERE h.doanh_nghiep_id = d.id ORDER BY lc.cham_luc DESC, lc.id DESC LIMIT 1) m ON true
      WHERE d.trang_thai = 'Đã chấm' AND m.hang = 'B' AND m.cham_luc <= $2::timestamptz - make_interval(days => $1::int)
        AND NOT EXISTS (SELECT 1 FROM scout.co_so c WHERE c.doanh_nghiep_id = d.id AND c.co_khong_lien_he)
      ORDER BY m.cham_luc, d.id`, [sauNgay, bay]);
  return rows;
}

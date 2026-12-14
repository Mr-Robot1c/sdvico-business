// T-094 / T-095 — IO của việc thu thông tin thương hiệu (37 NV39; ADR 0005 D12; 35 P-61…P-66b). Phần tính là hàm thuần ở `thuong-hieu.mjs`.
// - docThuongHieuTho(page): MỘT lần evaluate trên trang chủ ĐÃ tải, chỉ ĐỌC DOM; không yêu cầu mạng nào thêm, không mở trang, không tải CSS / manifest (P-65).
// - taiLogo(): bản sao logo, mặc định TẮT (`thuong_hieu.tai_logo`). Chỉ `layHttp` (không theo chuyển hướng), cùng tên miền, robots, nhịp, dừng khẩn, tối đa MỘT lần, không thử lại.
//   Bytes KHÔNG BAO GIỜ lấy từ phản hồi của Chrome và không chụp phần tử: test quét mã cấm các cách đó ở hai file thương hiệu.
// - ghiThuongHieu(): thay TRỌN bộ cũ của hồ sơ soi (hai bảng riêng, không đụng scout.ket_luan — R110).
import { kiemTraDungKhan, DungKhanError } from '../chung/dung-khan.mjs';
import { trongTenMien } from '../chung/mang-an-toan.mjs';
import { tenMien } from '../chung/chuan-hoa.mjs';
import { layHttp } from '../chung/mang-ghim.mjs';
import { nhanDangAnh } from '../../web/chung/anh.mjs';
import { robotsCho } from './doc-trang.mjs';
import { thuongHieuCuaDoanhNghiep, cungTrang, urlSach } from './thuong-hieu.mjs';

const TRAN_JSONLD = 50_000;

/** Đọc dữ liệu thô của thương hiệu từ trang chủ đã tải. `cfg` = khối `thuong_hieu` (chỉ lấy `mau_bien_ten`). */
export async function docThuongHieuTho(page, cfg) {
  return trongTenMien(page, () => page.evaluate(({ bienMau, tranJson }) => {
    const hien = (e) => e.checkVisibility?.({ checkVisibilityCSS: true }) ?? true;
    const cat = (v) => (typeof v === 'string' ? v.slice(0, 2000) : null); // trần số phần tử (20) và độ dài (2.000) ngay trong trang lạ, trước khi trả về Node
    const meta = (ten) => cat(document.querySelector(`meta[name="${ten}" i], meta[property="${ten}" i]`)?.getAttribute('content') ?? null);
    const jsonLd = [];
    for (const s of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 20)) {
      const t = s.textContent ?? '';
      if (t.length > tranJson) continue;
      let j; try { j = JSON.parse(t); } catch { continue; }
      const nut = Array.isArray(j) ? j : (Array.isArray(j?.['@graph']) ? j['@graph'] : [j]);
      for (const n of nut.slice(0, 20)) {
        if (jsonLd.length >= 20) break;
        const loai = [].concat(n?.['@type'] ?? []).map(String);
        if (!loai.some((x) => ['Organization', 'LocalBusiness', 'WebSite', 'Restaurant', 'Store', 'Corporation'].includes(x))) continue;
        const lg = n.logo; const logo = typeof lg === 'string' ? lg : (typeof lg?.url === 'string' ? lg.url : null);
        jsonLd.push({ loai: cat(loai.join(',')), name: cat(n.name), logo: cat(logo) });
      }
    }
    const goc = getComputedStyle(document.documentElement);
    const bien = {};
    for (const ten of bienMau) { const v = cat(goc.getPropertyValue(ten).trim()); if (v) bien[ten] = v; }
    const dau = document.querySelector('header, [role=banner]') ?? document.body?.firstElementChild ?? null;
    const nen = (e) => (e ? getComputedStyle(e).backgroundColor : null);
    const nut = [...document.querySelectorAll('button, a.btn, a.button, input[type=submit], [role=button]')].find(hien) ?? null;
    let logoDau = null;
    if (dau) {
      for (const a of dau.querySelectorAll('a[href]')) {
        let u; try { u = new URL(a.href); } catch { continue; }
        if (u.origin !== location.origin || (u.pathname !== '/' && u.pathname !== '')) continue;
        const img = a.querySelector('img');
        if (img && hien(img)) { logoDau = { src: cat(img.currentSrc || img.src || null), alt: cat(img.getAttribute('alt')) }; break; }
      }
    }
    const bieuTuong = [...document.querySelectorAll('link[rel~="apple-touch-icon" i], link[rel~="icon" i]')].slice(0, 20).map((l) => ({ rel: /apple-touch-icon/i.test(l.getAttribute('rel')) ? 'apple-touch-icon' : 'icon', href: cat(l.href) }));
    return {
      themeColor: meta('theme-color'), siteName: meta('og:site_name'), moTa: meta('description'), tieuDe: cat(document.title ?? '') ?? '',
      jsonLd, bienMau: bien, nenDau: cat(nen(dau)), nenNut: cat(nen(nut)), logoDau, bieuTuong
    };
  }, { bienMau: cfg.mau_bien_ten, tranJson: TRAN_JSONLD }));
}

/**
 * Tải bản sao logo. Trả { daTai, anh|null, lyDo|null }. `daTai` = đã gửi yêu cầu lấy FILE (để đếm "số lần tải file logo", AC-262/268).
 * E: { pool, cfg, nhip, kiem, mang }. Bất kỳ điều kiện nào không đạt → anh = null (giữ địa chỉ, "chưa lưu được bản sao").
 */
export async function taiLogo(E, { logoUrl, web, boNhoRobots = new Map() }) {
  const th = E.cfg.thuong_hieu;
  const bo = (lyDo, daTai = false) => ({ daTai, anh: null, lyDo });
  if (!th.tai_logo) return bo('khoa_tat');
  const u = urlSach(logoUrl);
  if (!u) return bo('dia_chi_sai');
  if (tenMien(u) !== tenMien(web)) return bo('khac_ten_mien'); // 0 yêu cầu
  const tran = th.logo_toi_da_kb * 1024;
  await kiemTraDungKhan(E.pool);
  if (!(await E.kiem(u)).ok) return bo('khong_cho_phep');
  if (!(await robotsCho(u, { kiem: E.kiem, boNho: boNhoRobots, ...E.mang }))) return bo('robots_cam');
  await E.nhip.cho(u);
  let r;
  try {
    r = await layHttp(u, { toiDaByte: tran + 1, timeoutMs: 15000, hanTongMs: th.han_tai_tong_giay * 1000, headers: { accept: 'image/png,image/jpeg,image/webp' }, ...E.mang });
  } catch (e) {
    if (e instanceof DungKhanError) throw e;
    return bo('loi_tai', true);
  }
  if (r.status !== 200) return bo('ma_tra_loi', true); // kể cả 3xx: KHÔNG theo chuyển hướng
  if (r.body.length > tran) return bo('qua_lon', true); // nhận đủ trần + 1 byte → bỏ cả file
  const kq = nhanDangAnh(r.body, { toiDaByte: tran, canhToiDa: th.logo_canh_toi_da }); // theo NỘI DUNG file, không tin đuôi hay Content-Type
  if (!kq.ok) return bo(kq.ma_loi, true);
  return { daTai: true, anh: { loai: kq.loai, rong: kq.rong, cao: kq.cao, du_lieu: kq.du_lieu }, lyDo: null };
}

/** Thay TRỌN bộ thương hiệu + bản sao logo của hồ sơ soi (một giao dịch). `logo` = { loai, rong, cao, du_lieu } hoặc null. */
export async function ghiThuongHieu(pool, hoSoId, dong, logo = null) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('DELETE FROM scout.thuong_hieu WHERE ho_so_id = $1', [hoSoId]);
    await c.query('DELETE FROM scout.logo WHERE ho_so_id = $1', [hoSoId]);
    for (const d of dong) {
      await c.query(
        `INSERT INTO scout.thuong_hieu (ho_so_id, thu, gia_tri, ca_vang, muc_chung_cu, nguon_so, link, ngay_xem) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [hoSoId, d.thu, d.gia_tri, d.ca_vang, d.muc_chung_cu, d.nguon_so, d.link, d.ngay_xem]);
    }
    if (logo) await c.query('INSERT INTO scout.logo (ho_so_id, loai, rong, cao, du_lieu) VALUES ($1,$2,$3,$4,$5)', [hoSoId, logo.loai, logo.rong, logo.cao, logo.du_lieu]);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { c.release(); }
}

/**
 * Điểm vào của soi-web: tính sáu dòng, (tuỳ khoá) tải logo, ghi. KHÔNG làm hỏng việc soi: lỗi ngoài DungKhanError chỉ được ghi nhật ký.
 * doc: { coWebRieng, truyCap, webUrl, trangChu, thuongHieuTho }. Trả { soLanTaiLogo }.
 */
export async function thuThuongHieu(E, { hoSoId, cs, doc, ngayXem, log }) {
  try {
    let coWebRieng = doc.coWebRieng;
    if (coWebRieng) { // 35 P-66b: web trùng một liên hệ facebook / zalo của cơ sở → không phải web riêng
      const { rows } = await E.pool.query(`SELECT gia_tri FROM scout.lien_he WHERE co_so_id = $1 AND loai IN ('facebook', 'zalo')`, [cs.id]);
      if (rows.some((r) => cungTrang(doc.webUrl, r.gia_tri))) coWebRieng = false;
    }
    const dong = thuongHieuCuaDoanhNghiep({ coWebRieng, truyCap: doc.truyCap, tho: doc.thuongHieuTho ?? null, web: doc.webUrl, trangUrl: doc.trangChu, ngayXem, cfg: E.cfg.thuong_hieu });
    let logo = null; let daTai = 0;
    const dLogo = dong.find((d) => d.thu === 'logo');
    if (dLogo?.gia_tri) {
      // Lần soi trước hỏng SAU khi đã ghi (hồ sơ còn dở, bước web chưa đánh dấu xong) mà bản sao logo đã có → dùng lại, KHÔNG tải lần hai (35 §3.8 b).
      const { rows: [cu] } = await E.pool.query('SELECT loai, rong, cao, du_lieu FROM scout.logo WHERE ho_so_id = $1', [hoSoId]);
      const kq = cu && E.cfg.thuong_hieu.tai_logo ? { daTai: false, anh: cu, lyDo: null } : await taiLogo(E, { logoUrl: dLogo.gia_tri, web: doc.webUrl });
      if (kq.daTai) daTai = 1;
      logo = kq.anh;
      if (E.cfg.thuong_hieu.tai_logo) await log('tai_logo', logo ? 'đã lưu bản sao logo' : `chưa lưu được bản sao logo (${kq.lyDo})`, { da_tai: kq.daTai, ly_do: kq.lyDo });
    }
    await ghiThuongHieu(E.pool, hoSoId, dong, logo);
    return { soLanTaiLogo: daTai };
  } catch (e) {
    if (e instanceof DungKhanError) throw e;
    await log('thuong_hieu_loi', 'không ghi được thông tin thương hiệu (việc soi vẫn tiếp tục)', { loi: String(e.code ?? e.name) }, 'canh_bao');
    return { soLanTaiLogo: 0 };
  }
}

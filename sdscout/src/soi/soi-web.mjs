// T-025 — soi web của MỘT doanh nghiệp: đọc web một lần (do-web), suy W1–W9 (suy-w), ghi kết luận + liên hệ, đánh dấu bước đã xong (ADR 0004 D4).
// Liên hệ lấy từ trang CHỦ và trang LIÊN HỆ đã mở; KHÔNG trích liên hệ trên trang tuyển dụng, kể cả web của chính doanh nghiệp (AC-180, R60, 33 P-23a).
import { chuanHoaUrl } from '../chung/chuan-hoa.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { ngayVn } from '../chung/gio-vn.mjs';
import { trichLienHe, laLinkMangXaHoi } from '../tim/lien-he-web.mjs';
import { themLienHe } from '../tim/luu.mjs';
import { docWeb } from './do-web.mjs';
import { suyW } from './suy-w.mjs';
import { thuThuongHieu } from './thu-thuong-hieu.mjs';
import { ghiKetLuan, datBuocDaXong, datNguonSoi, docHoSoSoi } from './luu-soi.mjs';

const TRANG_LAY_LIEN_HE = new Set(['trang_chu', 'lien_he']); // tuyen_dung, tin_tuc, he_thong, dang_nhap: KHÔNG

/**
 * E: như docWeb + { khoaHmac, luotId }. cs: { id, web_url, link_maps }. Trả:
 *  { boQua: true }                               hồ sơ đã soi web (soi tiếp không đọc lại)
 *  { choThuLai: true, lyDo }                     lần thử đầu hỏng: hẹn lần 2 sau k2_thu_lai_sau_phut (caller xếp lịch)
 *  { ketLuan, trang }                            xong; trang = [{ url, mucDich, vanBan }] để bước AI dùng NGAY trong bộ nhớ (không lưu chữ trang)
 */
export async function soiWeb(E, { hoSoId, cs, ngayXem = ngayVn(new Date()) }) {
  const { pool, cfgNganh, cfgDiem } = E;
  const hs = await docHoSoSoi(pool, hoSoId);
  if (hs.buoc_da_xong?.web) return { boQua: true };
  const log = (loai, noiDung, chiTiet, muc = 'info') => ghiNhatKy(pool, { luotId: hs.luot_id, agent: 'soi', loai, muc, noiDung: `hồ sơ ${hoSoId}: ${noiDung}`, chiTiet });
  const web = chuanHoaUrl(cs.web_url ?? '');
  const coWebRieng = !!web && !laLinkMangXaHoi(web);
  const doc = { linkMaps: cs.link_maps, ngayXem, coWebRieng, webUrl: web, truyCap: 'duoc', trang: [], zaloChinhThuc: [] };
  let trang = [];
  if (coWebRieng) {
    const lanTruoc = hs.nguon?.web_lan_thu ?? 0;
    const kq = await docWeb({ ...E, luotId: hs.luot_id }, { webUrl: web, lanTruoc, log });
    if (kq.trangThai === 'cho_thu_lai') { await datNguonSoi(pool, hoSoId, 'web_lan_thu', lanTruoc + 1); return { choThuLai: true, lyDo: kq.lyDo }; }
    if (kq.trangThai === 'khong_truy_cap') { doc.truyCap = 'khong'; await datNguonSoi(pool, hoSoId, 'web_lan_thu', lanTruoc + 1); }
    else {
      Object.assign(doc, kq.doc);
      trang = kq.doc.trang.map((t) => ({ url: t.url, mucDich: t.mucDich, vanBan: t.vanBan }));
      for (const t of kq.doc.trang.filter((x) => TRANG_LAY_LIEN_HE.has(x.mucDich))) {
        for (const l of trichLienHe(t, { emailMienPhi: E.cfg.lien_he.email_mien_phi })) {
          await themLienHe(pool, { coSoId: cs.id, loai: l.loai, giaTri: l.gia_tri, loaiLienHe: l.loai_lien_he, nguon: 'web', url: t.url, khoaHmac: E.khoaHmac });
        }
      }
    }
  }
  const { rows: zalo } = await pool.query(
    `SELECT n.url AS nguon_url FROM scout.lien_he l JOIN scout.lien_he_nguon n ON n.lien_he_id = l.id WHERE l.co_so_id = $1 AND l.loai = 'zalo' AND l.dung_duoc ORDER BY l.id LIMIT 1`, [cs.id]);
  doc.zaloChinhThuc = zalo.map((z) => ({ nguonUrl: z.nguon_url }));
  await thuThuongHieu(E, { hoSoId, cs, doc, ngayXem, log }); // F-003: bảng riêng, không vào ket_luan / mảng `trang` của bước AI (37 R110)
  const ketLuan = suyW(doc, { cfgNganh, cfgDiem });
  // AC-184: đọc lại web thì bộ kết quả MỚI thay bộ cũ (một bộ W cho một hồ sơ; W9 / dấu hiệu hoạt động có thể đổi link giữa hai lần đọc).
  await pool.query(`DELETE FROM scout.ket_luan WHERE ho_so_id = $1 AND (ma ~ '^W[1-9]$' OR ma IN ('dau_hieu_hoat_dong', 'N1'))`, [hoSoId]);
  for (const k of ketLuan) await ghiKetLuan(pool, hoSoId, k);
  await datBuocDaXong(pool, hoSoId, 'web', { luc: new Date().toISOString(), co_web: coWebRieng, truy_cap: doc.truyCap });
  await log('soi_web', `W1–W9 xong (${coWebRieng ? (doc.truyCap === 'duoc' ? `${trang.length} trang` : 'web không truy cập được') : 'không có web riêng'})`, { so_ket_luan: ketLuan.length });
  return { ketLuan, trang };
}

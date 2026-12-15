// Xoá liên hệ theo yêu cầu (R26, NV10) và dọn theo hạn lưu (R24, R25, NV11). SQL chỉ dùng tham số.
import { readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { giaoDich } from './db.mjs';
import { chuanHoaSdt, chuanHoaEmail, chuanHoaZalo, chuanHoaFacebookTrang, chuanHoaUrl } from './chuan-hoa.mjs';
import { dauBam } from './dau-bam.mjs';
import { lanCoKhongLienHe } from './co-khong-lien-he.mjs';

// Nhận SĐT / email / link Zalo / link Facebook Trang / URL. Trả { gia_tri } đã chuẩn hoá hoặc null.
export function chuanHoaGiaTriXoa(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (s.includes('@')) return chuanHoaEmail(s);
  if (/^https?:\/\//i.test(s)) return chuanHoaZalo(s)?.gia_tri ?? chuanHoaFacebookTrang(s) ?? chuanHoaUrl(s);
  return chuanHoaSdt(s);
}

// Xoá MỌI liên hệ + ảnh của cơ sở khớp giá trị; lưu dấu băm (không lưu bản thô); đặt cờ không liên hệ.
// Không có cơ sở khớp -> vẫn lưu dấu băm (H8).
export async function xoaLienHe(pool, giaTri, { khoaHmac, thuMucAnh = null, thuMucXuat = null, nhanLuc = new Date() }) {
  const gt = chuanHoaGiaTriXoa(giaTri);
  if (!gt) throw new Error('Giá trị không hợp lệ (cần SĐT, email hoặc URL)');
  return thucHienXoa(pool, { khoaHmac, thuMucAnh, thuMucXuat, nhanLuc, giaTriGoc: gt });
}

// Xoá theo MÃ CƠ SỞ (chủ đưa mã cơ sở thay vì SĐT/email): cùng mọi hệ quả như xoaLienHe, hàm dùng chung.
export async function xoaLienHeTheoCoSo(pool, coSoId, { khoaHmac, thuMucAnh = null, thuMucXuat = null, nhanLuc = new Date() }) {
  if (!Number.isInteger(coSoId) || coSoId <= 0) throw new Error('Mã cơ sở không hợp lệ');
  const { rows } = await pool.query('SELECT 1 FROM scout.co_so WHERE id = $1', [coSoId]);
  if (!rows.length) throw new Error(`Không có cơ sở ${coSoId}`);
  return thucHienXoa(pool, { khoaHmac, thuMucAnh, thuMucXuat, nhanLuc, coSoIds: [coSoId] });
}

async function thucHienXoa(pool, { khoaHmac, thuMucAnh, thuMucXuat, nhanLuc, giaTriGoc = null, coSoIds = null }) {
  return giaoDich(pool, async (c) => {
    let cs = coSoIds ? coSoIds.map((co_so_id) => ({ co_so_id })) : (await c.query('SELECT DISTINCT co_so_id FROM scout.lien_he WHERE gia_tri = $1', [giaTriGoc])).rows;
    // R68 / AC-173: yêu cầu xoá có hiệu lực ở cấp DOANH NGHIỆP — mở rộng ra mọi cơ sở cùng doanh nghiệp, xoá kết luận (kèm đoạn trích) của mọi hồ sơ soi.
    const { rows: dnRows } = await c.query('SELECT DISTINCT doanh_nghiep_id FROM scout.co_so WHERE id = ANY($1::bigint[]) AND doanh_nghiep_id IS NOT NULL', [cs.map((x) => x.co_so_id)]);
    const dnIds = dnRows.map((r) => r.doanh_nghiep_id);
    if (dnIds.length) {
      cs = (await c.query('SELECT id AS co_so_id FROM scout.co_so WHERE id = ANY($1::bigint[]) OR doanh_nghiep_id = ANY($2::bigint[]) ORDER BY id', [cs.map((x) => x.co_so_id), dnIds])).rows;
      await c.query('DELETE FROM scout.ket_luan WHERE ho_so_id IN (SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id = ANY($1::bigint[]))', [dnIds]);
      for (const t of ['thuong_hieu', 'logo']) await c.query(`DELETE FROM scout.${t} WHERE ho_so_id IN (SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id = ANY($1::bigint[]))`, [dnIds]); // F-003: thương hiệu + bản sao logo (37 AC-262)
    }
    const hashes = new Set(giaTriGoc ? [dauBam(giaTriGoc, khoaHmac)] : []);
    let soXoa = 0;
    for (const { co_so_id } of cs) {
      const { rows: lh } = await c.query('SELECT gia_tri FROM scout.lien_he WHERE co_so_id = $1', [co_so_id]);
      for (const l of lh) hashes.add(dauBam(l.gia_tri, khoaHmac));
      soXoa += (await c.query('DELETE FROM scout.lien_he WHERE co_so_id = $1', [co_so_id])).rowCount;
      await c.query('UPDATE scout.co_so SET co_khong_lien_he = true, co_sdt_the = NULL, cap_nhat_luc = now() WHERE id = $1', [co_so_id]);
      if (thuMucAnh) rmSync(join(thuMucAnh, String(co_so_id)), { recursive: true, force: true });
    }
    if (dnIds.length) await lanCoKhongLienHe(c, dnIds); // doanh nghiệp còn nguyên bản ghi, chỉ ẩn (Đã loại L4)
    for (const h of hashes) await c.query('INSERT INTO scout.dau_bam_xoa (dau_bam) VALUES ($1) ON CONFLICT DO NOTHING', [h]);
    // R37 / AC-65: mọi file xuất tạo trước lúc này có thể chứa liên hệ -> xoá (chủ xuất lại được từ DB)
    const soFileXuat = thuMucXuat ? xoaMoiFile(thuMucXuat) : 0;
    const { rows: [yc] } = await c.query(
      `INSERT INTO scout.yeu_cau_xoa (nhan_luc, so_co_so, so_lien_he_da_xoa, so_file_xuat_da_xoa) VALUES ($1,$2,$3,$4) RETURNING id`,
      [nhanLuc, cs.length, soXoa, soFileXuat]);
    await c.query(`INSERT INTO scout.nhat_ky (agent, loai, muc, noi_dung) VALUES ('cli', 'xoa_lien_he', 'info', $1)`,
      [`yêu cầu xoá ${yc.id}: ${cs.length} cơ sở khớp, ${soXoa} liên hệ đã xoá, ${soFileXuat} file xuất đã xoá, ${hashes.size} dấu băm lưu`]);
    return { yeuCauId: yc.id, coSo: cs.length, lienHeDaXoa: soXoa, soFileXuat, dauBam: hashes.size };
  });
}

function xoaMoiFile(thuMuc) {
  if (!existsSync(thuMuc)) return 0;
  let n = 0;
  for (const t of readdirSync(thuMuc, { withFileTypes: true })) if (t.isFile()) { rmSync(join(thuMuc, t.name)); n++; }
  return n;
}

// Yêu cầu chỉ "xong" khi DB đã xoá VÀ bản sao lưu cũ đã bị thay (P-14); gọi sau khi chụp sao lưu thành công.
export async function danhDauYeuCauXong(pool, id, xongLuc = new Date()) {
  await pool.query('UPDATE scout.yeu_cau_xoa SET xong_luc = $2 WHERE id = $1', [id, xongLuc]);
}

// AC-63: số giờ (làm tròn xuống) từ lúc nhận tới lúc xong, hoặc tới `bay` nếu chưa xong.
export function soGioXuLy(yc, bay = new Date()) {
  return Math.floor(((yc.xong_luc ?? bay).getTime() - yc.nhan_luc.getTime()) / 3600_000);
}
export function trangThaiYeuCau(yc, bay = new Date()) {
  return yc.xong_luc ? 'xong' : `đang xử lý (${soGioXuLy(yc, bay)} giờ)`;
}
export function soYeuCauQuaHan(dsYc, bay = new Date(), tranGio = 72) {
  return dsYc.filter((y) => soGioXuLy(y, bay) > tranGio).length;
}

function donFile(thuMuc, ngay, thu) {
  let n = 0;
  if (!existsSync(thuMuc)) return 0;
  const han = Date.now() - ngay * 86400_000;
  const duyet = (d) => {
    for (const t of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, t.name);
      if (t.isDirectory()) duyet(p);
      else if (statSync(p).mtimeMs < han) { n++; if (!thu) rmSync(p); }
    }
  };
  duyet(thuMuc);
  return n;
}

// thu = true: chỉ đếm, không xoá. thuMuc = { anh: [...], phienAi: [...], xuat: [...] } — CHỈ các thư mục của SDScout.
const HO_SO_QUA_HAN = `(SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id IN (SELECT doanh_nghiep_id FROM scout.ho_so_soi GROUP BY doanh_nghiep_id HAVING max(tao_luc) < now() - make_interval(months => $1)))`;
export async function donTheoHanLuu(pool, han, { thuMuc = {}, thu = false, xoaHoSoSoi = true } = {}) {
  const sql = {
    lienHe: `FROM scout.lien_he WHERE loai_lien_he = 'co_the_ca_nhan' AND co_so_id IN
               (SELECT co_so_id FROM scout.co_so_luot GROUP BY co_so_id HAVING max(thay_luc) < now() - make_interval(months => $1))`,
    nhatKy: `FROM scout.nhat_ky WHERE tao_luc < now() - make_interval(days => $1)`,
    // R74 / AC-195: hạn tính từ lần soi GẦN NHẤT của doanh nghiệp (max tao_luc các hồ sơ soi của nó): doanh nghiệp quét lại trong hạn thì mốc tính lại.
    ketLuan: `FROM scout.ket_luan WHERE ho_so_id IN ${HO_SO_QUA_HAN}`,
    lanCham: `FROM scout.lan_cham WHERE ho_so_id IN ${HO_SO_QUA_HAN}`,
    hoSo: `FROM scout.ho_so_soi WHERE id IN ${HO_SO_QUA_HAN}`
  };
  const coHoSo = han.ho_so_soi_thang != null; // null = chưa đặt hạn lưu: KHÔNG xoá gì của hồ sơ soi (R74)
  const dem = async (q, th) => (await pool.query(`SELECT count(*)::int AS n ${q}`, [th])).rows[0].n;
  const kq = { lienHeCaNhan: await dem(sql.lienHe, han.lien_he_ca_nhan_thang), nhatKy: await dem(sql.nhatKy, han.nhat_ky_ngay), chuaDatHanHoSoSoi: !coHoSo, ketLuanQuaHan: coHoSo ? await dem(sql.ketLuan, han.ho_so_soi_thang) : 0, lanChamQuaHan: coHoSo ? await dem(sql.lanCham, han.ho_so_soi_thang) : 0, hoSoSoiQuaHan: coHoSo ? await dem(sql.hoSo, han.ho_so_soi_thang) : 0, hoSoSoiDaXoa: false, anh: 0, phienAi: 0, fileXuat: 0 };
  if (!thu) {
    await pool.query(`DELETE ${sql.lienHe}`, [han.lien_he_ca_nhan_thang]);
    await pool.query(`DELETE ${sql.nhatKy}`, [han.nhat_ky_ngay]);
    if (coHoSo) {
      // T-050: worker KHÔNG DELETE trực tiếp lan_cham / ho_so_soi; chỉ gọi hàm hẹp (SECURITY DEFINER, sàn 6 tháng, không xoá doanh_nghiep / co_so). Hàm tự từ chối số null / dưới sàn.
      if (xoaHoSoSoi) {
        const { rows: [r] } = await pool.query('SELECT * FROM scout.don_ho_so_soi_qua_han($1)', [han.ho_so_soi_thang]);
        kq.hoSoSoiDaXoa = true;
        Object.assign(kq, { lanChamDaXoa: r.lan_cham_da_xoa, ketLuanDaXoa: r.ket_luan_da_xoa, hoSoDaXoa: r.ho_so_da_xoa });
      } else {
        await pool.query(`DELETE ${sql.ketLuan}`, [han.ho_so_soi_thang]); // chỉ đoạn trích (quyền DELETE sẵn có trên ket_luan)
        for (const t of ['thuong_hieu', 'logo']) await pool.query(`DELETE FROM scout.${t} WHERE ho_so_id IN ${HO_SO_QUA_HAN}`, [han.ho_so_soi_thang]); // F-003
      }
    }
  }
  for (const d of thuMuc.anh ?? []) kq.anh += donFile(d, han.anh_ngay, thu);
  for (const d of thuMuc.phienAi ?? []) kq.phienAi += donFile(d, han.phien_ai_ngay, thu);
  for (const d of thuMuc.xuat ?? []) kq.fileXuat += donFile(d, han.file_xuat_ngay, thu);
  return kq;
}

// R21: gỡ liên hệ đã trích từ một TÊN MIỀN không phải tên miền web cơ sở đã khai (vd web bị chuyển hướng sang trang lạ trước khi có luật cùng-tên-miền).
// Chỉ xoá dòng liên hệ có nguon_url thuộc `mienNguon` VÀ khác tên miền web_url của đúng cơ sở đó. Không đặt cờ không-liên-hệ, không đụng ảnh/phiếu (cơ sở không yêu cầu xoá).
// F-14a: MẶC ĐỊNH CHỈ ĐẾM (thu = true); xoá thật phải truyền thu: false (CLI: --xac-nhan). TỪ CHỐI tên miền là nguồn hợp lệ chung (Google Maps, mạng xã hội, tên miền lưu trữ chung)
// và tên miền là web đã khai của BẤT KỲ cơ sở nào (đó là nguồn hợp lệ của cơ sở đó).
const NGUON_CHUNG = /(^|\.)(google\.[a-z.]+|goo\.gl|g\.page|maps\.app\.goo\.gl|facebook\.com|fb\.com|fb\.me|instagram\.com|zalo\.me|tiktok\.com|youtube\.com|youtu\.be|linkedin\.com|twitter\.com|x\.com|pinterest\.com|blogspot\.com|wordpress\.com|wixsite\.com|business\.site|tinyurl\.com|bit\.ly|linktr\.ee)$/;
export async function goLienHeSaiNguon(pool, mienNguon, { thu = true } = {}) {
  const mien = String(mienNguon).toLowerCase().replace(/^www\./, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(mien)) throw new Error('Tên miền nguồn không hợp lệ');
  if (NGUON_CHUNG.test(mien)) throw new Error(`${mien} là nguồn chung hợp lệ (Maps/mạng xã hội/lưu trữ chung): không gỡ theo tên miền`);
  const { rows: [{ n: laWebCoSo }] } = await pool.query(`SELECT count(*)::int AS n FROM scout.co_so WHERE lower(regexp_replace(substring(web_url from '://([^/:]+)'), '^www\\.', '')) = $1`, [mien]);
  if (laWebCoSo > 0) throw new Error(`${mien} là web đã khai của ${laWebCoSo} cơ sở: là nguồn hợp lệ, không gỡ theo tên miền`);
  return giaoDich(pool, async (c) => {
    const { rows } = await c.query(
      `SELECT l.id, l.co_so_id FROM scout.lien_he l JOIN scout.co_so s ON s.id = l.co_so_id
        WHERE lower(regexp_replace(substring(l.nguon_url from '://([^/:]+)'), '^www\\.', '')) = $1
          AND coalesce(lower(regexp_replace(substring(s.web_url from '://([^/:]+)'), '^www\\.', '')), '') <> $1`, [mien]);
    if (!thu && rows.length) {
      await c.query('DELETE FROM scout.lien_he WHERE id = ANY($1::bigint[])', [rows.map((r) => r.id)]);
      await c.query(`INSERT INTO scout.nhat_ky (agent, loai, muc, noi_dung) VALUES ('cli', 'go_lien_he_sai_nguon', 'info', $1)`,
        [`R21: gỡ ${rows.length} liên hệ trích từ tên miền ${mien} (khác tên miền web đã khai) của ${new Set(rows.map((r) => r.co_so_id)).size} cơ sở`]);
    }
    return { soLienHe: rows.length, soCoSo: new Set(rows.map((r) => r.co_so_id)).size };
  });
}

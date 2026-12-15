// T-031 — `scout chay soi`: gom doanh nghiệp → soi web (MỘT lần) → bước AI → cổng lọc → chấm → Hoàn tất khi đầy đủ (ADR 0004 D7b, R69–R72).
// Nhiều luồng (≤ soi.so_luong_toi_da) dùng CHUNG một NhipTenMien: hai yêu cầu liên tiếp tới cùng tên miền cách nhau ≥ 3 giây dù thuộc luồng nào (AC-178), và
// không hai luồng cùng làm việc với MỘT tên miền (khoá theo tên miền). Phép đo W4 có khoá riêng toàn máy. KHÔNG cắt ngang doanh nghiệp đang soi: `toiDaPhut` chỉ chặn
// việc NHẬN doanh nghiệp mới; thời gian mục tiêu của lượt không tham gia điều kiện dừng nào (QD-027, AC-182). Chữ trên web là DỮ LIỆU (R29).
import { napScout, napNganh, napDiemScout } from '../chung/cau-hinh.mjs';
import { canBiMat } from '../chung/env.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { DungKhanError, kiemTraDungKhan } from '../chung/dung-khan.mjs';
import { kiemTraUrlCongCong, chanMangNoiBo } from '../chung/mang-an-toan.mjs';
import { moChromeSoi } from '../chung/trinh-duyet.mjs';
import { NhipTenMien } from '../chung/nhip-ten-mien.mjs';
import { moLanChay, dongLanChay } from '../chung/lan-chay.mjs';
import { chuanHoaUrl, tenMien } from '../chung/chuan-hoa.mjs';
import { ngayVn } from '../chung/gio-vn.mjs';
import { laLinkMangXaHoi } from '../tim/lien-he-web.mjs';
import { gomDoanhNghiep } from '../tim/gom-doanh-nghiep.mjs';
import { chayAi } from './ai.mjs';
import { soiWeb } from './soi-web.mjs';
import { chayBuocAi, kiemTranAi, TranAiError } from './buoc-ai.mjs';
import { NGUON_CHUA_MO_LAT_1 } from './diem-scout.mjs';
import { taoHoSoSoi, datTrangThaiSoi, datNguonSoi, docHoSoSoi, xetVaLuuCongLoc, chamHoSo, ghiKetLuanMaps } from './luu-soi.mjs';
import { dsDoanhNghiepTrongLuot, xetKetThuc, thoiGianLuot } from './tien-do.mjs';
import { bacTheoDoanhNghiep } from '../tim/bac-uu-tien.mjs';

const GUI = 'soi';
const LOAI_AI = ['ai_tin_tuyen_dung_web', 'ai_trang_web'];
const ngu = (ms) => new Promise((r) => setTimeout(r, ms));

// Khoá lần lượt theo khoá chuỗi (tên miền, hoặc 'w4'): ai đến trước làm trước, không bao giờ hai việc cùng khoá chạy chồng nhau.
export class KhoaTheoTen {
  constructor() { this.hang = new Map(); }
  async giu(ten, fn) {
    const truoc = this.hang.get(ten) ?? Promise.resolve();
    let xong;
    this.hang.set(ten, new Promise((r) => { xong = r; }));
    await truoc;
    try { return await fn(); } finally { xong(); }
  }
}

async function trinhDuyetMacDinh(cfg) {
  const { browser } = await moChromeSoi(cfg);
  return {
    async taoNguCanh(loai) {
      const m = cfg.danh_gia.man_hinh[loai];
      const opt = { locale: 'vi-VN', timezoneId: cfg.mui_gio, viewport: { width: m.rong, height: m.cao } };
      if (loai === 'dien_thoai') Object.assign(opt, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const ctx = await browser.newContext(opt);
      const dem = await chanMangNoiBo(ctx);
      return { ctx, dem };
    },
    dong: () => browser.close()
  };
}

// Cơ sở dùng để soi web của doanh nghiệp: cơ sở có web riêng (không phải mạng xã hội / nền tảng) đầu tiên; không có thì cơ sở đầu.
async function chonCoSoSoi(pool, doanhNghiepId) {
  const { rows } = await pool.query('SELECT id, web_url, link_maps FROM scout.co_so WHERE doanh_nghiep_id = $1 ORDER BY id', [doanhNghiepId]);
  const web = (c) => { const u = chuanHoaUrl(c.web_url ?? ''); return u && !laLinkMangXaHoi(u) ? u : null; };
  return rows.find((c) => web(c)) ?? rows[0] ?? null;
}

// Soi MỘT doanh nghiệp tới cùng. Trả { ketThuc: 'da_loai' | 'xong', trangThaiDn } | { choThuLai: true, denLuc }. Ném DungKhanError khi dừng khẩn.
async function soiMotDoanhNghiep(E, dn) {
  const { pool, cfg, cfgNganh, cfgDiem, luot, ngayXem } = E;
  // Doanh nghiệp đã bị gộp vào doanh nghiệp khác (không còn cơ sở nào trong lượt): không phải việc của lần này, doanh nghiệp gộp đã vào hàng đợi.
  if (!(await pool.query('SELECT 1 FROM scout.co_so WHERE doanh_nghiep_id = $1 LIMIT 1', [dn.id])).rowCount) return { daGop: true };
  const hoSo = dn.ho_so_id ? await docHoSoSoi(pool, dn.ho_so_id) : await taoHoSoSoi(pool, { doanhNghiepId: dn.id, luotId: luot.id, phanKhuc: dn.phan_khuc });
  const hoSoId = hoSo.id;
  const log = (loai, noiDung, chiTiet, muc = 'info') => ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai, muc, noiDung: `doanh nghiệp ${dn.id}: ${noiDung}`, chiTiet });
  await datTrangThaiSoi(pool, hoSoId, 'đang soi');
  await ghiKetLuanMaps(pool, hoSoId, dn.id, ngayXem); // AC-149 / AC-104: trạng thái hồ sơ Maps Agent 1 đã đọc → kết luận maps_trang_thai
  const congLoc = (webDocXong) => xetVaLuuCongLoc(pool, dn.id, { hoSoId, ngayXet: ngayXem, cfgNganh, cfgDiem, cfgScout: cfg, webDocXong });

  // 1. Cổng lọc trước khi mở web: doanh nghiệp đã có bằng chứng loại thì không mở trang nào.
  if ((await congLoc(false)).trang_thai === 'Đã loại') { await datTrangThaiSoi(pool, hoSoId, 'soi đủ'); await log('da_loai', 'Đã loại trước khi soi web'); return { ketThuc: 'da_loai', trangThaiDn: 'Đã loại' }; }

  // 2. Web + bước AI. Web đã đọc mà bước AI chưa xong (chữ trang không lưu): đọc lại MỘT lần cho bước AI, ghi nhật ký.
  let cur = await docHoSoSoi(pool, hoSoId);
  if (cur.buoc_da_xong?.web && LOAI_AI.some((k) => !cur.buoc_da_xong?.[k])) {
    await pool.query(`UPDATE scout.ho_so_soi SET buoc_da_xong = buoc_da_xong - 'web' WHERE id = $1`, [hoSoId]);
    await log('doc_lai_cho_ai', 'web đã đọc nhưng bước AI chưa xong (chữ trang không lưu): đọc lại một lần', null, 'canh_bao');
    cur = await docHoSoSoi(pool, hoSoId);
  }
  if (!cur.buoc_da_xong?.web) {
    await kiemTranAi(pool, cfg); // F-12: hết trần ngày thì không mở web vô ích; hồ sơ ở lại soi dở tới hôm sau
    const cs0 = await chonCoSoSoi(pool, dn.id);
    if (!cs0) throw new Error(`doanh nghiệp ${dn.id} không còn cơ sở nào`);
    const web = chuanHoaUrl(cs0.web_url ?? '');
    const host = web && !laLinkMangXaHoi(web) ? (tenMien(web) ?? web) : `cs:${cs0.id}`;
    const E2 = { ...E, luotId: luot.id };
    let cs = cs0;
    const kq = await E.khoa.giu(`mien:${host}`, async () => {
      // Trong lúc đợi khoá, luồng khác có thể đã gộp doanh nghiệp này vào doanh nghiệp khác (AC-110)
      cs = await chonCoSoSoi(pool, dn.id);
      if (!cs) return { daGop: true };
      return soiWeb(E2, { hoSoId, cs, ngayXem });
    });
    if (kq.daGop) { await datTrangThaiSoi(pool, hoSoId, 'soi đủ'); return { daGop: true }; }
    if (kq.choThuLai) {
      const den = new Date(E.dongHo() + cfg.danh_gia.k2_thu_lai_sau_phut * 60_000).toISOString();
      await datNguonSoi(pool, hoSoId, 'hen_lai_luc', den);
      await datTrangThaiSoi(pool, hoSoId, 'soi dở');
      await log('hen_thu_lai', `web chưa mở được (${kq.lyDo}): hẹn thử lại sau ${cfg.danh_gia.k2_thu_lai_sau_phut} phút`, { den }, 'canh_bao');
      return { choThuLai: true, denLuc: Date.parse(den) };
    }
    // AC-110: chữ web vừa đọc (trang chủ + trang liên hệ, chỉ trong bộ nhớ) cho phép gộp cơ sở cùng tên máy chủ mà tên không giống nhau
    if (kq.trang && dn.chua_gop && web && !laLinkMangXaHoi(web)) {
      const chuLieuHe = kq.trang.filter((t) => ['trang_chu', 'lien_he'].includes(t.mucDich)).map((t) => t.vanBan).join('\n');
      const ids = (await pool.query('SELECT id FROM scout.co_so WHERE doanh_nghiep_id = $1', [dn.id])).rows.map((r) => r.id);
      await gomDoanhNghiep(pool, ids, { cfgScout: cfg, cfgNganh, vanBanWeb: new Map([[tenMien(web), chuLieuHe]]) });
      const moi = (await pool.query('SELECT doanh_nghiep_id AS id FROM scout.co_so WHERE id = $1', [cs.id])).rows[0].id;
      if (moi !== dn.id) {
        await log('gop_theo_web', `gộp theo chữ web: cơ sở ${cs.id} thuộc doanh nghiệp ${moi}`);
        const daCo = (await pool.query('SELECT 1 FROM scout.ho_so_soi WHERE doanh_nghiep_id = $1 AND luot_id = $2', [moi, luot.id])).rowCount;
        if (!daCo) { // chuyển hồ sơ đang soi sang doanh nghiệp gộp và soi tiếp ở đó
          await pool.query('UPDATE scout.ho_so_soi SET doanh_nghiep_id = $2 WHERE id = $1', [hoSoId, moi]);
          dn = { ...dn, id: moi, chua_gop: false };
          await ghiKetLuanMaps(pool, hoSoId, dn.id, ngayXem); // doanh nghiệp gộp có thêm cơ sở: tính lại trạng thái Maps
        } else { // doanh nghiệp gộp đã có hồ sơ riêng: hồ sơ này bỏ, doanh nghiệp gộp soi theo hồ sơ của nó
          await datTrangThaiSoi(pool, hoSoId, 'soi đủ');
          return { daGop: true, gopLai: [moi] };
        }
      }
    }
    if (kq.trang) await chayBuocAi(E2, { hoSoId, trang: kq.trang, ngayXem });
  }

  // 3. Cổng lọc sau khi đã đọc web, rồi chấm nếu được nhận.
  cur = await docHoSoSoi(pool, hoSoId);
  const w = cur.buoc_da_xong?.web ?? {};
  const webDocXong = !w.co_web || w.truy_cap === 'duoc'; // web không truy cập được = chưa đọc xong → Chưa đủ dữ liệu, không bao giờ Đã loại (R48)
  const kq = await congLoc(webDocXong);
  await datTrangThaiSoi(pool, hoSoId, 'soi đủ'); // chốt TRƯỚC khi chấm: DB chỉ cho chấm hồ sơ soi đủ (FK kép)
  if (kq.trang_thai === 'Đã nhận') {
    for (const n of NGUON_CHUA_MO_LAT_1) await datNguonSoi(pool, hoSoId, n, 'chua_kiem_duoc'); // nguồn chưa code: "nguồn chưa mở", không phải "không rõ" (AC-192)
    const nguonChuaKiemDuoc = Object.entries((await docHoSoSoi(pool, hoSoId)).nguon ?? {}).filter(([, v]) => v === 'chua_kiem_duoc').map(([k]) => k);
    const c = await chamHoSo(pool, hoSoId, { cfgNganh, cfgDiem, cfgScout: cfg, nguonChuaKiemDuoc });
    await log('cham', `hạng ${c.ket_qua.hang}, ${c.ket_qua.diem_scout} điểm${c.ket_qua.cho_xem_lai ? ' (chờ xem lại)' : ''}`);
    return { ketThuc: 'xong', trangThaiDn: 'Đã chấm' };
  }
  await log('khong_cham', `${kq.trang_thai}${kq.dieu_kien_thieu?.length ? ` (thiếu ${kq.dieu_kien_thieu.join(', ')})` : ''}${kq.dieu_kien_khong_dat?.length ? ` (không đạt ${kq.dieu_kien_khong_dat.join(', ')})` : ''}`);
  return { ketThuc: 'xong', trangThaiDn: kq.trang_thai };
}

/**
 * moi (tiêm để test): { cfg, cfgDiem, cfgNganh, taoTrinhDuyet, kiem, chayAi, nhip, tlsOpts, mang, soLuong, khongCho, ngu, dongHo, ngayXem }.
 * Trả { luotId, lyDoDung, soiXong, loi, choThuLai, hoanTat, tienDo, thoiGian }.
 */
export async function chaySoi(pool, { luotId = null, toiDaPhut = null, moi = {} } = {}) {
  const cfg = moi.cfg ?? napScout();
  const khoaAdv = await pool.connect();
  try {
    const { rows: [k] } = await khoaAdv.query(`SELECT pg_try_advisory_lock(hashtext('scout.chay.soi')) AS ok`);
    if (!k.ok) return { lyDoDung: 'đang có một lần chạy soi khác (khoá advisory)' };
    const { rows: [luot] } = await pool.query(
      luotId ? 'SELECT * FROM scout.luot_tim WHERE id = $1' : `SELECT * FROM scout.luot_tim WHERE bo_cham = 'scout' AND trang_thai = 'Đang chạy' ORDER BY id LIMIT 1`, luotId ? [luotId] : []);
    if (!luot) return { lyDoDung: luotId ? `không có lượt ${luotId}` : 'không có lượt scout nào đang chạy' };
    if (luot.bo_cham !== 'scout') return { lyDoDung: `lượt ${luot.id} không phải lượt scout` };
    if (luot.trang_thai !== 'Đang chạy') return { luotId: luot.id, lyDoDung: `lượt ${luot.id} đang "${luot.trang_thai}", không soi` };
    await kiemTraDungKhan(pool);
    const cfgNganh = moi.cfgNganh ?? napNganh(luot.nganh);
    const cfgDiem = moi.cfgDiem ?? napDiemScout();
    const dongHo = moi.dongHo ?? Date.now;
    const hanChot = toiDaPhut ? dongHo() + toiDaPhut * 60_000 : Infinity;
    const soLuong = Math.max(1, Math.min(moi.soLuong ?? cfgDiem.soi.so_luong_toi_da, cfgDiem.soi.so_luong_toi_da));
    const khoa = new KhoaTheoTen();
    const nghi = moi.ngu ?? ngu;
    const E = {
      pool, cfg, cfgNganh, cfgDiem, luot, khoa, dongHo,
      ngayXem: moi.ngayXem ?? ngayVn(new Date()),
      nhip: moi.nhip ?? new NhipTenMien({ khoangGiay: cfg.danh_gia.nghi_giua_trang_giay }), // MỘT bộ giữ nhịp cho mọi luồng
      kiem: moi.kiem ?? ((u) => kiemTraUrlCongCong(u)),
      chayAi: moi.chayAi ?? ((t) => chayAi(t)),
      tlsOpts: moi.tlsOpts, tb: null,
      khoaHmac: moi.khoaHmac ?? canBiMat('SCOUT_HMAC_KEY'),
      mang: moi.mang ?? (moi.laIp ? { laIp: moi.laIp, congChoPhep: null } : {})
    };
    E.khoaW4 = (fn) => khoa.giu('w4', fn);
    const lanChayId = await moLanChay(pool, luot.id, GUI);
    let lyDoDung = 'hết doanh nghiệp cần soi';
    let maLyDoSoi = 'het_viec'; // 'het_viec' | 'tran_ai' | 'dung_khan' | 'het_gio' | 'cho_thu_lai'
    const kqRun = { soiXong: 0, loi: 0, choThuLai: 0 };
    try {
      E.tb = await (moi.taoTrinhDuyet ?? trinhDuyetMacDinh)(cfg);
      await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'bat_dau', noiDung: `soi lượt ${luot.id}: tối đa ${soLuong} luồng` });

      // Gom: cơ sở đã tìm xong mà chưa thuộc doanh nghiệp nào (một lần, cả nhóm cùng lúc để luật "≥ 3 tên khác nhau trên một web" thấy đủ cơ sở)
      const { rows: chuaGom } = await pool.query(
        `SELECT c.id FROM scout.co_so_luot cl JOIN scout.co_so c ON c.id = cl.co_so_id
          WHERE cl.luot_id = $1 AND c.tim_xong_luc IS NOT NULL AND c.doanh_nghiep_id IS NULL AND c.trang_thai <> 'Đã loại' ORDER BY c.id`, [luot.id]);
      if (chuaGom.length) {
        const dsGom = await gomDoanhNghiep(pool, chuaGom.map((r) => r.id), { cfgScout: cfg, cfgNganh });
        await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'gom', noiDung: `gom ${chuaGom.length} cơ sở thành ${dsGom.length} doanh nghiệp` });
      }

      // R112: hàng chờ soi theo bậc ưu tiên — doanh nghiệp có cơ sở bậc A trước (Array.sort ổn định: cùng bậc giữ thứ tự mã doanh nghiệp)
      const bacDn = await bacTheoDoanhNghiep(pool, luot.id, cfg.ten_mien_nen_tang);
      const hangDoi = (await dsDoanhNghiepTrongLuot(pool, luot.id)).filter((d) => d.giai_doan !== 'xong').map((d) => ({ dn: d, denLuc: Date.parse(d.nguon?.hen_lai_luc ?? '') || 0 }))
        .sort((a, b) => (bacDn.get(Number(a.dn.id)) ?? 1) - (bacDn.get(Number(b.dn.id)) ?? 1));
      const daThu = new Set(); // doanh nghiệp đã xử lý trong lần chạy này (lỗi không lặp vô hạn)
      let dungKhan = false;

      const lay = () => {
        const bay = dongHo();
        const i = hangDoi.findIndex((x) => x.denLuc <= bay);
        if (i >= 0) return { item: hangDoi.splice(i, 1)[0] };
        if (!hangDoi.length) return null;
        return { choMs: Math.min(...hangDoi.map((x) => x.denLuc)) - bay };
      };
      async function luong() {
        while (!dungKhan) {
          if (dongHo() >= hanChot) { lyDoDung = `hết thời gian của lần chạy (${toiDaPhut} phút): doanh nghiệp đang soi đã soi xong, phần còn lại chạy lần sau`; return; }
          const v = lay();
          if (!v) return;
          if (v.choMs != null) {
            if (moi.khongCho || dongHo() + v.choMs >= hanChot) { lyDoDung = `còn ${hangDoi.length} doanh nghiệp chờ thử lại (chạy lại sau)`; return; }
            await nghi(v.choMs + 1000);
            continue;
          }
          const { dn } = v.item;
          if (daThu.has(dn.id)) continue;
          daThu.add(dn.id);
          try {
            await kiemTraDungKhan(pool);
            const r = await soiMotDoanhNghiep(E, dn);
            if (r.daGop) { // đã gộp vào doanh nghiệp khác (AC-110): doanh nghiệp gộp cần soi thì vào hàng đợi
              for (const id of r.gopLai ?? []) { const d2 = (await dsDoanhNghiepTrongLuot(pool, luot.id)).find((x) => x.id === id && x.giai_doan !== 'xong'); if (d2 && !daThu.has(id)) hangDoi.push({ dn: d2, denLuc: 0 }); }
            } else if (r.choThuLai) { kqRun.choThuLai++; daThu.delete(dn.id); hangDoi.push({ dn: { ...dn, ho_so_id: (await pool.query('SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id = $1 AND luot_id = $2 ORDER BY lan DESC LIMIT 1', [dn.id, luot.id])).rows[0].id }, denLuc: r.denLuc }); }
            else kqRun.soiXong++;
          } catch (e) {
            const hs = (await pool.query('SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id = $1 AND luot_id = $2 ORDER BY lan DESC LIMIT 1', [dn.id, luot.id])).rows[0];
            if (hs) await datTrangThaiSoi(pool, hs.id, 'soi dở').catch(() => {}); // soi tiếp được ở lần sau (buoc_da_xong giữ nguyên)
            if (e instanceof TranAiError) { dungKhan = true; maLyDoSoi = 'tran_ai'; lyDoDung = `${e.message}: dừng lần chạy, doanh nghiệp còn lại soi tiếp từ hôm sau (F-12)`; await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'tran_ai', muc: 'canh_bao', noiDung: e.message }); return; }
            if (e instanceof DungKhanError) { dungKhan = true; maLyDoSoi = 'dung_khan'; lyDoDung = 'công tắc dừng khẩn'; await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'dung_khan', muc: 'canh_bao', noiDung: 'dừng vì công tắc dừng khẩn' }); return; }
            kqRun.loi++;
            await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'soi_loi', muc: 'loi', noiDung: `doanh nghiệp ${dn.id}: ${String(e.message).split('\n')[0].slice(0, 160)}` });
          }
        }
      }
      await Promise.all(Array.from({ length: soLuong }, () => luong()));
    } finally {
      await Promise.resolve(E.tb?.dong?.()).catch(() => {});
    }
    const { hoanTat, chotSom, vuaDuMucTieu, tienDo } = await xetKetThuc(pool, luot.id);
    if (hoanTat) lyDoDung = 'lượt đầy đủ: Hoàn tất';
    else if (chotSom) lyDoDung = 'lượt Chốt sớm (đã soi nốt doanh nghiệp đã gom)';
    else if (vuaDuMucTieu) lyDoDung = 'đủ mục tiêu kết quả: ngừng Maps, soi nốt doanh nghiệp đã gom';
    else if (lyDoDung === 'hết doanh nghiệp cần soi' && !tienDo.dayDu) lyDoDung = `chưa đầy đủ: còn ${tienDo.nhanhConLai} nhánh quét, ${tienDo.soiDo} soi dở, ${tienDo.choSoi} chờ soi, ${tienDo.coSoChuaTim} cơ sở chưa tìm xong${tienDo.nhanhLoi ? `, ${tienDo.nhanhLoi} ô quét lỗi (xử lý: scout luot dat-lai-o-loi ${luot.id}, rồi scout chay tim)` : ''}`;
    await dongLanChay(pool, lanChayId, lyDoDung);
    const thoiGian = await thoiGianLuot(pool, luot.id);
    if (thoiGian?.vuotMucTieu) await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'vuot_muc_tieu', noiDung: `vượt thời gian mục tiêu ${thoiGian.mucTieuPhut} phút (thực tế ${thoiGian.thucTePhut}); lượt chạy tiếp tới khi đầy đủ, không đổi trạng thái vì thời gian` });
    return { luotId: luot.id, lyDoDung, maLyDo: maLyDoSoi, ...kqRun, hoanTat, chotSom, tienDo, thoiGian };
  } finally {
    await khoaAdv.query(`SELECT pg_advisory_unlock(hashtext('scout.chay.soi'))`).catch(() => {});
    khoaAdv.release();
  }
}

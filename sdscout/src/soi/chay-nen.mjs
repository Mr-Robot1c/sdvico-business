// Vòng chạy nền `scout chay nen [--luot N]` (R117, NV40, H31): MỘT tiến trình lặp  lát quét (`chayTim`) → lát soi (`chaySoi`) → xét kết thúc → móc tự đẩy,
// tới khi lượt Hoàn tất / Chốt sớm hoặc gặp điều kiện phải thoát. Dùng ĐÚNG `chayTim` và `chaySoi` nên nhịp, trần, khung giờ, dừng khẩn, luật bị chặn và cổng bị chặn theo MÁY (P-75) áp nguyên — không có đường riêng.
// Chờ (ngoài khung giờ, chạm trần): KHÔNG thao tác Maps (Chrome Maps đóng ở cuối mỗi lát, P-73); thức dậy thì kiểm dừng khẩn trước.
// THOÁT hẳn (máy KHÔNG tự chạy lại, KHÔNG tự `tiep`): lượt Hoàn tất / Chốt sớm; lượt Bị chặn; cổng bị chặn đóng; dừng khẩn; N lát liên tiếp không làm được việc vì lỗi (config `chay_nen`).
// Máy không tự bật vòng (H31). Điểm móc `tuDay` (R118): hàm tiêm được, MẶC ĐỊNH KHÔNG LÀM GÌ — việc tự đẩy lên trang chờ security-expert (tiến trình này không nạp SCOUT_TRANG_*).
import { napScout } from '../chung/cau-hinh.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { DungKhanError, kiemTraDungKhan } from '../chung/dung-khan.mjs';
import { msDenKhungGioKe, msDenNgayKe } from '../chung/gio-vn.mjs';
import { chayTim, cheSoTrongLoi } from '../tim/chay-tim.mjs';
import { congBiChan } from '../tim/cong-bi-chan.mjs';
import { msToiKhiTranTruyVanMo } from '../tim/luu.mjs';
import { chaySoi } from './chay-soi.mjs';
import { xetKetThuc } from './tien-do.mjs';

const GUI = 'nen';
const ngu = (ms) => new Promise((r) => setTimeout(r, ms));
const KET_THUC = ['Hoàn tất', 'Chốt sớm'];

/**
 * moi (tiêm để test): { cfg, dongHo, ngu, chayTim, chaySoi, tuDay, tim (moi của chayTim), soi (moi của chaySoi) }.
 * Trả { luotId, lyDoThoat, soLat }.
 */
export async function chayNen(pool, { luotId = null, moi = {} } = {}) {
  const cfg = moi.cfg ?? napScout();
  const dongHo = moi.dongHo ?? Date.now;
  const nghi = moi.ngu ?? ngu;
  const layNen = () => new Date(dongHo());
  const tuDay = moi.tuDay ?? (async () => {}); // R118: điểm móc, mặc định không làm gì
  const khoa = await pool.connect();
  let soLat = 0;
  let idLuot = luotId;
  const thoat = (lyDoThoat) => ({ luotId: idLuot, lyDoThoat, soLat });
  try {
    const { rows: [k] } = await khoa.query(`SELECT pg_try_advisory_lock(hashtext('scout.chay.nen')) AS ok`);
    if (!k.ok) return thoat('đang có một vòng chạy nền khác (khoá chạy đã có): vòng này thoát, không gọi lát nào');
    const docLuot = async () => (await pool.query(luotId ? 'SELECT * FROM scout.luot_tim WHERE id = $1' : `SELECT * FROM scout.luot_tim WHERE bo_cham = 'scout' AND trang_thai = 'Đang chạy' ORDER BY id LIMIT 1`, luotId ? [luotId] : [])).rows[0];
    const choDen = async (ms) => { // ngủ từng khúc ≤ buoc_cho_toi_da_giay; mỗi lần thức: dừng khẩn trước, rồi xem lượt có bị chốt / đổi trạng thái không
      const den = dongHo() + Math.max(ms, 1000);
      while (dongHo() < den) {
        await nghi(Math.min(den - dongHo(), cfg.chay_nen.buoc_cho_toi_da_giay * 1000));
        await kiemTraDungKhan(pool);
        const l = await docLuot();
        if (!l || l.trang_thai !== 'Đang chạy') return;
      }
    };
    try {
      await kiemTraDungKhan(pool);
      let l = await docLuot();
      if (!l) return thoat(luotId ? `không có lượt ${luotId}` : 'không có lượt scout nào Đang chạy');
      idLuot = l.id;
      if (l.trang_thai === 'Bị chặn') return thoat(`lượt ${l.id} đang Bị chặn: vòng thoát, máy KHÔNG tự chạy lại (chủ gõ scout tiep sau ≥ ${cfg.bi_chan.cho_tiep_toi_thieu_gio} giờ rồi bật lại vòng)`);
      if (l.trang_thai !== 'Đang chạy') return thoat(`lượt ${l.id} đang "${l.trang_thai}": không có gì để chạy`);
      await ghiNhatKy(pool, { luotId: l.id, agent: GUI, loai: 'chay_nen_bat_dau', noiDung: `bật vòng chạy nền cho lượt ${l.id}`, luc: layNen() });
      let soLoiLienTiep = 0;
      for (;;) {
        await kiemTraDungKhan(pool);
        l = await docLuot();
        if (!l) return thoat('lượt không còn');
        if (KET_THUC.includes(l.trang_thai)) return thoat(`lượt ${l.id} đã ${l.trang_thai}`);
        if (l.trang_thai !== 'Đang chạy') return thoat(`lượt ${l.id} đang "${l.trang_thai}": vòng thoát, máy KHÔNG tự chạy lại`);
        const cong = await congBiChan(pool, cfg, layNen()); // P-75: cổng theo máy — kể cả khi lượt này đang Đang chạy mà lượt khác từng bị chặn
        if (cong.dong) return thoat(`cổng bị chặn: ${cong.lyDo}; vòng thoát, 0 lần mở trình duyệt`);
        soLat++;
        let loiLat = false;
        const lat = async (ten, fn) => {
          try { return await fn(); } catch (e) {
            if (e instanceof DungKhanError) throw e;
            loiLat = true;
            await ghiNhatKy(pool, { luotId: l.id, agent: GUI, loai: 'lat_loi', muc: 'loi', noiDung: `lát ${ten} lỗi: ${cheSoTrongLoi(String(e.message).split('\n')[0]).slice(0, 160)}`, luc: layNen() });
            return { lyDoDung: 'lỗi', maLyDo: 'loi' };
          }
        };
        const t = await lat('quét', () => (moi.chayTim ?? chayTim)(pool, { luotId: l.id, moi: moi.tim }));
        if (t.maLyDo === 'bi_chan') return thoat(`Google chặn ở lát quét thứ ${soLat}: lượt Bị chặn, vòng thoát, máy KHÔNG tự chạy lại`);
        if (t.maLyDo === 'bi_chan_may') return thoat(`cổng bị chặn: ${t.lyDoDung}; vòng thoát`);
        if (t.maLyDo === 'dung_khan') return thoat('công tắc dừng khẩn: vòng thoát');
        const s = await lat('soi', () => (moi.chaySoi ?? chaySoi)(pool, { luotId: l.id, moi: moi.soi }));
        if (s.maLyDo === 'dung_khan') return thoat('công tắc dừng khẩn: vòng thoát');
        const kt = await xetKetThuc(pool, l.id);
        try { await tuDay({ luotId: l.id, lan: soLat, ketThuc: kt }); } catch (e) { // R118 (d): đẩy lỗi không làm hỏng lần chạy
          await ghiNhatKy(pool, { luotId: l.id, agent: GUI, loai: 'tu_day_loi', muc: 'canh_bao', noiDung: `móc tự đẩy lỗi: ${e?.code ?? 'lỗi'}`, luc: layNen() });
        }
        const sau = await docLuot();
        if (sau && KET_THUC.includes(sau.trang_thai)) return thoat(`lượt ${sau.id} đã ${sau.trang_thai}${sau.trang_thai === 'Chốt sớm' ? ` (${sau.ly_do_dung === 'du_muc_tieu' ? 'đủ mục tiêu kết quả' : 'chủ chốt'})` : ''}`);
        if (sau && sau.trang_thai === 'Bị chặn') return thoat(`lượt ${sau.id} Bị chặn: vòng thoát`);

        const tienBo = (t.oDaQuet ?? 0) + (t.coSoDaXuLy ?? 0) + (s.soiXong ?? 0) > 0;
        const loi = loiLat || t.maLyDo === 'trinh_duyet_dong' || (t.oLoi ?? 0) + (t.coSoLoi ?? 0) > 0 || (s.loi ?? 0) > 0;
        if (tienBo) { soLoiLienTiep = 0; continue; }
        if (loi) {
          soLoiLienTiep++;
          if (soLoiLienTiep >= cfg.chay_nen.lat_loi_lien_tiep_toi_da) return thoat(`${soLoiLienTiep} lát liên tiếp không làm được việc nào vì lỗi: lỗi liên tiếp, vòng thoát (xem nhật ký loại lat_loi / o_loi / co_so_loi)`);
          continue;
        }
        soLoiLienTiep = 0;
        // không tiến triển, không lỗi: chờ điều kiện mở lại, hoặc thoát nếu không còn gì làm được
        let ms = null; let ly = '';
        if (t.maLyDo === 'ngoai_khung_gio') { ms = msDenKhungGioKe(cfg.gio_chay, layNen()); ly = `ngoài khung giờ chạy: chờ tới ${cfg.gio_chay.tu}`; }
        else if (t.maLyDo === 'tran_chi_tiet_ngay' || t.maLyDo === 'tran_truy_van_ngay') { ms = msDenNgayKe(cfg.gio_chay, layNen()); ly = 'chạm trần theo ngày: chờ tới ngày hôm sau (giờ VN)'; }
        else if (t.maLyDo === 'tran_truy_van_gio') { ms = await msToiKhiTranTruyVanMo(pool, cfg.maps.tran_truy_van_moi_gio, layNen()); ly = 'chạm trần truy vấn mỗi giờ: chờ tới khi trần mở lại'; }
        else if (t.maLyDo === 'khoa_ban') { ms = cfg.chay_nen.buoc_cho_toi_da_giay * 1000; ly = 'đang có lần chạy quét khác (khoá): chờ'; }
        else if (s.maLyDo === 'tran_ai') { ms = msDenNgayKe(cfg.gio_chay, layNen()); ly = 'chạm trần lời gọi bước AI: lát soi chờ tới ngày hôm sau'; }
        if (ms == null) return thoat(`không còn việc nào làm được (lát quét: ${t.lyDoDung}; lát soi: ${s.lyDoDung}); lượt ${l.id} vẫn "${sau?.trang_thai ?? l.trang_thai}" — xem scout xem ${l.id}`);
        await ghiNhatKy(pool, { luotId: l.id, agent: GUI, loai: 'chay_nen_cho', noiDung: `${ly} (${Math.round(ms / 60000)} phút)`, luc: layNen() });
        await choDen(ms);
      }
    } catch (e) {
      if (e instanceof DungKhanError) return thoat('công tắc dừng khẩn: vòng thoát');
      throw e;
    }
  } finally {
    await khoa.query(`SELECT pg_advisory_unlock(hashtext('scout.chay.nen'))`).catch(() => {});
    khoa.release();
  }
}

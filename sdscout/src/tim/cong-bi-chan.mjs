// P-75 (review 33 F-14): cổng 24 giờ sau khi Google chặn theo MÁY, không theo trạng thái một lượt. MỘT hàm dùng chung; không nhìn trạng thái lượt.
// `chayTim` gọi TRƯỚC khi mở trình duyệt; `luot mo`, `luot mo-lai`, `chay nen` cũng qua đây (chốt một lượt Bị chặn rồi đổi trạng thái / đổi lượt / mở lượt khu vực khác không phải đường vòng).
//  (i)  có một mốc bị chặn (`luot_tim.bi_chan_luc` của BẤT KỲ lượt nào) trong vòng `bi_chan.cho_tiep_toi_thieu_gio` giờ -> ĐÓNG.
//  (ii) sau (mốc bị chặn gần nhất + giờ chờ) chưa có lệnh cho chạy tiếp nào của chủ — lệnh gõ SỚM hơn (trong 24 giờ) không được tính, nên `tiep` của lượt khác không tự mở cổng (nhật ký `tiep`, `mo_lai`, hoặc `luot_mo`) -> ĐÓNG (máy không tự chạy lại, kể cả đã qua 24 giờ).
import { dinhDangVn } from '../chung/gio-vn.mjs';

/** @returns {{ dong: boolean, phan: 'i'|'ii'|null, lyDo: string|null, moc: Date|null }} */
export async function congBiChan(db, cfg, bay = new Date()) {
  const gio = cfg.bi_chan.cho_tiep_toi_thieu_gio;
  const { rows: [r] } = await db.query('SELECT max(bi_chan_luc) AS moc FROM scout.luot_tim');
  const moc = r.moc;
  if (!moc) return { dong: false, phan: null, lyDo: null, moc: null };
  const mo = new Date(moc.getTime() + gio * 3600_000);
  if (bay.getTime() < mo.getTime()) return { dong: true, phan: 'i', moc, lyDo: `Google đã chặn lúc ${dinhDangVn(moc)}; mọi việc trên Maps nghỉ tới ${dinhDangVn(mo)} (≥ ${gio} giờ, R33) và tới khi chủ cho chạy tiếp` };
  const { rows: [t] } = await db.query(`SELECT count(*)::int AS n FROM scout.nhat_ky WHERE loai IN ('tiep', 'mo_lai', 'luot_mo') AND tao_luc > $1`, [mo]);
  if (t.n === 0) return { dong: true, phan: 'ii', moc, lyDo: `Google đã chặn lúc ${dinhDangVn(moc)} và chủ chưa cho chạy tiếp (scout tiep / luot mo-lai / luot mo): máy KHÔNG tự chạy lại` };
  return { dong: false, phan: null, lyDo: null, moc };
}

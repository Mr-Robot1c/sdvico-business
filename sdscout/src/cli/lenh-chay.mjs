// scout chay nen [--luot N] (vòng chạy nền R117)   |  scout chay tim [--luot N] [--toi-da-phut N]   |   scout chay soi [--luot N] [--toi-da-phut N] [--so-luong N]   |   scout tiep <lượt>
import { moPool } from '../chung/db.mjs';
import { napScout } from '../chung/cau-hinh.mjs';
import { dinhDangVn } from '../chung/gio-vn.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { chayTim } from '../tim/chay-tim.mjs';
import { chaySoi } from '../soi/chay-soi.mjs';
import { congBiChan } from '../tim/cong-bi-chan.mjs';
import { chayNen } from '../soi/chay-nen.mjs';

function soDuong(v, ten) {
  if (v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${ten} phải là số dương`);
  return n;
}

function in_(kq) {
  console.log(`Kết thúc: ${kq.lyDoDung}${kq.luotId ? ` (lượt ${kq.luotId}, ${kq.oDaQuet} ô, ${kq.coSoDaXuLy} cơ sở xử lý chi tiết)` : ''}`);
}

export async function lenhChay(tham) {
  const [agent] = tham.vitri;
  if (agent !== 'tim' && agent !== 'soi' && agent !== 'nen') throw new Error('Dùng: scout chay tim [--luot N] [--toi-da-phut N]  |  scout chay soi [--luot N] [--toi-da-phut N] [--so-luong N]  |  scout chay nen [--luot N]');
  const pool = moPool('worker');
  try {
    if (agent === 'nen') {
      const kq = await chayNen(pool, { luotId: soDuong(tham.co.luot, '--luot') });
      console.log(`Vòng chạy nền kết thúc: ${kq.lyDoThoat}${kq.luotId ? ` (lượt ${kq.luotId}, ${kq.soLat} lát)` : ''}`);
      return;
    }
    if (agent === 'soi') {
      const kq = await chaySoi(pool, { luotId: soDuong(tham.co.luot, '--luot'), toiDaPhut: soDuong(tham.co.toi_da_phut, '--toi-da-phut'), moi: { soLuong: soDuong(tham.co.so_luong, '--so-luong') ?? undefined } });
      console.log(`Kết thúc: ${kq.lyDoDung}${kq.luotId ? ` (lượt ${kq.luotId}, ${kq.soiXong ?? 0} doanh nghiệp soi xong, ${kq.loi ?? 0} lỗi, ${kq.choThuLai ?? 0} chờ thử lại)` : ''}`);
      return;
    }
    in_(await chayTim(pool, { luotId: soDuong(tham.co.luot, '--luot'), toiDaPhut: soDuong(tham.co.toi_da_phut, '--toi-da-phut') }));
  } finally {
    await pool.end();
  }
}

// Ném lỗi TỪ CHỐI nếu lượt chưa chạy tiếp được. Hàm thuần để test.
export function kiemTraTiep(l, cfg, bay = Date.now()) {
  if (!['Bị chặn', 'Vượt trần'].includes(l.trang_thai)) throw new Error(`Lượt ${l.id} đang "${l.trang_thai}", không cần chạy tiếp.`);
  if (l.trang_thai === 'Bị chặn') {
    const som = new Date(l.bi_chan_luc.getTime() + cfg.bi_chan.cho_tiep_toi_thieu_gio * 3600_000);
    if (bay < som.getTime()) {
      throw new Error(`TỪ CHỐI: lượt ${l.id} bị chặn lúc ${dinhDangVn(l.bi_chan_luc)}; chỉ chạy tiếp được từ ${dinhDangVn(som)} (≥ ${cfg.bi_chan.cho_tiep_toi_thieu_gio} giờ, R33).`);
    }
  }
}

// R33 (thắng ADR 0002) + P-75: chưa đủ 24 giờ kể từ mốc bị chặn gần nhất của BẤT KỲ lượt nào (cổng theo MÁY) thì TỪ CHỐI — không đổi trạng thái, không ghi nhật ký `tiep`.
export async function tiepLuot(pool, id, cfg, { bay = new Date(), luc = null } = {}) {
  const { rows: [l] } = await pool.query('SELECT * FROM scout.luot_tim WHERE id = $1', [id]);
  if (!l) throw new Error(`Không có lượt ${id}`);
  kiemTraTiep(l, cfg, bay.getTime());
  const cong = await congBiChan(pool, cfg, bay);
  if (cong.dong && cong.phan === 'i') throw new Error(`TỪ CHỐI: ${cong.lyDo}; chưa cho chạy tiếp lượt ${id} (R33).`);
  await pool.query(`UPDATE scout.luot_tim SET trang_thai = 'Đang chạy', ly_do_chan = NULL WHERE id = $1`, [id]);
  await ghiNhatKy(pool, { luotId: id, agent: 'tim', loai: 'tiep', noiDung: `chủ cho chạy tiếp lượt ${id} (trước đó: ${l.trang_thai})`, luc });
}

export async function lenhTiep(tham) {
  const id = Number(tham.vitri[0]);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Dùng: scout tiep <số lượt>');
  const cfg = napScout();
  const pool = moPool('worker');
  try {
    await tiepLuot(pool, id, cfg);
    in_(await chayTim(pool, { luotId: id, toiDaPhut: soDuong(tham.co.toi_da_phut, '--toi-da-phut') }));
  } finally {
    await pool.end();
  }
}

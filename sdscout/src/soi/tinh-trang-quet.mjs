// Khối "tình trạng quét" của lượt (R119, NV42, §6.8): tính từ DB lúc xem; dùng chung cho `scout xem`, `scout bao-cao` và phần phụ của bản chụp đẩy lên trang.
// CHỈ số đếm, từ khoá, mã phân khúc, chữ lý do — KHÔNG tên doanh nghiệp, liên hệ hay URL (chữ lý do được che). Số nào chưa có → null, hiển thị "chưa có" / "chưa quét" / "chưa đủ dữ liệu để ước lượng", không ghi 0.
import { demNhatKy } from '../tim/luu.mjs';
import { phanBoConLai } from '../tim/bac-uu-tien.mjs';
import { mucTieuCuaLuot, soVn } from '../chung/muc-tieu.mjs';
import { cheLienHe } from './che-lien-he.mjs';
import { TIEN_TO_NGHI_NGAY } from '../chung/lan-chay.mjs';

const lam1 = (x) => Math.round(x * 10) / 10;
export const so1 = (x) => lam1(x).toFixed(1).replace('.', ',');
const phutTuChuoi = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm); return Number(m[1]) * 60 + Number(m[2]); };
const cheChu = (t) => cheLienHe(String(t ?? '')).replace(/https?:\/\/\S+/gi, '[đã che địa chỉ]').slice(0, 300);

/** THUẦN. Ước lượng (a) tới khi quét xong mọi ô + mở hết chi tiết, (b) tới mục tiêu kết quả. null = "chưa đủ dữ liệu để ước lượng". */
export function uocLuong({ oDaQuet, oCho, coSoMoiTong, coSoChuaMo, tranChiTietNgay, tranTruyVanGio, soGioKhung, mucTieu, soDat, chiTietDaMo }) {
  let tiDayDu = null;
  if (oDaQuet > 0) {
    const chiTietCon = coSoChuaMo + oCho * (coSoMoiTong / oDaQuet);
    tiDayDu = { chiTietCon: lam1(chiTietCon), ngay: lam1(Math.max(chiTietCon / tranChiTietNgay, oCho / (tranTruyVanGio * soGioKhung))) };
  }
  let tiMucTieu = null;
  if (mucTieu && soDat > 0 && chiTietDaMo > 0) {
    const can = Math.max(0, (mucTieu.so - soDat) / (soDat / chiTietDaMo));
    tiMucTieu = { chiTietCan: lam1(can), ngay: lam1(can / tranChiTietNgay) };
  }
  return { tiDayDu, tiMucTieu };
}

export async function tinhTrangQuet(pool, luotId, { cfg, luot = null, bay = new Date() } = {}) {
  if (!luot) luot = (await pool.query('SELECT * FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0];
  const mucTieu = mucTieuCuaLuot(luot);
  const nguong = mucTieu?.diem ?? cfg.muc_tieu_ket_qua?.diem_scout_tu ?? null;
  const m = cfg.maps;

  // ô
  const { rows: oRows } = await pool.query(
    `SELECT tu_khoa, COALESCE(phan_khuc, '') AS phan_khuc, cha_id IS NULL AS goc, trang_thai, quet_luc IS NOT NULL AND trang_thai <> 'bo_qua_loi_suat' AS da_quet,
            COALESCE(so_ket_qua, 0) AS ket_qua, COALESCE(so_trong_khu, 0) AS trong_khu, COALESCE(so_moi_ca_luot, 0) AS moi
       FROM scout.o_tim WHERE luot_id = $1`, [luotId]);
  const o = { tong: oRows.length, daQuet: 0, goc: 0, con: 0, boQuaLoiSuat: 0, loi: 0, cho: 0, phanTram: null, coSoMoiTong: 0 };
  for (const r of oRows) {
    if (r.goc) o.goc++; else o.con++;
    if (r.da_quet) { o.daQuet++; o.coSoMoiTong += r.moi; }
    if (r.trang_thai === 'bo_qua_loi_suat') o.boQuaLoiSuat++;
    if (r.trang_thai === 'loi') o.loi++;
    if (r.trang_thai === 'cho') o.cho++;
  }
  o.phanTram = o.tong ? lam1((o.daQuet / o.tong) * 100) : null;
  const gomO = (khoa) => {
    const mp = new Map();
    for (const r of oRows) {
      const g = mp.get(r[khoa]) ?? { daQuet: 0, ketQua: 0, trongKhu: 0, moi: 0, boQuaLoiSuat: 0 };
      if (r.da_quet) { g.daQuet++; g.ketQua += r.ket_qua; g.trongKhu += r.trong_khu; g.moi += r.moi; }
      if (r.trang_thai === 'bo_qua_loi_suat') g.boQuaLoiSuat++;
      mp.set(r[khoa], g);
    }
    return mp;
  };

  // doanh nghiệp Đã chấm theo từ khoá / phân khúc của cơ sở ĐẦU TIÊN tìm thấy
  const { rows: dnRows } = await pool.query(
    `SELECT DISTINCT ON (b.doanh_nghiep_id) b.doanh_nghiep_id, cl.tu_khoa, COALESCE(b.phan_khuc, '') AS phan_khuc, b.diem_scout, b.hang
       FROM scout.v_bang_scout b JOIN scout.co_so c ON c.doanh_nghiep_id = b.doanh_nghiep_id JOIN scout.co_so_luot cl ON cl.co_so_id = c.id AND cl.luot_id = b.luot_id
      WHERE b.luot_id = $1 ORDER BY b.doanh_nghiep_id, cl.thay_luc, c.id`, [luotId]);
  const soDn = (ds) => ({ daCham: ds.length, dat: nguong == null ? null : ds.filter((r) => Number(r.diem_scout) >= nguong).length, hangA: ds.filter((r) => r.hang === 'A').length, hangB: ds.filter((r) => r.hang === 'B').length });
  const soDat = nguong == null ? null : dnRows.filter((r) => Number(r.diem_scout) >= nguong).length;

  const theoTuKhoa = [...gomO('tu_khoa')].map(([tuKhoa, g]) => ({ tuKhoa, ...g, chuaQuet: g.daQuet === 0, doanhNghiep: dnRows.some((r) => r.tu_khoa === tuKhoa) ? soDn(dnRows.filter((r) => r.tu_khoa === tuKhoa)) : null }));
  const chuaGhi = dnRows.filter((r) => r.tu_khoa == null);
  const theoPhanKhuc = [...gomO('phan_khuc')].map(([phanKhuc, g]) => ({ phanKhuc: phanKhuc || null, ...g, doanhNghiep: soDn(dnRows.filter((r) => r.phan_khuc === phanKhuc)) }));

  // lần chạy
  const { rows: lc } = await pool.query(
    `SELECT agent, ket_thuc_luc IS NULL AS dang_do, extract(epoch FROM (ket_thuc_luc - bat_dau_luc)) / 60.0 AS phut, ly_do_dung, bat_dau_luc, id FROM scout.lan_chay WHERE luot_id = $1 ORDER BY bat_dau_luc, id`, [luotId]);
  const laNghiNgay = (r) => r.agent === 'tim' && !r.dang_do && String(r.ly_do_dung ?? '').startsWith(TIEN_TO_NGHI_NGAY); // R119: lần nghỉ ngay
  const lanChay = { tong: lc.length, nghiNgay: lc.filter(laNghiNgay).length, tim: lc.filter((r) => r.agent === 'tim').length, soi: lc.filter((r) => r.agent === 'soi').length, khongKetThuc: lc.filter((r) => r.dang_do).length,
    thucTePhut: lc.length ? lam1(lc.reduce((a, r) => a + (r.dang_do ? 0 : Number(r.phut)), 0)) : null };
  const phutQuet = lc.filter((r) => r.agent === 'tim' && !r.dang_do && !laNghiNgay(r)).reduce((a, r) => a + Number(r.phut), 0);
  const { rows: [td] } = await pool.query(
    `SELECT count(*)::int AS n FROM scout.nhat_ky k WHERE k.luot_id = $1 AND k.loai = 'mo_chi_tiet'
        AND EXISTS (SELECT 1 FROM scout.lan_chay r WHERE r.luot_id = $1 AND r.agent = 'tim' AND r.ket_thuc_luc IS NOT NULL AND k.tao_luc BETWEEN r.bat_dau_luc AND r.ket_thuc_luc)`, [luotId]);
  const tocDo = phutQuet > 0 ? lam1(td.n / phutQuet) : null;
  const lyDoGanNhat = (agent) => { const r = lc.filter((x) => x.agent === agent).at(-1); return !r ? 'chưa chạy' : r.dang_do ? 'lần chạy gần nhất không ghi được lúc kết thúc' : cheChu(String(r.ly_do_dung ?? '').replace(TIEN_TO_NGHI_NGAY, '')) || 'không ghi lý do'; };

  // trần đã dùng (đếm chung mọi lượt)
  const tran = { chiTiet: [await demNhatKy(pool, 'mo_chi_tiet', { gan: 'ngay', luc: bay }), m.tran_chi_tiet_moi_ngay], truyVan: [await demNhatKy(pool, 'truy_van', { gan: 'gio', luc: bay }), m.tran_truy_van_moi_gio] };

  const pb = await phanBoConLai(pool, luotId, cfg.ten_mien_nen_tang);
  const { rows: [{ n: chiTietDaMo }] } = await pool.query(`SELECT count(*)::int AS n FROM scout.co_so_luot cl JOIN scout.co_so c ON c.id = cl.co_so_id WHERE cl.luot_id = $1 AND c.trang_thai <> 'Đã loại' AND c.chi_tiet_luc IS NOT NULL`, [luotId]);
  const soGioKhung = (phutTuChuoi(cfg.gio_chay.den) - phutTuChuoi(cfg.gio_chay.tu)) / 60;
  const uoc = uocLuong({ oDaQuet: o.daQuet, oCho: o.cho, coSoMoiTong: o.coSoMoiTong, coSoChuaMo: pb.coSoChuaMo.A + pb.coSoChuaMo.B + pb.coSoChuaMo.C, tranChiTietNgay: m.tran_chi_tiet_moi_ngay, tranTruyVanGio: m.tran_truy_van_moi_gio, soGioKhung, mucTieu, soDat, chiTietDaMo });

  return {
    chotSom: luot.trang_thai === 'Chốt sớm' || (luot.trang_thai === 'Đang chạy' && ['du_muc_tieu', 'chu_chot'].includes(luot.ly_do_dung)),
    o, lanChay, tocDo, tran, nguong, mucTieu, daCham: dnRows.length, soDat,
    tuKhoa: theoTuKhoa, chuaGhiTuKhoa: chuaGhi.length ? soDn(chuaGhi) : null, phanKhuc: theoPhanKhuc,
    uocLuong: uoc, lyDoGanNhat: { tim: lyDoGanNhat('tim'), soi: lyDoGanNhat('soi') }, phanBo: pb
  };
}

const dnChu = (d) => (d == null ? 'chưa chấm' : `đã chấm ${d.daCham}${d.dat == null ? '' : `, từ ngưỡng điểm ${d.dat}`}, hạng A ${d.hangA} / B ${d.hangB}`);

/** Câu chữ của khối (một nguồn cho `scout xem` và báo cáo). Dòng nào cũng nói thật số chưa có. */
export function dongTinhTrangQuet(t) {
  const L = [];
  L.push(`Ô đã quét: ${t.o.daQuet} trên ${t.o.tong} ô (${t.o.goc} gốc, ${t.o.con} con)${t.o.phanTram == null ? '' : ` — ${so1(t.o.phanTram)} %`}; tổng số ô tăng khi ô bão hoà bị chia`);
  // R119: dòng ô lỗi / ô bỏ qua vì hết lợi suất CHỈ in khi số > 0 (phần phụ của lô vẫn mang số 0)
  L.push(`Ô chưa quét: ${t.o.cho}${t.o.loi > 0 ? ` · ô lỗi: ${t.o.loi}` : ''}${t.o.boQuaLoiSuat > 0 ? ` · ô bỏ qua vì hết lợi suất: ${t.o.boQuaLoiSuat}` : ''}`);
  L.push(t.lanChay.tong === 0 ? 'Lần chạy: chưa chạy · thời gian chạy thực tế: chưa chạy'
    : `Lần chạy: ${t.lanChay.tong} (${t.lanChay.tim} quét${t.lanChay.nghiNgay > 0 ? `, trong đó ${t.lanChay.nghiNgay} lần nghỉ ngay, không mở trình duyệt;` : ','} ${t.lanChay.soi} soi), ${t.lanChay.khongKetThuc} lần không ghi được lúc kết thúc · thời gian chạy thực tế ${so1(t.lanChay.thucTePhut)} phút`);
  L.push(`Tốc độ mở chi tiết: ${t.tocDo == null ? 'chưa có' : `${so1(t.tocDo)} cơ sở mỗi phút`}`);
  L.push(`Trần đã dùng: ${t.tran.chiTiet[0]} trên ${t.tran.chiTiet[1]} chi tiết hôm nay; ${t.tran.truyVan[0]} trên ${t.tran.truyVan[1]} truy vấn trong giờ qua`);
  L.push(!t.mucTieu ? 'Mục tiêu kết quả: không đặt mục tiêu kết quả' : t.daCham === 0 ? `Mục tiêu kết quả: ${t.mucTieu.so} doanh nghiệp từ ${soVn(t.mucTieu.diem)} điểm — chưa chấm doanh nghiệp nào`
    : `Mục tiêu kết quả: đã đạt ${t.soDat} trên ${t.mucTieu.so} doanh nghiệp từ ${soVn(t.mucTieu.diem)} điểm`);
  if (t.nguong != null) L.push(`Ngưỡng điểm dùng cho các dòng "từ ngưỡng": ${soVn(t.nguong)}`);
  for (const k of t.tuKhoa) L.push(k.chuaQuet ? `Từ khoá "${k.tuKhoa}": chưa quét` : `Từ khoá "${k.tuKhoa}": ${k.daQuet} ô đã quét, ${k.ketQua} kết quả trên thẻ, ${k.trongKhu} cơ sở trong khu vực, ${k.moi} cơ sở mới so với cả lượt${k.boQuaLoiSuat ? `, ${k.boQuaLoiSuat} ô bỏ qua` : ''}${k.doanhNghiep ? ` · doanh nghiệp: ${dnChu(k.doanhNghiep)}` : ''}`);
  if (t.chuaGhiTuKhoa) L.push(`Doanh nghiệp theo từ khoá: chưa ghi từ khoá (lượt mở trước khi có việc ghi từ khoá) — ${dnChu(t.chuaGhiTuKhoa)}`);
  for (const p of t.phanKhuc) L.push(`Phân khúc ${p.phanKhuc ?? '(không phân khúc)'}: ${p.daQuet} ô đã quét, ${p.moi} cơ sở mới · ${p.doanhNghiep.daCham ? dnChu(p.doanhNghiep) : 'chưa chấm'}`);
  const u = t.uocLuong;
  L.push(u.tiDayDu ? `Ước lượng còn lại: khoảng ${so1(u.tiDayDu.ngay)} ngày ${t.chotSom ? 'nếu mở lại lượt này, cho phần ô còn lại và cơ sở chưa mở chi tiết' : 'để quét xong mọi ô và mở hết chi tiết'} (ước lượng, cần khoảng ${so1(u.tiDayDu.chiTietCon)} lần mở chi tiết; ô con thường ra ít cơ sở mới hơn ô gốc nên tổng số ô có thể tăng)` : 'Ước lượng còn lại: chưa đủ dữ liệu để ước lượng');
  if (t.mucTieu) L.push(u.tiMucTieu ? `Ước lượng tới mục tiêu kết quả: khoảng ${so1(u.tiMucTieu.ngay)} ngày (ước lượng, cần khoảng ${so1(u.tiMucTieu.chiTietCan)} lần mở chi tiết)` : 'Ước lượng tới mục tiêu kết quả: chưa đủ dữ liệu để ước lượng');
  L.push(`Lý do dừng của lần chạy quét gần nhất: ${t.lyDoGanNhat.tim}`);
  L.push(`Lý do dừng của lần chạy soi gần nhất: ${t.lyDoGanNhat.soi}`);
  return L;
}

// scout xem <lượt> [--csv] [--day-du] [--toi-da N] [--phieu <mã doanh nghiệp>]   |   scout xac-nhan <lượt> <mã doanh nghiệp> [--bac --ghi-chu "…"]
// Bảng xếp hạng SCOUT (T-029). Mặc định bản RÚT GỌN: không liên hệ nào, không W9 (AC-181, R28). --day-du: có W9 + liên hệ cơ sở, ghi file quyền 600 trong SCOUT_DATA_DIR, KHÔNG in màn hình.
import { soVn } from '../chung/muc-tieu.mjs';
import { writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { moPool } from '../chung/db.mjs';
import { dungThuMuc } from '../chung/env.mjs';
import { layBangScout, xacNhanHang, TIEU_CHI, CAU_KHONG_PHAI_CA_NGANH } from '../soi/bang-scout.mjs';
import { dongTinhTrangQuet } from '../soi/tinh-trang-quet.mjs';
import { dinhDangVn } from '../chung/gio-vn.mjs';
import { cauDayTrang } from '../day/so-day.mjs';

const COT = ['nhan_luot', 'hang', 'ten', 'phan_khuc', 'diem', ...TIEU_CHI, 'so_truc_tiep', 'so_suy_luan', 'so_khong_ro', 'diem_0_vi_sao', 'nguon_chua_kiem_duoc', 'cho_xem_lai', 'ghi_chu_xac_nhan'];
const COT_DAY_DU = [...COT, 'w9', 'lien_he'];

// Chặn công thức bảng tính: ô bắt đầu bằng = + - @ (hoặc tab/CR) thì thêm dấu nháy đơn phía trước. SĐT dạng +84… cũng được thêm nháy.
export const chanCongThuc = (t) => (/^[=+\-@\t\r]/.test(t) ? `'${t}` : t);
const csvO = (v) => {
  if (v == null) return '';
  const t = chanCongThuc(String(v));
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
export const taoCsv = (rows, cot = COT) => [cot.join(','), ...rows.map((r) => cot.map((k) => csvO(r[k])).join(','))].join('\n') + '\n';

// Một doanh nghiệp → một dòng phẳng. "điểm 0 vì sao" tách "không rõ" (đã tìm, không thấy) khỏi "nguồn chưa mở" (nguồn chưa được code, chưa kiểm được) — R46.
export function dongPhang(b, dayDu = false, nhan = null) {
  const r = {
    nhan_luot: nhan ?? '', hang: b.choXemLai ? 'A (chờ xem lại)' : b.hang, ten: b.ten, phan_khuc: b.phanKhuc ?? '', diem: b.diem,
    so_truc_tiep: b.soTrucTiep, so_suy_luan: b.soSuyLuan, so_khong_ro: b.soKhongRo,
    diem_0_vi_sao: TIEU_CHI.filter((m) => b.tieuChi[m].diem === 0 && b.tieuChi[m].ly_do).map((m) => `${m}: ${b.tieuChi[m].ly_do}`).join('; '),
    nguon_chua_kiem_duoc: b.nguonThieu.join(', '), cho_xem_lai: b.choXemLai ? 'có' : '', ghi_chu_xac_nhan: b.ghiChuXacNhan ?? ''
  };
  for (const m of TIEU_CHI) r[m] = b.tieuChi[m].diem;
  if (dayDu) { r.w9 = (b.w9 ?? []).map((x) => `${x.gia_tri} @ ${x.link ?? ''}`).join(' | '); r.lien_he = (b.lienHe ?? []).map((x) => `${x.loai}: ${x.gia_tri}${x.chiNguoiGoi ? ' [chỉ người gọi]' : ''}`).join(' | '); }
  return r;
}

export const dongPhanKhuc = (tienDo) => Object.entries(tienDo.theoPhanKhuc).map(([k, v]) => `  ${k || '(không phân khúc)'}: còn ${v.nhanhConLai} nhánh quét, ${v.soiDo} soi dở, ${v.choSoi} chờ soi`);
// Ô quét lỗi chưa xử lý chặn Hoàn tất (R70, AC-183): nêu số ô + lệnh xử lý.
export const dongOLoi = (tienDo, luotId) => tienDo.nhanhLoi > 0 ? [`Ô quét LỖI chưa xử lý: ${tienDo.nhanhLoi} — lượt chưa Hoàn tất tới khi xử lý. Lệnh: scout luot dat-lai-o-loi ${luotId}, rồi scout chay tim`] : [];
// chotSom = true (R115): lượt Chốt sớm KHÔNG được nói "chạy tới khi đầy đủ" / "lúc đầy đủ"
export const dongThoiGian = (t, chotSom = false) => t.daChay === false ? ['Thời gian chạy thực tế: chưa chạy'] : [
  `Thời gian chạy thực tế: ${String(t.thucTePhut).replace('.', ',')} phút${t.mucTieuPhut != null ? `; mục tiêu ${t.mucTieuPhut} phút, chênh ${t.chenhPhut > 0 ? '+' : ''}${String(t.chenhPhut).replace('.', ',')}${t.vuotMucTieu ? (chotSom ? ' (vượt thời gian mục tiêu)' : ' (vượt thời gian mục tiêu — lượt vẫn chạy tới khi đầy đủ)') : ''}` : ''}`,
  ...(t.tuMoToiDayDuPhut != null ? [`Từ lúc mở tới lúc đầy đủ: ${String(t.tuMoToiDayDuPhut).replace('.', ',')} phút`] : [])
];

// R115: lượt Chốt sớm (hoặc đang chốt) nói thật ở mọi nơi: nhãn + lý do + phần bỏ có chủ đích + câu "không phải số của cả ngành". Một nguồn cho `xem` và `bao-cao`.
export function dongChotSom(du) {
  const { luot, nhan } = du;
  const chotSom = luot.trangThai === 'Chốt sớm';
  if (!chotSom && !String(nhan ?? '').startsWith('đang chốt')) return [];
  const ly = luot.lyDoDung === 'du_muc_tieu'
    ? `đủ mục tiêu kết quả: ${luot.chotSoDat ?? '?'} trên ${luot.mucTieu?.so ?? '?'} doanh nghiệp từ ${luot.mucTieu ? soVn(luot.mucTieu.diem) : '?'} điểm`
    : `chủ chốt lúc ${luot.chotLuc ? dinhDangVn(luot.chotLuc) : '?'}`;
  const pb = du.tinhTrangQuet.phanBo; const c = pb.coSoChuaMo;
  return [`*** ${nhan} ***`, `Lý do: ${ly}`,
    `Phần bỏ có chủ đích: ${pb.oChuaQuet} ô chưa quét (trong đó ${pb.oLoi} ô lỗi); ${c.A + c.B + c.C} cơ sở đã thấy trên thẻ mà chưa mở chi tiết (bậc A ${c.A}, B ${c.B}, C ${c.C})`,
    CAU_KHONG_PHAI_CA_NGANH];
}

// Phiếu một doanh nghiệp: 8 tiêu chí + lý do điểm 0, đếm kết luận theo mức chứng cứ. Không liên hệ, không W9.
function inPhieu(du, khoa) {
  const b = du.bang.find((x) => String(x.doanhNghiepId) === String(khoa) || x.ten.toLowerCase().includes(String(khoa).toLowerCase()));
  if (!b) throw new Error(`Không có doanh nghiệp "${khoa}" trong bảng xếp hạng của lượt ${du.luot.id} (chỉ doanh nghiệp Đã chấm có phiếu).`);
  console.log([`PHIẾU — ${b.ten} (doanh nghiệp ${b.doanhNghiepId}, lượt ${du.luot.id}, phân khúc ${b.phanKhuc ?? '-'})`,
    `Điểm scout ${b.diem}/100, hạng máy chấm ${b.hangMay}${b.lyDoHang ? ` (${b.lyDoHang})` : ''}${b.choXemLai ? ' — CHỜ XEM LẠI' : ''}; hạng hiệu lực ${b.hang}`,
    ...TIEU_CHI.map((m) => `  ${m}: ${b.tieuChi[m].diem}${b.tieuChi[m].ly_do ? ` (${b.tieuChi[m].ly_do})` : ''}`),
    `Kết luận: ${b.soTrucTiep} thấy trực tiếp, ${b.soSuyLuan} suy luận, ${b.soKhongRo} không rõ; nguồn chưa kiểm được: ${b.nguonThieu.join(', ') || 'không'}`].join('\n'));
}

// Phần chữ (stderr) của `scout xem`: tách ra để test đo được đúng chữ chủ đọc. dayTrang = các dòng "đã đẩy lên trang" (đọc DB ở caller).
export function vanBanXem(du, id, soDong, dayTrang = []) {
  const toiDa = null; void toiDa;
  const cho = du.bang.filter((b) => b.choXemLai).length;
  const chotSom = du.luot.trangThai === 'Chốt sớm' || String(du.nhan ?? '').startsWith('đang chốt');
  return [`Lượt ${id}: ${du.luot.nganh}/${du.luot.khuVuc} — ${du.luot.trangThai} — ${soDong} doanh nghiệp đã chấm (bản rút gọn)`,
    ...(chotSom ? dongChotSom(du) : du.nhan ? [`*** ${du.nhan.toUpperCase()} ***: còn ${du.tienDo.nhanhConLai} nhánh quét, ${du.tienDo.soiDo} soi dở, ${du.tienDo.choSoi} chờ soi`, ...dongPhanKhuc(du.tienDo)] : []),
    ...dongThoiGian(du.thoiGian, chotSom),
    ...[].concat(dayTrang).filter(Boolean),
    ...(chotSom ? [] : dongOLoi(du.tienDo, id)),
    ...du.nhanhDungLoiSuat.map((x) => `Dừng theo lợi suất: ${x.soO} ô (${x.phanKhuc ?? '-'} / "${x.tuKhoa}" / tầng ${x.doSau}) — ${x.lyDo}`),
    `Chưa đủ dữ liệu: ${du.chuaDuDuLieu.length} · Không nhận: ${du.khongNhan.length} · Đã loại: ${du.daLoai.length}${cho ? ` · hạng A CHỜ XEM LẠI: ${cho} (scout xac-nhan ${id} <mã doanh nghiệp> | --bac --ghi-chu "…")` : ''}`,
    'TÌNH TRẠNG QUÉT:', ...dongTinhTrangQuet(du.tinhTrangQuet).map((d) => `  ${d}`)].join('\n');
}

export async function lenhXem(tham) {
  const id = Number(tham.vitri[0]);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Dùng: scout xem <số lượt> [--csv] [--day-du] [--phieu <mã doanh nghiệp>]');
  const dayDu = tham.co.day_du === true;
  const pool = moPool('worker');
  try {
    const du = await layBangScout(pool, id, { dayDu });
    if (tham.co.phieu !== undefined && tham.co.phieu !== true) { inPhieu(du, tham.co.phieu); return; }
    const rows = du.bang.map((b) => dongPhang(b, dayDu, du.nhan));
    if (dayDu) {
      const f = join(dungThuMuc('xuat'), `luot-${id}-day-du-${Date.now()}.csv`);
      writeFileSync(f, taoCsv(rows, COT_DAY_DU), { mode: 0o600 });
      chmodSync(f, 0o600);
      console.log(`Đã ghi bản ĐẦY ĐỦ (có W9 + liên hệ) ${rows.length} dòng: ${f} (quyền 600). Không in ra màn hình.`);
      return;
    }
    if (tham.co.csv) { process.stdout.write(taoCsv(rows)); return; }
    const toiDa = Number(tham.co.toi_da ?? 50);
    console.error(vanBanXem(du, id, rows.length, await cauDayTrang(pool, id)));
    console.table(rows.slice(0, toiDa).map((r) => ({ hang: r.hang, ten: r.ten, 'phân khúc': r.phan_khuc, điểm: r.diem, ...Object.fromEntries(TIEU_CHI.map((m) => [m, r[m]])), 'trực tiếp/suy luận/không rõ': `${r.so_truc_tiep}/${r.so_suy_luan}/${r.so_khong_ro}`, 'điểm 0 vì': r.diem_0_vi_sao })));
    for (const x of du.chuaDuDuLieu) console.error(`  Chưa đủ dữ liệu: ${x.ten} — thiếu ${x.dieuKienThieu.join(', ') || '?'}`);
    for (const x of du.khongNhan) console.error(`  Không nhận: ${x.ten} — không đạt ${x.dieuKienKhongDat.join(', ') || '?'}`);
    for (const x of du.daLoai) console.error(`  Đã loại: ${x.ten} — ${x.lyDo}`);
  } finally {
    await pool.end();
  }
}

export async function lenhXacNhan(tham) {
  const luot = Number(tham.vitri[0]), dn = Number(tham.vitri[1]);
  if (!Number.isInteger(luot) || luot <= 0 || !Number.isInteger(dn) || dn <= 0) throw new Error('Dùng: scout xac-nhan <lượt> <mã doanh nghiệp> [--bac --ghi-chu "lý do"]');
  const pool = moPool('worker');
  try {
    const kq = await xacNhanHang(pool, luot, dn, { ketQua: tham.co.bac ? 'bac' : 'xac_nhan', ghiChu: typeof tham.co.ghi_chu === 'string' ? tham.co.ghi_chu : null });
    console.log(kq.ketQua === 'xac_nhan' ? `Đã xác nhận: doanh nghiệp ${dn} vào danh sách hạng A của lượt ${luot}.` : `Đã bác: doanh nghiệp ${dn} tính hạng B (kèm ghi chú).`);
  } finally {
    await pool.end();
  }
}

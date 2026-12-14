// scout luot mo --nganh <mã> --khu-vuc <mã>
import { napNganh, napKhuVuc, napScout } from '../chung/cau-hinh.mjs';
import { dungTheoLoiSuat } from '../tim/loi-suat.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { moPool } from '../chung/db.mjs';
import { moLuot, apLoiSuatChoLuotCu, moLaiOBoQua, datLaiOLoi } from '../tim/luu.mjs';

export async function lenhLuot(tham) {
  const [con] = tham.vitri;
  if (con === 'ap-loi-suat') return lenhApLoiSuat(tham);
  if (con === 'quet-them') return lenhQuetThem(tham);
  if (con === 'dat-lai-o-loi') return lenhDatLaiOLoi(tham);
  if (con !== 'mo') throw new Error('Dùng: scout luot mo --nganh <mã> --khu-vuc <mã> [--muc-tieu-phut <phút>] | scout luot ap-loi-suat <lượt> | scout luot quet-them <lượt> [--tu-khoa <từ khoá>] | scout luot dat-lai-o-loi <lượt>');
  const nganh = tham.co.nganh;
  const khuVuc = tham.co.khu_vuc;
  if (typeof nganh !== 'string' || typeof khuVuc !== 'string') throw new Error('Thiếu --nganh hoặc --khu-vuc');
  const cfgNganh = napNganh(nganh); // ngành/khu vực không có trong config -> không mở lượt (R1)
  const cfgKhuVuc = napKhuVuc(khuVuc);
  const cfgScout = napScout();
  let mucTieuPhut = null;
  if ('muc_tieu_phut' in tham.co) { // thời gian MỤC TIÊU để báo cáo, không phải hạn dừng (QD-027)
    mucTieuPhut = Number(tham.co.muc_tieu_phut);
    if (!Number.isInteger(mucTieuPhut) || mucTieuPhut <= 0) throw new Error('--muc-tieu-phut phải là số nguyên dương (phút)');
  }
  const pool = moPool('worker');
  try {
    const { luotId, soO, boCham } = await moLuot(pool, { nganh, khuVuc, cfgNganh, cfgKhuVuc, cfgScout, mucTieuPhut });
    console.log(`Đã mở lượt ${luotId} (${boCham === 'scout' ? 'scout' : 'cơ hội'}): ${nganh} / ${khuVuc} — ${cfgNganh.tu_khoa_maps.length} từ khoá${boCham === 'scout' ? `, ${cfgNganh.phan_khuc.length} phân khúc` : ''}, ${soO} ô khởi đầu${mucTieuPhut ? `, mục tiêu ${mucTieuPhut} phút (không phải hạn dừng)` : ''}. Chạy: scout chay tim --luot ${luotId}`);
  } finally {
    await pool.end();
  }
}

// scout luot ap-loi-suat <lượt>: áp luật dừng theo lợi suất cho lượt đã quét trước T-010 (lợi suất từng ô được ƯỚC LƯỢNG từ thay_luc; có nhật ký, không xoá gì).
async function lenhApLoiSuat(tham) {
  const luotId = Number(tham.vitri[1]);
  if (!Number.isInteger(luotId) || luotId <= 0) throw new Error('Dùng: scout luot ap-loi-suat <lượt>');
  const pool = moPool('worker');
  try {
    const kq = await apLoiSuatChoLuotCu(pool, luotId, napScout().maps.loi_suat, dungTheoLoiSuat);
    const tomTat = kq.nhomDung.map((n) => `"${n.tuKhoa}" tầng ${n.doSau}: bỏ qua ${n.soBoQua} ô`).join('; ') || 'không nhóm nào hết lợi suất';
    await ghiNhatKy(pool, { luotId, agent: 'cli', loai: 'ap_loi_suat', noiDung: `ước lượng lợi suất ${kq.oUocLuong} ô đã quét; ${tomTat}` });
    console.log(`Đã ước lượng lợi suất ${kq.oUocLuong} ô; ${tomTat}.`);
  } finally {
    await pool.end();
  }
}

// scout luot quet-them <lượt> [--tu-khoa X]: mở lại các ô đã bỏ qua vì lợi suất để quét thêm cho chắc.
async function lenhQuetThem(tham) {
  const luotId = Number(tham.vitri[1]);
  if (!Number.isInteger(luotId) || luotId <= 0) throw new Error('Dùng: scout luot quet-them <lượt> [--tu-khoa <từ khoá>]');
  if ('tu_khoa' in tham.co && !(typeof tham.co.tu_khoa === 'string' && tham.co.tu_khoa.trim())) throw new Error('--tu-khoa cần một giá trị. Dùng: scout luot quet-them <lượt> [--tu-khoa <từ khoá>]'); // thiếu giá trị KHÔNG được hiểu là "mọi từ khoá"
  const tuKhoa = 'tu_khoa' in tham.co ? tham.co.tu_khoa : null;
  const pool = moPool('worker');
  try {
    const n = await moLaiOBoQua(pool, luotId, tuKhoa);
    await ghiNhatKy(pool, { luotId, agent: 'cli', loai: 'quet_them', noiDung: `mở lại ${n} ô đã bỏ qua vì lợi suất${tuKhoa ? ` (từ khoá "${tuKhoa}")` : ''}` });
    console.log(`Đã mở lại ${n} ô của lượt ${luotId}; chạy: scout chay tim --luot ${luotId}`);
  } finally {
    await pool.end();
  }
}

// scout luot dat-lai-o-loi <lượt>: ô 'loi' của lượt về 'cho', so_lan_loi = 0 (vd lỗi oan do trình duyệt chết). Có nhật ký.
async function lenhDatLaiOLoi(tham) {
  const luotId = Number(tham.vitri[1]);
  if (!Number.isInteger(luotId) || luotId <= 0) throw new Error('Dùng: scout luot dat-lai-o-loi <lượt>');
  const pool = moPool('worker');
  try {
    const n = await datLaiOLoi(pool, luotId);
    await ghiNhatKy(pool, { luotId, agent: 'cli', loai: 'dat_lai_o_loi', noiDung: `đưa ${n} ô lỗi về hàng chờ` });
    console.log(`Đã đưa ${n} ô lỗi của lượt ${luotId} về hàng chờ; chạy: scout chay tim --luot ${luotId}`);
  } finally {
    await pool.end();
  }
}

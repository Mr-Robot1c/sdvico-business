// scout luot mo --nganh <mã> --khu-vuc <mã>
import { napNganh, napKhuVuc, napScout } from '../chung/cau-hinh.mjs';
import { dungTheoLoiSuat } from '../tim/loi-suat.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { moPool } from '../chung/db.mjs';
import { moLuot, apLoiSuatChoLuotCu, moLaiOBoQua, datLaiOLoi } from '../tim/luu.mjs';
import { chotLuot, moLaiLuot, doiMucTieu } from '../soi/chot-luot.mjs';
import { docSoThap, soVn } from '../chung/muc-tieu.mjs';

export async function lenhLuot(tham) {
  const [con] = tham.vitri;
  if (con === 'ap-loi-suat') return lenhApLoiSuat(tham);
  if (con === 'quet-them') return lenhQuetThem(tham);
  if (con === 'dat-lai-o-loi') return lenhDatLaiOLoi(tham);
  if (con === 'chot') return lenhChot(tham);
  if (con === 'mo-lai') return lenhMoLai(tham);
  if (con === 'muc-tieu') return lenhMucTieu(tham);
  if (con !== 'mo') throw new Error('Dùng: scout luot mo --nganh <mã> --khu-vuc <mã> [--muc-tieu-phut <phút>] [--muc-tieu-so N [--muc-tieu-diem X] | --khong-muc-tieu] | scout luot ap-loi-suat <lượt> | scout luot quet-them <lượt> [--tu-khoa <từ khoá>] | scout luot dat-lai-o-loi <lượt> | scout luot chot <lượt> | scout luot mo-lai <lượt> (--muc-tieu-so N [--muc-tieu-diem X] | --khong-muc-tieu) | scout luot muc-tieu <lượt> (--so N [--diem X] | --bo)');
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
  const mucTieu = mucTieuTuCo(tham.co, { so: 'muc_tieu_so', diem: 'muc_tieu_diem', khong: 'khong_muc_tieu' }); // undefined = lấy từ config (R114)
  const pool = moPool('worker');
  try {
    const { luotId, soO, boCham } = await moLuot(pool, { nganh, khuVuc, cfgNganh, cfgKhuVuc, cfgScout, mucTieuPhut, mucTieu });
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

// --muc-tieu-so N [--muc-tieu-diem X] | --khong-muc-tieu → { so, diem? } | null; không cờ nào → undefined. Hai kiểu cùng lúc / thiếu giá trị → lỗi cách dùng (R116).
export function mucTieuTuCo(co, ten) {
  const coKhong = ten.khong in co;
  const coSo = ten.so in co;
  if (coKhong && (coSo || ten.diem in co)) throw new Error(`TỪ CHỐI: --${ten.khong.replace(/_/g, '-')} không đi cùng --${ten.so.replace(/_/g, '-')} / --${ten.diem.replace(/_/g, '-')}.`);
  if (coKhong) return null;
  if (ten.diem in co && !coSo) throw new Error(`TỪ CHỐI: --${ten.diem.replace(/_/g, '-')} chỉ đi cùng --${ten.so.replace(/_/g, '-')}.`);
  if (!coSo) return undefined;
  if (co[ten.so] === true) throw new Error(`TỪ CHỐI: --${ten.so.replace(/_/g, '-')} cần một số nguyên dương.`);
  if (ten.diem in co && co[ten.diem] === true) throw new Error(`TỪ CHỐI: --${ten.diem.replace(/_/g, '-')} cần một số (bội của 2,5 trong 0–100).`);
  return { so: co[ten.so], diem: ten.diem in co ? docSoThap(co[ten.diem]) : undefined };
}

const soLuot = (tham, cachDung) => {
  const luotId = Number(tham.vitri[1]);
  if (!Number.isInteger(luotId) || luotId <= 0) throw new Error(`Dùng: ${cachDung}`);
  return luotId;
};

// scout luot chot <lượt>: ngừng việc trên Maps, soi nốt, rồi Chốt sớm (R116 a). Không mở Maps / trình duyệt.
async function lenhChot(tham) {
  const luotId = soLuot(tham, 'scout luot chot <lượt>');
  const cfg = napScout();
  const pool = moPool('worker');
  try {
    const kq = await chotLuot(pool, luotId, { nenTang: cfg.ten_mien_nen_tang });
    console.log(kq.chotSom ? `Đã chốt lượt ${luotId}: Chốt sớm.` : `Đã ghi lệnh chốt lượt ${luotId}: ngừng việc trên Maps; còn ${kq.conSoi} doanh nghiệp chờ soi / soi dở — chạy: scout chay soi --luot ${luotId} (lượt thành Chốt sớm khi soi xong).`);
  } finally {
    await pool.end();
  }
}

// scout luot mo-lai <lượt> (--muc-tieu-so N [--muc-tieu-diem X] | --khong-muc-tieu): chỉ lượt Chốt sớm (R116 b).
async function lenhMoLai(tham) {
  const luotId = soLuot(tham, 'scout luot mo-lai <lượt> (--muc-tieu-so N [--muc-tieu-diem X] | --khong-muc-tieu)');
  const mucTieu = mucTieuTuCo(tham.co, { so: 'muc_tieu_so', diem: 'muc_tieu_diem', khong: 'khong_muc_tieu' });
  const pool = moPool('worker');
  try {
    const kq = await moLaiLuot(pool, luotId, { mucTieu, cfg: napScout() });
    console.log(`Đã mở lại lượt ${luotId}: ${kq.mucTieu ? `mục tiêu ${kq.mucTieu.so} doanh nghiệp từ ${soVn(kq.mucTieu.diem)} điểm` : 'không mục tiêu (chạy tới đầy đủ)'}. Chạy: scout chay nen --luot ${luotId}`);
  } finally {
    await pool.end();
  }
}

// scout luot muc-tieu <lượt> (--so N [--diem X] | --bo): lượt Đang chạy (R116 c).
async function lenhMucTieu(tham) {
  const luotId = soLuot(tham, 'scout luot muc-tieu <lượt> (--so N [--diem X] | --bo)');
  const mucTieu = mucTieuTuCo(tham.co, { so: 'so', diem: 'diem', khong: 'bo' });
  if (mucTieu === undefined) throw new Error('Dùng: scout luot muc-tieu <lượt> (--so N [--diem X] | --bo)');
  const pool = moPool('worker');
  try {
    const kq = await doiMucTieu(pool, luotId, { mucTieu, cfg: napScout() });
    console.log(kq.mucTieu ? `Đã đổi mục tiêu lượt ${luotId}: ${kq.mucTieu.so} doanh nghiệp từ ${soVn(kq.mucTieu.diem)} điểm.` : `Đã bỏ mục tiêu kết quả của lượt ${luotId} (chạy tới đầy đủ).`);
  } finally {
    await pool.end();
  }
}

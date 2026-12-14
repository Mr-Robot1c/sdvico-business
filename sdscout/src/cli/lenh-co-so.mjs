// scout khoi-phuc <cơ sở> | xoa-lien-he <giá trị> | xoa-lien-he --co-so <mã cơ sở> | xoa-lien-he --hoan-tat <mã yêu cầu> | don [--thu]
import { moPool } from '../chung/db.mjs';
import { napScout } from '../chung/cau-hinh.mjs';
import { canBiMat, thuMucDuLieu } from '../chung/env.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { xoaLienHe, xoaLienHeTheoCoSo, donTheoHanLuu, danhDauYeuCauXong, soYeuCauQuaHan } from '../chung/xoa-don.mjs';
import { saoLuu } from '../chung/sao-luu.mjs';
import { khoiPhucCoSo } from '../tim/luu.mjs';
import { join } from 'node:path';
import { thuHoiLenTrang, donTrang, LoiKho } from '../day/thu-hoi-trang.mjs';
import { CAU_NHAC_THU_HOI, cauDaDuyetSeMat } from '../day/da-duyet.mjs';

async function voiPool(fn) {
  const pool = moPool('worker');
  try { return await fn(pool); } finally { await pool.end(); }
}

export async function lenhKhoiPhuc(tham) {
  const id = Number(tham.vitri[0]);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Dùng: scout khoi-phuc <id cơ sở>');
  await voiPool(async (pool) => {
    if (!(await khoiPhucCoSo(pool, id))) throw new Error(`Cơ sở ${id} không tồn tại hoặc không ở trạng thái Đã loại.`);
    await ghiNhatKy(pool, { agent: 'cli', loai: 'khoi_phuc', noiDung: `chủ khôi phục cơ sở ${id} về Đã tìm thấy` });
    console.log(`Đã khôi phục cơ sở ${id} về "Đã tìm thấy" (Agent 1 sẽ đọc chi tiết ở lần chạy sau).`);
  });
}

// Chụp sao lưu mới (giữ 1 bản, xoá mọi bản cũ) rồi đánh dấu yêu cầu XONG. Lỗi = yêu cầu CHƯA xong (P-14), chạy lại bằng --hoan-tat <mã yêu cầu>.
export async function hoanTatYeuCau(pool, yeuCauId, { chupSaoLuu = saoLuu, thuHoiTrang = thuHoiLenTrang } = {}) { // tham số thứ ba: để test tiêm sao lưu / kho giả
  try {
    const sl = await chupSaoLuu({ giu: 1 });
    const trang = await thuHoiTrang(pool); // T-071: thu hồi lan lên trang TRƯỚC khi đánh dấu xong; bat=false thì bỏ qua, lỗi kho thì yêu cầu ở lại "đang xử lý"
    await danhDauYeuCauXong(pool, yeuCauId);
    await ghiNhatKy(pool, { agent: 'cli', loai: 'xoa_lien_he', noiDung: `yêu cầu ${yeuCauId} XONG: đã chụp sao lưu mới, xoá ${sl.daXoa.length} bản cũ` });
    console.log(`Đã chụp sao lưu mới và xoá ${sl.daXoa.length} bản cũ: yêu cầu ${yeuCauId} XONG.`);
    if (trang.boQua) console.log('Bước kho của trang: bỏ qua (trang_theo_doi.bat tắt và chưa từng đẩy lượt thật nào).');
    if (!trang.boQua) console.log(`Đã thu hồi lên trang: xoá ${trang.xoaDoanhNghiep} doanh nghiệp, ${trang.xoaLienHe} liên hệ, ${trang.xoaW9} W9.`);
    console.log(CAU_NHAC_THU_HOI);
  } catch (e) {
    if (e instanceof LoiKho) { // kho của trang không thu hồi được: chỉ SQLSTATE + ràng buộc + bảng (đã làm sạch), không message của Postgres
      await ghiNhatKy(pool, { agent: 'cli', loai: 'xoa_lien_he', muc: 'loi', noiDung: `yêu cầu ${yeuCauId} CHƯA XONG: thu hồi lên trang lỗi (${e.message})` });
      throw new Error(`Yêu cầu xoá ${yeuCauId} CHƯA XONG: DB scout và sao lưu đã xong nhưng kho của trang không thu hồi được (${e.message}). Chạy lại khi kho trả lời: scout xoa-lien-he --hoan-tat ${yeuCauId} (làm lại cả sao lưu lẫn thu hồi).`);
    }
    await ghiNhatKy(pool, { agent: 'cli', loai: 'xoa_lien_he', muc: 'loi', noiDung: `yêu cầu ${yeuCauId} CHƯA XONG: sao lưu mới lỗi (${String(e.message).slice(0, 200)})` });
    throw new Error(`Yêu cầu xoá ${yeuCauId} CHƯA XONG: DB đã xoá nhưng chụp sao lưu mới lỗi (${e.message}). Sửa lỗi (docker chạy, đủ đĩa) rồi chạy: scout xoa-lien-he --hoan-tat ${yeuCauId}. Các bản sao lưu cũ có thể còn liên hệ.`);
  }
}

export async function lenhXoaLienHe(tham) {
  const gt = tham.vitri[0];
  const hoanTat = tham.co.hoan_tat, coSo = tham.co.co_so;
  if (!gt && hoanTat === undefined && coSo === undefined) throw new Error('Dùng: scout xoa-lien-he <SĐT|email|URL> | --co-so <mã cơ sở> | --hoan-tat <mã yêu cầu>  [--nhan-luc <ISO>]');
  const nhanLuc = tham.co.nhan_luc ? new Date(tham.co.nhan_luc) : new Date();
  if (Number.isNaN(nhanLuc.getTime())) throw new Error('--nhan-luc không phải thời điểm hợp lệ (vd 2026-12-14T09:00:00+07:00)');
  await voiPool(async (pool) => {
    if (hoanTat !== undefined) { // đường hoàn tất khi lần trước chụp sao lưu lỗi
      const id = Number(hoanTat);
      const { rows: [yc] } = Number.isInteger(id) ? await pool.query('SELECT id, xong_luc FROM scout.yeu_cau_xoa WHERE id = $1', [id]) : { rows: [] };
      if (!yc) throw new Error(`Không có yêu cầu xoá ${hoanTat}`);
      if (yc.xong_luc) { console.log(`Yêu cầu ${id} đã xong từ trước (${yc.xong_luc.toISOString()}).`); return; }
      await hoanTatYeuCau(pool, id);
      return;
    }
    const tuyChon = { khoaHmac: canBiMat('SCOUT_HMAC_KEY'), thuMucAnh: join(thuMucDuLieu(), 'anh'), thuMucXuat: join(thuMucDuLieu(), 'xuat'), nhanLuc };
    const kq = coSo !== undefined ? await xoaLienHeTheoCoSo(pool, Number(coSo), tuyChon) : await xoaLienHe(pool, gt, tuyChon);
    console.log(`Đã xoá trong DB: ${kq.coSo} cơ sở khớp, ${kq.lienHeDaXoa} liên hệ, ${kq.soFileXuat} file xuất, ${kq.dauBam} dấu băm đã lưu (cờ không liên hệ đã đặt).`);
    await hoanTatYeuCau(pool, kq.yeuCauId);
    const { rows } = await pool.query('SELECT nhan_luc, xong_luc FROM scout.yeu_cau_xoa');
    console.log(`Số yêu cầu xoá quá 72 giờ: ${soYeuCauQuaHan(rows)}`);
  });
}

export async function lenhDon(tham) {
  const cfg = napScout();
  await voiPool(async (pool) => {
    const thu = tham.co.thu === true;
    const d = thuMucDuLieu();
    const kq = await donTheoHanLuu(pool, cfg.han_luu, { thuMuc: { anh: [join(d, 'anh'), join(d, 'anh-loi')], phienAi: [join(d, 'phien-ai')], xuat: [join(d, 'xuat')] }, thu });
    console.log(`${thu ? '[thử] sẽ xoá' : 'Đã xoá'}: ${kq.lienHeCaNhan} liên hệ cá nhân quá ${cfg.han_luu.lien_he_ca_nhan_thang} tháng, ${kq.chuaDatHanHoSoSoi ? 'chưa đặt hạn lưu hồ sơ soi (R74: không xoá gì của hồ sơ soi)' : `${kq.ketLuanQuaHan} kết luận + ${kq.lanChamQuaHan} lần chấm + ${kq.hoSoSoiQuaHan} hồ sơ soi của doanh nghiệp có lần soi gần nhất quá ${cfg.han_luu.ho_so_soi_thang} tháng (giữ doanh nghiệp, khoá, cờ)}`}, ${kq.anh} ảnh quá ${cfg.han_luu.anh_ngay} ngày, ${kq.phienAi} file phiên AI + ${kq.fileXuat} file xuất quá 90 ngày, ${kq.nhatKy} dòng nhật ký quá ${cfg.han_luu.nhat_ky_ngay} ngày.`);
    if (!thu) await ghiNhatKy(pool, { agent: 'cli', loai: 'don', noiDung: `dọn: ${kq.lienHeCaNhan} liên hệ, ${kq.hoSoDaXoa ?? 0} hồ sơ soi, ${kq.lanChamDaXoa ?? 0} lần chấm, ${kq.ketLuanDaXoa ?? 0} kết luận (quá hạn), ${kq.anh} ảnh, ${kq.phienAi} phiên AI, ${kq.fileXuat} file xuất, ${kq.nhatKy} nhật ký` });
    // T-071: phần kho của trang (bat=false thì bỏ qua). --thu chỉ ĐẾM; chạy thật = thu hồi toàn cục + xoá bản chụp quá hạn. Kho không trả lời → thoát khác 0, mai chạy lại.
    let trang;
    try { trang = await donTrang(pool, { thu }); } catch (e) {
      if (!(e instanceof LoiKho)) throw e;
      if (thu) { console.log(`[thử] kho của trang: không đếm được (${e.message}).`); return; }
      await ghiNhatKy(pool, { agent: 'cli', loai: 'don', muc: 'loi', noiDung: `dọn phần kho của trang LỖI (${e.message}); dọn ở máy đã xong, chạy lại scout don vào hôm sau` });
      throw new Error(`Dọn phần kho của trang LỖI (${e.message}). Phần dọn ở máy này đã xong; chạy lại scout don khi kho trả lời (launchd chạy lại mai).`);
    }
    if (trang.boQua) { console.log('Kho của trang: bỏ qua (trang_theo_doi.bat tắt và chưa từng đẩy lượt thật nào).'); return; }
    if (trang.thu) console.log(`[thử] kho của trang: sẽ xoá ${trang.sapXoa} bản chụp quá ${trang.thang} tháng. ${trang.daDuyetSeMat === null ? 'Không đếm được số công ty Đã duyệt sẽ mất (kho chưa có bản 0002).' : cauDaDuyetSeMat(trang.daDuyetSeMat, 'xoá bản chụp hết hạn trong 30 ngày tới')}`);
    else {
      console.log(`Kho của trang: thu hồi xoá ${trang.thuHoi.xoaDoanhNghiep} doanh nghiệp, ${trang.thuHoi.xoaLienHe} liên hệ, ${trang.thuHoi.xoaW9} W9; xoá ${trang.luot} bản chụp quá hạn, dọn ${trang.doanhNghiep} doanh nghiệp mồ côi.`);
      await ghiNhatKy(pool, { agent: 'cli', loai: 'don', noiDung: `dọn kho của trang: ${trang.luot} bản chụp quá hạn, ${trang.doanhNghiep} doanh nghiệp mồ côi, thu hồi ${trang.thuHoi.xoaDoanhNghiep} doanh nghiệp` });
    }
  });
}

// scout go-lien-he-sai-nguon <tên miền nguồn> [--xac-nhan]: MẶC ĐỊNH chỉ đếm; --xac-nhan mới xoá. Gỡ liên hệ trích từ tên miền khác tên miền web đã khai (R21).
export async function lenhGoLienHeSaiNguon(tham) {
  const mien = tham.vitri[0];
  if (!mien) throw new Error('Dùng: scout go-lien-he-sai-nguon <tên miền nguồn> [--xac-nhan]  (mặc định chỉ đếm)');
  const { goLienHeSaiNguon } = await import('../chung/xoa-don.mjs');
  await voiPool(async (pool) => {
    const kq = await goLienHeSaiNguon(pool, mien, { thu: !tham.co.xac_nhan });
    console.log(`${tham.co.xac_nhan ? 'Đã gỡ ' : '[chỉ đếm — thêm --xac-nhan để xoá] '}${kq.soLienHe} liên hệ từ ${mien} của ${kq.soCoSo} cơ sở.`);
  });
}

// Thu hồi lan lên kho của trang (ADR 0005 D4/D9, T-071): dùng cho `scout xoa-lien-he`, `scout don`, `scout day-trang --thu-hoi`.
// `trang_theo_doi.bat = false` → bỏ qua hẳn bước kho. `bat = true` → bước kho BẮT BUỘC: lỗi nào cũng ném `LoiKho` (thông điệp đã làm sạch: SQLSTATE + ràng buộc + bảng,
// KHÔNG message / detail / tham số của Postgres) để lệnh gọi giữ yêu cầu ở trạng thái "đang xử lý" và thoát khác 0.
import { napScout } from '../chung/cau-hinh.mjs';
import { moKho as moKhoThat, moTaLoi } from './ket-noi-kho.mjs';
import { thuHoi, demBanChupHetHan, xoaBanChupHetHan } from './ghi-kho.mjs';
import { dungThuHoi, khoaChoKho, phepDayTu } from './dung-lo.mjs';
import { demDaDuyetSapMat } from './da-duyet.mjs';
import { daTungDayTrang } from './so-day.mjs';

export class LoiKho extends Error { constructor(msg) { super(msg); this.name = 'LoiKho'; } }

const cauHinhTrang = (cauHinh) => cauHinh ?? napScout();
// F-15: `bat = false` chỉ chặn việc ĐẨY. Đã từng đẩy dữ liệu thật thì bước kho vẫn bắt buộc (nối được → thu hồi; không nối được → yêu cầu ở lại "đang xử lý").
const phaiDungKho = async (poolScout, cfg) => cfg.trang_theo_doi.bat || daTungDayTrang(poolScout);

async function voiKho(moKho, viec) {
  let kho = null;
  try {
    kho = moKho();
    return await viec(kho);
  } catch (e) {
    throw new LoiKho(moTaLoi(e));
  } finally {
    await kho?.end().catch(() => {});
  }
}

/** Thu hồi toàn cục từ DB scout lên kho. @returns { boQua: true } khi `bat = false`; còn lại số đếm của `thuHoi()` (đã COMMIT). */
export async function thuHoiLenTrang(poolScout, { cauHinh = null, moKho = moKhoThat } = {}) {
  if (!(await phaiDungKho(poolScout, cauHinhTrang(cauHinh)))) return { boQua: true };
  const phep = phepDayTu(cauHinhTrang(cauHinh).trang_theo_doi); // QD-047: liên hệ loại không được phép đẩy thì cũng không được ở lại kho
  return voiKho(moKho, async (kho) => {
    const th = await dungThuHoi(poolScout, await khoaChoKho(kho), phep);
    return { boQua: false, ...(await thuHoi(kho, th)) };
  });
}

/**
 * `scout don` phần kho: thu hồi toàn cục + xoá bản chụp quá hạn (`han_luu.ban_chup_trang_thang`). `thu` = chỉ ĐẾM (SELECT), không xoá gì.
 * @returns { boQua: true } | { boQua: false, thu: true, sapXoa, daDuyetSeMat } | { boQua: false, thu: false, thuHoi, luot, doanhNghiep }
 */
export async function donTrang(poolScout, { cauHinh = null, thu = false, moKho = moKhoThat } = {}) {
  const cfg = cauHinhTrang(cauHinh);
  if (!(await phaiDungKho(poolScout, cfg))) return { boQua: true };
  const thang = cfg.han_luu.ban_chup_trang_thang;
  return voiKho(moKho, async (kho) => {
    if (thu) {
      const daDuyetSeMat = await demDaDuyetSapMat(kho, { thang, ngay: 30 }).catch(() => null); // kho chưa có bản 0002 → nói rõ là không đếm được, không đoán
      return { boQua: false, thu: true, thang, sapXoa: await demBanChupHetHan(kho, { thang }), daDuyetSeMat };
    }
    const th = await dungThuHoi(poolScout, await khoaChoKho(kho), phepDayTu(cfg.trang_theo_doi));
    const so = await thuHoi(kho, th);
    const het = await xoaBanChupHetHan(kho, { thang });
    return { boQua: false, thu: false, thuHoi: so, luot: het.luot, doanhNghiep: het.doanhNghiep };
  });
}

// `scout day-trang` (ADR 0005 D5): đẩy kết quả scout lên kho của trang theo dõi. Mac mini GỌI RA, không mở cổng.
// Mọi nhánh chỉ in SỐ ĐẾM: không in giá trị liên hệ, W9, thân lô, chuỗi nối, mật khẩu — kể cả khi lỗi (P-38c, 35 X-3).
// T-063: --mau, --go-mau, --go-luot, --thu. T-070: `day-trang <lượt> [--day-du]` (dựng lô từ layBangScout, `src/day/dung-lo.mjs`) và `--thu-hoi`.
import { napDiemScout } from '../chung/cau-hinh.mjs';
import { kiemLo } from '../../web/chung/khuon-lo.mjs';
import { dungLoMau } from '../day/lo-mau.mjs';
import { moKho, moTaLoi, LoiNghiepVu } from '../day/ket-noi-kho.mjs';
import { ghiLo, goMau, goLuot, thuHoi } from '../day/ghi-kho.mjs';
import { demDaDuyetChiOLuot, cauDaDuyetSeMat } from '../day/da-duyet.mjs';
import { napScout } from '../chung/cau-hinh.mjs';
import { moPool } from '../chung/db.mjs';
import { daTungDayTrang } from '../day/so-day.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { dungLo as dungLoTuDb, dungThuHoi, khoaChoKho, thongKeMoi, phepDayTu } from '../day/dung-lo.mjs';

// Mặc định thật: mở DB scout (worker), lấy khoá băm (kho có dữ liệu mà khoá vừa sinh → dừng), dựng lô. Test tiêm `dungLo` riêng.
async function dungLoThat(moScout, luotId, { dayDu, thongKe, kho, phep }) {
  const pool = moScout();
  try {
    const khoaDinhDanh = await khoaChoKho(kho);
    // 37 R111: trần TỔNG bản sao logo ở trang. Không nối kho (--thu) thì không biết kho đang giữ bao nhiêu: coi như kho trống.
    const daCo = new Map(kho ? (await kho.query('SELECT l.dinh_danh, octet_length(l.du_lieu)::int AS n FROM trang.logo l JOIN trang.doanh_nghiep d ON d.dinh_danh = l.dinh_danh WHERE NOT d.la_mau')).rows.map((r) => [r.dinh_danh, r.n]) : []);
    const logoTran = { tranByte: Math.floor(napScout().trang_theo_doi.logo_tong_mb * 1_000_000), daCo }; // 1 MB = 1.000.000 byte (AC-270: 990 KB + 10 KB = đúng 1 MB)
    return await dungLoTuDb(pool, Number(luotId), { dayDu, khoaDinhDanh, thongKe, logoTran, phep });
  } finally { await pool.end(); }
}

// Sau COMMIT của kho: ghi sổ "lượt này đã đẩy lúc nào" (scout.luot_day_trang) + một dòng nhật ký `day_trang` (chỉ số đếm).
async function ghiSoDayThat(moScout, luotId, { dayDu, soDong, ghiChu }) {
  const pool = moScout();
  try {
    await pool.query(`INSERT INTO scout.luot_day_trang (luot_id, day_du, so_dong) VALUES ($1,$2,$3) ON CONFLICT (luot_id) DO UPDATE SET day_luc = now(), day_du = EXCLUDED.day_du, so_dong = EXCLUDED.so_dong`, [luotId, dayDu, soDong]);
    await ghiNhatKy(pool, { luotId, agent: 'cli', loai: 'day_trang', noiDung: `đẩy lượt ${luotId} lên trang (${dayDu ? 'đầy đủ' : 'rút gọn'}): ${ghiChu}` });
  } finally { await pool.end(); }
}

const CACH_DUNG = `Cách dùng:
  scout day-trang --mau [--thu]                 ghi lượt mẫu (dữ liệu giả) vào kho; --thu chỉ dựng + kiểm lô, không nối kho
  scout day-trang --go-mau                      gỡ trọn dữ liệu mẫu (cả theo dõi, ghi chú, nhật ký của doanh nghiệp mẫu); không đụng lượt thật
  scout day-trang --go-luot <mã> --xac-nhan     gỡ hẳn một lượt THẬT khỏi trang
  scout day-trang <lượt> [--day-du] [--thu]     đẩy lượt thật từ DB scout; mặc định bản rút gọn (không liên hệ, không W9); --day-du cần config trang_theo_doi.day_lien_he; --thu chỉ dựng + kiểm lô
  scout day-trang --thu-hoi [--thu]              thu hồi toàn cục lên kho (doanh nghiệp L4, liên hệ đã xoá, trạng thái hiện tại); cần config trang_theo_doi.bat`;

function kiemVaIn(lo, ra, loiRa) {
  const loi = kiemLo(lo, { diemScout: napDiemScout() });
  if (loi.length) { loiRa(`Lô không đúng khuôn (${loi.length} lỗi), KHÔNG ghi gì:`); for (const l of loi.slice(0, 10)) loiRa(`  - ${l}`); throw new LoiNghiepVu('Lô bị từ chối.', 1); }
  return loi;
}
const cauCat = (t) => (t.truongBiCat || t.dongW9Bo || t.lienHeBo || t.daLoaiBo ? `Làm sạch lô: cắt ${t.truongBiCat} trường chữ về trần, bỏ ${t.dongW9Bo} dòng W9 (link không an toàn), ${t.lienHeBo} liên hệ sai khuôn, ${t.daLoaiBo} dòng Đã loại thiếu lý do.` : null);
const dem = (lo) => ({ dong: lo.dong.length, daCham: lo.dong.filter((d) => d.loai_dong === 'da_cham').length, lienHe: lo.lien_he?.length ?? 0, w9: lo.w9?.length ?? 0, thuongHieu: lo.thuong_hieu?.length ?? 0, logo: lo.logo?.length ?? 0 });

/** @param deps { moKho, ra, loiRa, dungLo, cauHinh ({ bat, day_lien_he, loai_lien_he_day?, day_w9? }), ghiSo } — tiêm được để test; mặc định dùng thật. @returns mã thoát (0 = ổn) */
export async function chayDayTrang({ co, vitri }, deps = {}) {
  const { moKho: mo = moKho, ra = console.log, loiRa = console.error, moScout = () => moPool('worker') } = deps;
  const dungLo = deps.dungLo ?? ((id, o) => dungLoThat(moScout, id, o));
  const ghiSo = deps.ghiSo ?? ((id, o) => ghiSoDayThat(moScout, id, o));
  let kho = null;
  try {
    const che = ['mau', 'go_mau', 'go_luot', 'thu_hoi'].filter((k) => co[k]);
    if (che.length > 1 || (che.length === 1 && vitri.length) || (!che.length && !vitri.length) || vitri.length > 1) { loiRa(CACH_DUNG); return 2; }

    if (co.go_luot) {
      const ma = Number(co.go_luot);
      if (!Number.isSafeInteger(ma) || ma < 1) { loiRa('--go-luot cần mã lượt là số nguyên dương.'); return 2; }
      kho = mo();
      // P-67: báo SỐ công ty Đã duyệt sẽ mất (chỉ số; tên chỉ ở trang). Không đếm được (kho chưa có bản 0002, hoặc không nối được) thì nói rõ, không đoán.
      const mat = await demDaDuyetChiOLuot(kho, ma, false).catch(() => null);
      const cauMat = mat === null ? 'Không đếm được số công ty Đã duyệt sẽ mất (kho chưa có bản 0002 hoặc không trả lời).' : cauDaDuyetSeMat(mat, `gỡ lượt ${ma}`);
      if (co.xac_nhan !== true) { loiRa(`Gỡ hẳn lượt ${ma} khỏi trang xoá luôn theo dõi/ghi chú của những doanh nghiệp chỉ có ở lượt này. ${cauMat} Thêm --xac-nhan để chạy.`); return 2; }
      ra(cauMat);
      const kq = await goLuot(kho, ma);
      ra(kq.luot ? `Đã gỡ lượt ${ma} khỏi trang; dọn ${kq.doanhNghiep} doanh nghiệp không còn ở lượt nào.` : `Trang không có lượt thật ${ma} (lượt mẫu gỡ bằng --go-mau). Không đổi gì.`);
      return 0;
    }
    if (co.go_mau) {
      kho = mo();
      const kq = await goMau(kho);
      ra(`Đã gỡ dữ liệu mẫu: ${kq.luot} lượt, ${kq.doanhNghiep} doanh nghiệp (kèm theo dõi, ghi chú, nhật ký, duyệt, hồ sơ, thương hiệu, logo của chúng). Lượt thật không đổi.`);
      return 0;
    }

    // Khoá cấu hình F-003: `bat = false` thì không đẩy thật và không thu hồi (vẫn --thu, --mau, --go-mau, --go-luot); `--day-du` cần `day_lien_he = true` (AC-232).
    const cfg = co.mau ? null : (deps.cauHinh ?? napScout().trang_theo_doi);
    if (cfg && !cfg.bat && !co.thu && !co.thu_hoi) { loiRa('Từ chối: config/scout.json trang_theo_doi.bat đang tắt (false) nên không đẩy lượt thật và không thu hồi lên trang. Bật khoá đó khi chủ đã duyệt (chỉ --thu, --mau, --go-mau, --go-luot chạy được khi tắt).'); return 2; }
    if (cfg && co.day_du === true && !cfg.day_lien_he) { loiRa('Từ chối --day-du: config/scout.json trang_theo_doi.day_lien_he đang tắt (false). Bản rút gọn (không liên hệ, không W9) vẫn đẩy được: bỏ --day-du.'); return 2; }

    if (co.thu_hoi) {
      if (!co.thu) kho = mo();
      const pool = moScout();
      let th;
      try {
        if (!cfg.bat && !(await daTungDayTrang(pool))) { loiRa('Từ chối --thu-hoi: config/scout.json trang_theo_doi.bat đang tắt và chưa từng đẩy lượt thật nào lên trang (không có gì để thu hồi).'); return 2; }
        th = await dungThuHoi(pool, await khoaChoKho(kho), phepDayTu(cfg));
      } finally { await pool.end?.(); }
      ra(`${co.thu ? '[--thu] KHÔNG nối kho. Sẽ thu hồi' : 'Thu hồi'}: ${th.co.length} doanh nghiệp L4, ${th.hien_trang.length} trạng thái, ${th.dau_van_con.length} dấu vân liên hệ / W9 còn lại.`);
      if (co.thu) return 0;
      const so = await thuHoi(kho, th);
      ra(`Đã thu hồi: xoá ${so.xoaDoanhNghiep} doanh nghiệp, cập nhật ${so.capNhat} trạng thái, xoá ${so.xoaLienHe} liên hệ + ${so.xoaW9} W9, dọn ${so.moCoi} doanh nghiệp mồ côi.`);
      return 0;
    }
    const thongKe = thongKeMoi();
    if (!co.mau && !co.thu) kho = mo(); // lô thật: cần kho để kiểm khoá băm trước khi dựng
    if (!co.mau && !(Number.isSafeInteger(Number(vitri[0])) && Number(vitri[0]) >= 1)) { loiRa('Mã lượt phải là số nguyên dương.'); return 2; }
    const lo = co.mau ? dungLoMau() : await dungLo(vitri[0], { dayDu: co.day_du === true, thongKe, kho, phep: phepDayTu(cfg) });
    if (!co.mau && cauCat(thongKe)) ra(cauCat(thongKe));
    if (!co.mau && thongKe.linkBo) ra(`Bỏ ${thongKe.linkBo} liên kết Maps / web sai khuôn (Maps không https, web không http / https, ngoài Google Maps, IP hay tên nội bộ, trang mạng xã hội, trùng liên hệ Zalo / Facebook): cơ sở vẫn có trong lô, trường đó để trống.`);
    if (!co.mau && co.day_du === true) { // QD-047: chỉ SỐ ĐẾM theo loại đã đẩy + số bỏ vì loại không được phép
      const theoLoai = {}; for (const l of lo.lien_he ?? []) theoLoai[l.loai] = (theoLoai[l.loai] ?? 0) + 1;
      const ds = Object.entries(theoLoai).map(([k, v]) => `${v} ${k}`).join(', ') || '0';
      ra(`Liên hệ đẩy lên trang: ${ds}; bỏ ${thongKe.lienHeBoLoai} liên hệ vì loại không được phép (trang_theo_doi.loai_lien_he_day), bỏ ${thongKe.w9BoLoai} dòng W9 (trang_theo_doi.day_w9 tắt).`);
    }
    if (!co.mau && thongKe.logoBo) ra(`Vượt trần tổng bản sao logo của trang (trang_theo_doi.logo_tong_mb): KHÔNG đẩy ${thongKe.logoBo} logo mới; phần còn lại của lô vẫn đẩy.`);
    kiemVaIn(lo, ra, loiRa);
    const n = dem(lo);
    if (co.thu) {
      ra(`[--thu] Lô hợp lệ, KHÔNG nối kho. Sẽ ghi: 1 lượt${lo.luot.la_mau ? ' mẫu' : ''} (mã ${lo.luot.ma_luot}), ${n.dong} dòng (${n.daCham} Đã chấm), ${n.lienHe} liên hệ, ${n.w9} dòng W9, ${n.thuongHieu} dòng thương hiệu, ${n.logo} logo; thu hồi: ${lo.thu_hoi.co.length} doanh nghiệp, ${lo.thu_hoi.hien_trang.length} trạng thái.`);
      return 0;
    }
    kho ??= mo();
    const kq = await ghiLo(kho, lo);
    if (kq.webHttpChuaDay) ra(`${kq.webHttpChuaDay} website http chưa đẩy được vì kho chưa áp 0005 (web/kho/0005_web_url_http.up.sql); phần còn lại của lô đã đẩy, áp 0005 rồi đẩy lại để có chúng.`);
    ra(`Đã ${kq.luot === 'thay' ? 'thay bản chụp của' : 'ghi'} lượt${lo.luot.la_mau ? ' mẫu' : ''} ${lo.luot.ma_luot}: ${kq.dong} dòng (${n.daCham} Đã chấm), ${kq.lienHe} liên hệ, ${kq.w9} dòng W9, ${kq.thuongHieu} dòng thương hiệu, ${kq.logo} logo${lo.luot.day_du ? '' : `; bản rút gọn đã gỡ ${kq.lienHeGo} liên hệ + ${kq.w9Go} W9 còn ở kho (chỉ doanh nghiệp không còn ở bản chụp đầy đủ nào khác)`}; thu hồi: xoá ${kq.thuHoi.xoaDoanhNghiep} doanh nghiệp, cập nhật ${kq.thuHoi.capNhat}, xoá ${kq.thuHoi.xoaLienHe} liên hệ + ${kq.thuHoi.xoaW9} W9, dọn ${kq.moCoi} doanh nghiệp mồ côi.`);
    if (!co.mau) { // kho đã COMMIT: ghi sổ lượt đã đẩy + nhật ký `day_trang`. Lỗi ở đây KHÔNG làm mất bản đã ghi, nhưng phải báo.
      try { await ghiSo(Number(vitri[0]), { dayDu: co.day_du === true, soDong: kq.dong, ghiChu: `${kq.dong} dòng, ${kq.lienHe} liên hệ, ${kq.w9} dòng W9` }); } catch (e) { loiRa(`Kho đã ghi xong nhưng chưa ghi được sổ lượt đã đẩy ở DB scout (${e?.code ?? 'lỗi'}). Chạy lại lệnh này (đẩy lại thay bản chụp, không nhân đôi).`); return 1; }
    }
    return 0;
  } catch (e) {
    loiRa(`LỖI: ${moTaLoi(e)}`);
    return e instanceof LoiNghiepVu ? e.maThoat : 1;
  } finally {
    await kho?.end().catch(() => {});
  }
}

export async function lenhDayTrang(tham) {
  process.exitCode = await chayDayTrang(tham);
}

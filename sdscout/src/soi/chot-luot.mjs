// Ba lệnh của chủ về kết thúc lượt (R116): CHỐT `luot chot`, MỞ LẠI `luot mo-lai`, ĐỔI MỤC TIÊU `luot muc-tieu`. Mỗi lệnh ghi nhật ký (lượt, lúc, số còn lại) — không ai sửa tay DB.
// Không có lệnh nào mở Maps / trình duyệt. Chốt KHÔNG xoá hay đổi ô / cơ sở / doanh nghiệp nào (R115); mở lại đi qua cổng bị chặn theo MÁY (P-75), không phải đường vòng qua 24 giờ.
import { giaoDich } from '../chung/db.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { chuanMucTieu, mucTieuCuaLuot, soDoanhNghiepDat, soVn } from '../chung/muc-tieu.mjs';
import { phanBoConLai } from '../tim/bac-uu-tien.mjs';
import { congBiChan } from '../tim/cong-bi-chan.mjs';
import { tienDoLuot, conViecSoi } from './tien-do.mjs';

const DANG_CHOT = ['du_muc_tieu', 'chu_chot'];
const TU_CHOI = (t) => new Error(`TỪ CHỐI: ${t}`);

async function docLuot(c, luotId) {
  const { rows: [l] } = await c.query('SELECT * FROM scout.luot_tim WHERE id = $1 FOR UPDATE', [luotId]);
  if (!l) throw new Error(`Không có lượt ${luotId}`);
  if (l.bo_cham !== 'scout') throw TU_CHOI(`lượt ${luotId} không phải lượt scout.`);
  return l;
}

export const cauConLai = (pb) => `${pb.oChuaQuet} ô chưa quét (${pb.oLoi} lỗi), ${pb.coSoChuaMo.A + pb.coSoChuaMo.B + pb.coSoChuaMo.C} cơ sở chưa mở chi tiết (bậc A ${pb.coSoChuaMo.A}, B ${pb.coSoChuaMo.B}, C ${pb.coSoChuaMo.C})`;

/**
 * CHỐT: lượt Đang chạy / Bị chặn / Vượt trần → ngừng việc trên Maps, lý do "chu_chot". Còn doanh nghiệp chờ soi / soi dở → lượt ở "Đang chạy" (để lát soi chạy được) tới khi lát soi xong;
 * không còn → "Chốt sớm" ngay. Thời điểm bị chặn của lượt được giữ. Trả { chotSom, conSoi, phanBo }.
 */
export async function chotLuot(pool, luotId, { nenTang }) {
  return giaoDich(pool, async (c) => {
    const l = await docLuot(c, luotId);
    if (!['Đang chạy', 'Bị chặn', 'Vượt trần'].includes(l.trang_thai)) throw TU_CHOI(`lượt ${luotId} đang "${l.trang_thai}", không chốt được (chỉ chốt lượt Đang chạy, Bị chặn hoặc Vượt trần).`);
    if (DANG_CHOT.includes(l.ly_do_dung)) throw TU_CHOI(`lượt ${luotId} đã ngừng việc trên Maps (${l.ly_do_dung === 'chu_chot' ? 'chủ chốt' : 'đủ mục tiêu kết quả'}) và đang chờ soi nốt; không chốt lần hai.`);
    const pb = await phanBoConLai(c, luotId, nenTang);
    const td = await tienDoLuot(c, luotId);
    const conSoi = conViecSoi(td);
    const mt = mucTieuCuaLuot(l);
    const soDat = mt ? (await soDoanhNghiepDat(c, luotId, mt.diem)).dat : null;
    await c.query(
      `UPDATE scout.luot_tim SET ly_do_dung = 'chu_chot', chot_luc = now(), chot_so_dat = $2, so_o_bo_qua = NULL, trang_thai = $3 WHERE id = $1`,
      [luotId, soDat, conSoi ? 'Đang chạy' : 'Chốt sớm']);
    await ghiNhatKy(c, { luotId, agent: 'cli', loai: 'chot_luot', noiDung: `chủ chốt lượt ${luotId} (đang "${l.trang_thai}"): ${cauConLai(pb)}; còn ${td.choSoi + td.soiDo} doanh nghiệp chờ soi / soi dở → ${conSoi ? 'lượt ở Đang chạy tới khi lát soi kế xong, rồi Chốt sớm' : 'Chốt sớm ngay'}` });
    return { chotSom: !conSoi, conSoi: td.choSoi + td.soiDo, phanBo: pb };
  });
}

/**
 * MỞ LẠI lượt Chốt sớm. mucTieu bắt buộc: { so, diem? } (so lớn hơn số đã đạt) hoặc null (= --khong-muc-tieu, chạy tới đầy đủ).
 * Mốc bị chặn gần nhất của MÁY còn trong 24 giờ → từ chối (P-75 i): chốt rồi mở lại không phải đường vòng.
 */
export async function moLaiLuot(pool, luotId, { mucTieu, cfg, bay = new Date(), luc = null }) {
  if (mucTieu === undefined) throw TU_CHOI('mở lại phải nói mục tiêu kết quả mới: `scout luot mo-lai <lượt> --muc-tieu-so N [--muc-tieu-diem X]` (N lớn hơn số đã đạt) hoặc `scout luot mo-lai <lượt> --khong-muc-tieu` (chạy tới đầy đủ).');
  return giaoDich(pool, async (c) => {
    const l = await docLuot(c, luotId);
    if (l.trang_thai !== 'Chốt sớm') throw TU_CHOI(`lượt ${luotId} đang "${l.trang_thai}"; chỉ mở lại được lượt Chốt sớm.`);
    const cong = await congBiChan(c, cfg, bay);
    if (cong.dong && cong.phan === 'i') throw TU_CHOI(`${cong.lyDo}; chưa mở lại được (R33).`);
    const mt = mucTieu === null ? null : chuanMucTieu({ so: mucTieu.so, diem: mucTieu.diem ?? mucTieuCuaLuot(l)?.diem }, cfg);
    if (mt) {
      const { dat } = await soDoanhNghiepDat(c, luotId, mt.diem);
      if (mt.so <= dat) throw TU_CHOI(`mục tiêu mới ${mt.so} không lớn hơn số đã đạt (${dat} doanh nghiệp từ ${soVn(mt.diem)} điểm); đặt số lớn hơn hoặc dùng --khong-muc-tieu.`);
    }
    await c.query(
      `UPDATE scout.luot_tim SET trang_thai = 'Đang chạy', ly_do_dung = NULL, so_o_bo_qua = NULL, hoan_tat_luc = NULL, chot_luc = NULL, chot_so_dat = NULL, ly_do_chan = NULL, muc_tieu_so = $2, muc_tieu_diem = $3 WHERE id = $1`,
      [luotId, mt?.so ?? null, mt?.diem ?? null]);
    const pb = await phanBoConLai(c, luotId, []);
    await ghiNhatKy(c, { luotId, agent: 'cli', loai: 'mo_lai', luc, noiDung: `chủ mở lại lượt ${luotId}: ${mt ? `mục tiêu mới ${mt.so} doanh nghiệp từ ${soVn(mt.diem)} điểm` : 'không mục tiêu (chạy tới đầy đủ)'}; còn ${cauConLai(pb)}` });
    return { mucTieu: mt, phanBo: pb };
  });
}

/** ĐỔI MỤC TIÊU của lượt Đang chạy: mucTieu { so, diem? } hoặc null (--bo). Lượt đang mang lý do dừng Maps → từ chối (P-75): chờ Chốt sớm rồi `mo-lai`. */
export async function doiMucTieu(pool, luotId, { mucTieu, cfg }) {
  return giaoDich(pool, async (c) => {
    const l = await docLuot(c, luotId);
    if (l.trang_thai !== 'Đang chạy') throw TU_CHOI(`lượt ${luotId} đang "${l.trang_thai}"; chỉ đổi mục tiêu của lượt Đang chạy.`);
    if (DANG_CHOT.includes(l.ly_do_dung)) throw TU_CHOI(`lượt ${luotId} đang chốt (${l.ly_do_dung === 'chu_chot' ? 'chủ chốt' : 'đủ mục tiêu kết quả'}): không đổi mục tiêu; chờ Chốt sớm rồi dùng \`scout luot mo-lai\`.`);
    const mt = mucTieu === null ? null : chuanMucTieu({ so: mucTieu.so, diem: mucTieu.diem ?? mucTieuCuaLuot(l)?.diem }, cfg);
    await c.query('UPDATE scout.luot_tim SET muc_tieu_so = $2, muc_tieu_diem = $3 WHERE id = $1', [luotId, mt?.so ?? null, mt?.diem ?? null]);
    await ghiNhatKy(c, { luotId, agent: 'cli', loai: 'doi_muc_tieu', noiDung: `chủ ${mt ? `đổi mục tiêu kết quả của lượt ${luotId} thành ${mt.so} doanh nghiệp từ ${soVn(mt.diem)} điểm` : `bỏ mục tiêu kết quả của lượt ${luotId} (chạy tới đầy đủ)`}` });
    return { mucTieu: mt };
  });
}

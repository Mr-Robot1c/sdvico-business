// T-030: lượt scout (F-002) — mở lượt (AC-191), quét xoay vòng phân khúc, Agent 1 không tự mở web / không tự Hoàn tất, ghi lan_chay, bộ cũ đã gỡ (AC-193),
// mục tiêu thời gian không nới trần chống chặn (AC-187). Postgres tạm; Maps + trình duyệt là TRÌNH GIẢ (không Google, không web thật); số / địa chỉ GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napKhuVuc, napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { moLuot, oKeTiep } from '../../src/tim/luu.mjs';
import { chayTim, xuLyCoSo } from '../../src/tim/chay-tim.mjs';
import { ghiNhatKy } from '../../src/chung/nhat-ky.mjs';

process.env.SCOUT_HMAC_KEY = process.env.SCOUT_HMAC_KEY || 'khoa-thu-luot-scout-0123456789abcdef';
const opt = { skip: BO_QUA };
const cfgScout = napScout();
const cfgKhuVuc = napKhuVuc('q3-hcm');
const cfgFnb = { ...napNganh('fnb'), nhom_nganh: 'pho_bien' }; // chủ chưa khai nhóm cho fnb thật; test tự khai
let d; let dem = 0;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });
const dem_ = async (sql, tham = []) => (await d.admin.query(sql, tham)).rows[0].n;
const khuVuc = () => `kv-scout-${++dem}`;

test('AC-191: ngành có phân khúc + từ khoá nhưng chưa khai nhóm → KHÔNG tạo lượt, thông báo nêu nhóm ngành, không ô nào (không truy vấn Maps)', opt, async () => {
  const luotTruoc = await dem_('SELECT count(*)::int n FROM scout.luot_tim');
  const oTruoc = await dem_('SELECT count(*)::int n FROM scout.o_tim');
  await assert.rejects(moLuot(d.worker, { nganh: 'fnb', khuVuc: khuVuc(), cfgNganh: napNganh('fnb'), cfgKhuVuc, cfgScout }), /nhóm ngành/);
  assert.equal(await dem_('SELECT count(*)::int n FROM scout.luot_tim'), luotTruoc);
  assert.equal(await dem_('SELECT count(*)::int n FROM scout.o_tim'), oTruoc);
});

test('T-030: mở lượt scout ghi bo_cham, mục tiêu phút, phạm vi, ô theo phân khúc; ngành chưa có phân khúc (F-001) bị từ chối, không có bộ chấm nào khác (QD-030)', opt, async () => {
  const r = await moLuot(d.worker, { nganh: 'fnb', khuVuc: khuVuc(), cfgNganh: cfgFnb, cfgKhuVuc, cfgScout, mucTieuPhut: 30 });
  assert.equal(r.boCham, 'scout');
  const l = (await d.admin.query('SELECT bo_cham, muc_tieu_phut, pham_vi, trang_thai FROM scout.luot_tim WHERE id = $1', [r.luotId])).rows[0];
  assert.deepEqual([l.bo_cham, l.muc_tieu_phut, l.trang_thai], ['scout', 30, 'Đang chạy']);
  assert.deepEqual(l.pham_vi.phan_khuc, cfgFnb.phan_khuc.map((p) => p.ma));
  const theo = (await d.admin.query('SELECT phan_khuc, tu_khoa FROM scout.o_tim WHERE luot_id = $1 GROUP BY phan_khuc, tu_khoa', [r.luotId])).rows;
  for (const p of cfgFnb.phan_khuc) assert.deepEqual(theo.filter((x) => x.phan_khuc === p.ma).map((x) => x.tu_khoa).sort(), [...p.tu_khoa_maps].sort());
  assert.equal(await dem_('SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1', [r.luotId]), r.soO);
  const luotTruoc = await dem_('SELECT count(*)::int n FROM scout.luot_tim');
  await assert.rejects(moLuot(d.worker, { nganh: 'nha-khoa', khuVuc: khuVuc(), cfgNganh: napNganh('nha-khoa'), cfgKhuVuc, cfgScout }), /chỉ mở được lượt scout/);
  assert.equal(await dem_('SELECT count(*)::int n FROM scout.luot_tim'), luotTruoc);
  await assert.rejects(moLuot(d.worker, { nganh: 'fnb', khuVuc: khuVuc(), cfgNganh: cfgFnb, cfgKhuVuc, cfgScout, mucTieuPhut: 0 }), /số nguyên dương/);
});

test('T-030: quét xoay vòng phân khúc — mỗi vòng đủ mọi phân khúc trước khi phân khúc nào quét ô thứ hai', opt, async () => {
  const { luotId } = await moLuot(d.worker, { nganh: 'fnb', khuVuc: khuVuc(), cfgNganh: cfgFnb, cfgKhuVuc, cfgScout });
  const thuTu = [];
  for (let i = 0; i < 8; i++) {
    const o = await oKeTiep(d.worker, luotId);
    thuTu.push(o.phan_khuc);
    await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now() WHERE id = $1`, [o.id]);
  }
  const n = cfgFnb.phan_khuc.length;
  assert.equal(new Set(thuTu.slice(0, n)).size, n, `vòng 1: ${thuTu.slice(0, n)}`);
  assert.equal(new Set(thuTu.slice(n, 2 * n)).size, n, `vòng 2: ${thuTu.slice(n, 2 * n)}`);
});

const trinhGia = async () => ({ ctx: { close: async () => {} }, page: { isClosed: () => false } });
async function luotScoutVoi(soO, mucTieu = 30) {
  const { rows: [l] } = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham, muc_tieu_phut, ngay_mo) VALUES ('fnb', 'q3-hcm', '[]', 'scout', $1, current_date - $2::int) RETURNING id`, [mucTieu, ++dem]); // chayTim nạp config khu vực theo tên; mỗi lượt một ngày riêng (R33)
  await d.admin.query(
    `INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc)
     SELECT $1, 'nhà hàng', 'o' || g, 0, 10.77, 10.78, 106.68, 106.69, 15, CASE g % 2 WHEN 0 THEN 'nha-hang' ELSE 'ca-phe-tra-sua' END FROM generate_series(1, $2) g`, [l.id, soO]);
  return l.id;
}
const cfgTest = () => ({ ...cfgScout, gio_chay: { tu: '00:00', den: '24:00' }, maps: { ...cfgScout.maps, nghi_giua_truy_van_giay: [0, 0], nghi_giua_chi_tiet_giay: [0, 0], nghi_truy_van_gom_chi_tiet: false } });
const quetGia = (luotId) => async (_ctx, o) => { // giống quetO thật ở hai điểm cần cho trần: ghi nhật ký 'truy_van' và đóng ô
  await d.admin.query(`INSERT INTO scout.nhat_ky (luot_id, agent, loai, noi_dung) VALUES ($1,'tim','truy_van','ô ' || $2::text)`, [luotId, o.id]);
  await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now(), so_ket_qua = 0, so_trong_khu = 0, so_moi_ca_luot = 1 WHERE id = $1`, [o.id]);
};

test('AC-187: vượt thời gian mục tiêu KHÔNG nới trần — 45 ô, trần 30 truy vấn/giờ: dừng ở 30, mở lại sau khi trần mở, lượt không bao giờ tự Hoàn tất, mục tiêu không đổi nhịp', opt, async () => {
  assert.equal(cfgScout.maps.tran_truy_van_moi_gio, 30);
  assert.deepEqual(cfgScout.maps.nghi_giua_chi_tiet_giay, [5, 15]); // không dòng nào của chayTim đọc muc_tieu_phut
  const luotId = await luotScoutVoi(45, 30);
  await d.admin.query(`INSERT INTO scout.lan_chay (luot_id, agent, bat_dau_luc, ket_thuc_luc) VALUES ($1,'tim', now() - interval '50 minutes', now() - interval '5 minutes')`, [luotId]); // đã chạy 45 phút > mục tiêu 30
  const moi = { cfg: cfgTest(), moTrinhDuyet: trinhGia, quetO: quetGia(luotId) };
  const k1 = await chayTim(d.worker, { luotId, moi });
  assert.match(k1.lyDoDung, /chạm trần 30 truy vấn\/giờ/);
  assert.equal(await dem_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'truy_van'`, [luotId]), 30);
  assert.equal(await dem_(`SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'cho'`, [luotId]), 15);
  assert.equal((await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0].trang_thai, 'Đang chạy');
  const k1b = await chayTim(d.worker, { luotId, moi }); // trần CHƯA mở lại: không truy vấn nào thêm
  assert.match(k1b.lyDoDung, /chạm trần/);
  assert.equal(await dem_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'truy_van'`, [luotId]), 30);
  await d.admin.query(`UPDATE scout.nhat_ky SET tao_luc = now() - interval '2 hours' WHERE luot_id = $1 AND loai = 'truy_van'`, [luotId]); // trần mở lại
  const k2 = await chayTim(d.worker, { luotId, moi });
  assert.match(k2.lyDoDung, /quét xong/);
  assert.equal(await dem_(`SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'xong'`, [luotId]), 45);
  const sau = (await d.admin.query('SELECT trang_thai, hoan_tat_luc, ly_do_dung FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0];
  assert.deepEqual([sau.trang_thai, sau.hoan_tat_luc, sau.ly_do_dung], ['Đang chạy', null, 'quet_het']); // không tự Hoàn tất (R70)
});

test('AC-187 (vế khoảng nghỉ): mọi khoảng nghỉ ĐO ĐƯỢC từ nhật ký (giờ DB) giữa hai lần mở chi tiết liên tiếp nằm trong 5–15 giây, cả trước lẫn sau mốc thời gian mục tiêu', opt, async () => {
  const luotId = await luotScoutVoi(1, 30);
  for (let i = 0; i < 12; i++) {
    const { rows: [c] } = await d.admin.query(`INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id) VALUES ($1,$2,$2,'https://www.google.com/maps/place/z',10.77,106.68,'fnb','q3-hcm',$3) RETURNING id`, [`0xk187${++dem}`, `Quán nghỉ ${i}`, luotId]);
    await d.admin.query(`INSERT INTO scout.co_so_luot (luot_id, co_so_id, la_moi, phan_khuc) VALUES ($1,$2,true,'nha-hang')`, [luotId, c.id]);
  }
  // Đồng hồ DB giả: mỗi lần "ngủ" đẩy lùi mọi dòng nhật ký của lượt đúng ms đó => hiệu thời điểm giữa hai dòng = thời gian nghỉ.
  const ngu = (ms) => d.admin.query(`UPDATE scout.nhat_ky SET tao_luc = tao_luc - ($1::double precision * interval '1 millisecond') WHERE luot_id = $2`, [ms, luotId]);
  let lan = 0;
  const xuLyCoSo = async (ctx, cs) => {
    if (++lan === 7) await d.admin.query(`INSERT INTO scout.lan_chay (luot_id, agent, bat_dau_luc, ket_thuc_luc) VALUES ($1,'tim', now() - interval '50 minutes', now() - interval '5 minutes')`, [luotId]); // vượt mốc 30 phút ở giữa chừng
    await ghiNhatKy(ctx.pool, { luotId, agent: 'tim', loai: 'mo_chi_tiet', noiDung: `cơ sở ${cs.id}` });
    await d.admin.query('UPDATE scout.co_so SET chi_tiet_luc = now(), tim_xong_luc = now() WHERE id = $1', [cs.id]);
  };
  const cfg = { ...cfgTest(), maps: { ...cfgTest().maps, nghi_giua_chi_tiet_giay: cfgScout.maps.nghi_giua_chi_tiet_giay } }; // khoảng nghỉ THẬT của config (5–15)
  const k = await chayTim(d.worker, { luotId, moi: { cfg, moTrinhDuyet: trinhGia, quetO: quetGia(luotId), xuLyCoSo, ngu } });
  assert.match(k.lyDoDung, /quét xong/);
  // sắp tăng dần theo giờ DB: khoảng nghỉ = hiệu hai dòng liền nhau
  const { rows: gio } = await d.admin.query(`SELECT extract(epoch FROM tao_luc) AS t FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'mo_chi_tiet' ORDER BY tao_luc, id`, [luotId]);
  assert.equal(gio.length, 12);
  const nghi = gio.slice(1).map((x, i) => Number(x.t) - Number(gio[i].t));
  assert.equal(nghi.length, 11);
  for (const [i, n] of nghi.entries()) assert.ok(n >= 5 && n <= 15.25, `khoảng nghỉ ${i + 1} = ${n.toFixed(2)} s (cho phép 0,25 s sai số chạy của chính test)`); // R72, AC-187
  assert.ok(Math.max(...nghi) - Math.min(...nghi) > 0.5, 'khoảng nghỉ ngẫu nhiên thật, không phải hằng số');
  assert.ok(lan > 7, 'có cơ sở được mở SAU khi thời gian thực tế vượt mục tiêu 30 phút');
});

test('T-030: mỗi lần chạy của Agent 1 trên lượt scout ghi một dòng lan_chay (có lý do dừng); lượt không phải scout bị từ chối, không ghi gì', opt, async () => {
  const luotId = await luotScoutVoi(2);
  await chayTim(d.worker, { luotId, moi: { cfg: cfgTest(), moTrinhDuyet: trinhGia, quetO: quetGia(luotId) } });
  const lc = (await d.admin.query(`SELECT agent, ket_thuc_luc, ly_do_dung FROM scout.lan_chay WHERE luot_id = $1`, [luotId])).rows;
  assert.equal(lc.length, 1);
  assert.equal(lc[0].agent, 'tim'); assert.ok(lc[0].ket_thuc_luc); assert.match(lc[0].ly_do_dung, /quét xong/);
  const { rows: [cu] } = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham, ngay_mo) VALUES ('nha-khoa', 'q3-hcm', '[]', 'co_hoi', current_date - $1::int) RETURNING id`, [++dem]);
  const kq = await chayTim(d.worker, { luotId: cu.id, moi: { cfg: cfgTest(), moTrinhDuyet: async () => { throw new Error('không được mở trình duyệt'); } } });
  assert.match(kq.lyDoDung, /không phải lượt scout/);
  assert.equal(await dem_('SELECT count(*)::int n FROM scout.lan_chay WHERE luot_id = $1', [cu.id]), 0);
});

test('T-030 (R70): Agent 1 KHÔNG tự mở web lấy liên hệ — lien_he_web_luc vẫn NULL, tim_xong_luc được đặt (web đọc một lần ở bước soi)', opt, async () => {
  const luotId = await luotScoutVoi(1);
  const cs = (await d.admin.query(
    `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, web_url, nganh, khu_vuc, luot_dau_tien_id, chi_tiet_luc) VALUES ($1,'Quán mẫu','quan mau','https://www.google.com/maps/place/mau',10.77,106.68,'https://quan-mau.test/','fnb','kv',$2, now()) RETURNING id, ma_dia_diem_maps, link_maps, web_url, chi_tiet_luc, lien_he_web_luc`, [`0xtl${++dem}`, luotId])).rows[0];
  await xuLyCoSo({ pool: d.worker, cfg: cfgScout, cfgNganh: cfgFnb, luot: { id: luotId, bo_cham: 'scout' }, khoaHmac: 'k', loi: new Set() }, cs);
  const sau = (await d.admin.query('SELECT lien_he_web_luc, tim_xong_luc FROM scout.co_so WHERE id = $1', [cs.id])).rows[0];
  assert.equal(sau.lien_he_web_luc, null); assert.ok(sau.tim_xong_luc);
});

test('AC-193 / R62: lượt thường (bo_cham ≠ scout) không chạy được ở Agent 1 và không có bộ chấm K1–K7 để chạy (QD-030)', opt, async () => {
  const { rows: [r] } = await d.admin.query(`SELECT to_regclass('scout.phieu_danh_gia') AS phieu`);
  assert.equal(r.phieu, null);
});

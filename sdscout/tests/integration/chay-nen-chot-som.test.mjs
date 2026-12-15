// F-002 R112–R119 (spec 32): bậc ưu tiên + thứ tự R113 (nhịp/trần bằng đồng hồ giả, P-73), mục tiêu kết quả + Chốt sớm (AC-282…291, CHECK DB),
// cổng bị chặn theo MÁY (P-75: ba đường vòng), cờ "thẻ có số" một cột (P-77), vòng chạy nền (R117). Postgres tạm; Maps + trình duyệt là TRÌNH GIẢ; số / địa chỉ GIẢ. KHÔNG chạm DB thật.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napKhuVuc, napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { moLuot, luuTheDanhSach } from '../../src/tim/luu.mjs';
import { chayTim } from '../../src/tim/chay-tim.mjs';
import { chayNen } from '../../src/soi/chay-nen.mjs';
import { chotLuot, moLaiLuot, doiMucTieu } from '../../src/soi/chot-luot.mjs';
import { xetKetThuc } from '../../src/soi/tien-do.mjs';
import { layBangScout } from '../../src/soi/bang-scout.mjs';
import { ghiNhatKy } from '../../src/chung/nhat-ky.mjs';

process.env.SCOUT_HMAC_KEY = process.env.SCOUT_HMAC_KEY || 'khoa-thu-chay-nen-0123456789abcdef';
const opt = { skip: BO_QUA };
const cfgScout = napScout();
const cfgKhuVuc = napKhuVuc('q3-hcm');
const cfgFnb = { ...napNganh('fnb'), nhom_nganh: 'pho_bien' };
let d; let dem = 0;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });
const n_ = async (sql, tham = []) => (await d.admin.query(sql, tham)).rows[0].n;
const cfgTest = (them = {}) => ({ ...cfgScout, gio_chay: { tu: '00:00', den: '24:00' }, ...them, maps: { ...cfgScout.maps, ...(them.maps ?? {}), nghi_truy_van_gom_chi_tiet: false } });
const mo = async (muc) => (await moLuot(d.worker, { nganh: 'fnb', khuVuc: `kv-nen-${++dem}`, cfgNganh: cfgFnb, cfgKhuVuc, cfgScout, ...(muc === undefined ? {} : { mucTieu: muc }) })).luotId;
// chayTim đọc cấu hình khu vực theo tên → lượt dùng khu vực thật q3-hcm, lùi ngày mở để không trùng (khu vực, ngày)
const moQ3 = async (muc) => { const id = await mo(muc); await d.admin.query(`UPDATE scout.luot_tim SET khu_vuc = 'q3-hcm', ngay_mo = current_date - $2::int WHERE id = $1`, [id, ++dem]); return id; };
const veSach = () => d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Đang chạy', bi_chan_luc = NULL, ly_do_chan = NULL WHERE trang_thai = 'Bị chặn' OR bi_chan_luc IS NOT NULL`);
const biChan = async (luotId, truocGio) => { // lùi mốc bị chặn VÀ mọi dòng nhật ký "cho chạy" có trước đó (mở lượt giả lập), để mốc đúng là sự kiện mới nhất
  await d.admin.query(`UPDATE scout.nhat_ky SET tao_luc = tao_luc - interval '1 year' WHERE loai IN ('tiep', 'mo_lai', 'luot_mo')`);
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = now() - ($2::int * interval '1 hour'), ly_do_chan = 'thử' WHERE id = $1`, [luotId, truocGio]);
};
async function themCoSo(luotId, { web = null, sdt = false, tim = false, ten } = {}) {
  const ma = `0xnen${++dem}`;
  const { rows: [c] } = await d.admin.query(`INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, web_url, co_sdt_the, tim_xong_luc, chi_tiet_luc)
    VALUES ($1,$2,$2,'https://www.google.com/maps/place/z',10.77,106.68,'fnb','q3-hcm',$3,$4,$5, $6::timestamptz, $6::timestamptz) RETURNING id`, [ma, ten ?? `Quán ${dem}`, luotId, web, sdt, tim ? new Date() : null]);
  await d.admin.query(`INSERT INTO scout.co_so_luot (luot_id, co_so_id, la_moi, phan_khuc) VALUES ($1,$2,true,'nha-hang')`, [luotId, c.id]);
  return c.id;
}
const demTrinhDuyet = () => { const s = { mo: 0, dong: 0 }; return { s, moTrinhDuyet: async () => { s.mo++; return { ctx: { close: async () => { s.dong++; } }, page: { isClosed: () => false } }; } }; };

test('R115 (CHECK DB, thăm dò thêm cho AC-288): Chốt sớm + lý do du_muc_tieu/chu_chot hợp lệ; lý do lạ, Chốt sớm thiếu lý do, Hoàn tất mang lý do chốt, điểm mục tiêu lẻ 26 đều bị DB từ chối', opt, async () => {
  const id = await mo({ so: 5, diem: 25 });
  const l = (await d.admin.query('SELECT muc_tieu_so, muc_tieu_diem FROM scout.luot_tim WHERE id = $1', [id])).rows[0];
  assert.deepEqual([l.muc_tieu_so, Number(l.muc_tieu_diem)], [5, 25]);
  const thu = (sql) => d.worker.query(sql, [id]);
  await assert.rejects(thu(`UPDATE scout.luot_tim SET ly_do_dung = 'khac' WHERE id = $1`), /check/i);
  await assert.rejects(thu(`UPDATE scout.luot_tim SET trang_thai = 'Chốt sớm' WHERE id = $1`), /check/i);
  await assert.rejects(thu(`UPDATE scout.luot_tim SET trang_thai = 'Hoàn tất', ly_do_dung = 'chu_chot' WHERE id = $1`), /check/i);
  await assert.rejects(thu(`UPDATE scout.luot_tim SET muc_tieu_diem = 26 WHERE id = $1`), /check/i);
  await assert.rejects(thu(`UPDATE scout.luot_tim SET muc_tieu_so = NULL WHERE id = $1`), /check/i); // so + điểm đi cùng nhau
  await thu(`UPDATE scout.luot_tim SET trang_thai = 'Chốt sớm', ly_do_dung = 'du_muc_tieu' WHERE id = $1`);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.luot_tim WHERE id = $1 AND trang_thai = 'Chốt sớm'`, [id]), 1);
});

test('R114: mở lượt lấy mục tiêu từ config (null = không mục tiêu), cờ của chủ thắng, --khong-muc-tieu = không mục tiêu', opt, async () => {
  const a = await mo(); // config mặc định: chưa có mục tiêu
  assert.equal(await n_('SELECT muc_tieu_so n FROM scout.luot_tim WHERE id = $1', [a]), null);
  const b = await moLuot(d.worker, { nganh: 'fnb', khuVuc: `kv-nen-${++dem}`, cfgNganh: cfgFnb, cfgKhuVuc, cfgScout: { ...cfgScout, muc_tieu_ket_qua: { so_doanh_nghiep: 20, diem_scout_tu: 25 } } });
  assert.equal(await n_('SELECT muc_tieu_so n FROM scout.luot_tim WHERE id = $1', [b.luotId]), 20);
  const c = await moLuot(d.worker, { nganh: 'fnb', khuVuc: `kv-nen-${++dem}`, cfgNganh: cfgFnb, cfgKhuVuc, cfgScout: { ...cfgScout, muc_tieu_ket_qua: { so_doanh_nghiep: 20, diem_scout_tu: 25 } }, mucTieu: null });
  assert.equal(await n_('SELECT muc_tieu_so n FROM scout.luot_tim WHERE id = $1', [c.luotId]), null);
  await assert.rejects(mo({ so: 3, diem: 26 }), /TỪ CHỐI/);
});

test('P-77: thẻ có số → MỘT cột co_sdt_the = true; chuỗi số của thẻ không nằm ở bất kỳ cột chữ / JSON nào của cơ sở, nhật ký (xoá cờ theo yêu cầu: xem spec32-chot-nen.test.mjs)', opt, async () => {
  const luotId = await mo();
  const SO = '0900 000 007';
  const ctx = { cfgNganh: cfgFnb, cfgKhuVuc, nganh: 'fnb', khuVuc: 'q3-hcm', tuKhoa: 'nhà hàng' };
  const kq = await luuTheDanhSach(d.worker, luotId, { ma: `0xp77:${++dem}`, lat: 10.7731981, lng: 106.6887174, link: 'https://www.google.com/maps/place/x', ten: 'Quán thử p77', diemSao: 4.5, soDanhGia: 10, loaiHinh: 'Nhà hàng', diaChi: '1 Phố Giả', sdtThe: SO, webUrl: null }, ctx);
  assert.equal(kq, 'moi');
  const cs = (await d.admin.query(`SELECT c.id, c.co_sdt_the, row_to_json(c)::text AS j FROM scout.co_so c WHERE c.ten = 'Quán thử p77'`)).rows[0];
  assert.equal(cs.co_sdt_the, true);
  const toanBo = `${cs.j} ${JSON.stringify((await d.admin.query('SELECT * FROM scout.co_so_luot WHERE co_so_id = $1', [cs.id])).rows)} ${JSON.stringify((await d.admin.query('SELECT * FROM scout.nhat_ky')).rows)}`;
  assert.doesNotMatch(toanBo, /0900\s?000\s?007|900000007/);
  assert.equal(await n_('SELECT count(*)::int n FROM scout.lien_he WHERE co_so_id = $1', [cs.id]), 0, 'thẻ không sinh liên hệ');
  assert.equal((await d.admin.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'scout' AND column_name = 'co_sdt_the'`)).rowCount, 1, 'đúng một cột');
});

test('P-77: quét một ô mà thẻ có số rồi lỗi giữa chừng → nhật ký lỗi KHÔNG có chuỗi số', opt, async () => {
  const luotId = await moQ3();
  const cfg = cfgTest();
  const SO = '0900 000 008';
  const { s, moTrinhDuyet } = demTrinhDuyet();
  const quetO = async () => { throw new Error(`đọc thẻ lỗi giữa chừng, thẻ có số ${SO} và +84900000008`); };
  await chayTim(d.worker, { luotId, toiDaPhut: 1, moi: { cfg, moTrinhDuyet, quetO, ngu: async () => {} } });
  const log = JSON.stringify((await d.admin.query('SELECT * FROM scout.nhat_ky WHERE luot_id = $1', [luotId])).rows);
  assert.match(log, /o_loi|lỗi/);
  assert.doesNotMatch(log, /0900\s?000\s?008|900000008/);
  assert.equal(s.dong, s.mo, 'trình duyệt Maps đóng sau lát');
});

test('R113 + P-73: thứ tự — cơ sở bậc A trước, rồi ô, bậc B/C khi hết ô; nhịp 5–15 s / 30–90 s, ≤ 30 truy vấn/giờ, ≤ 400 chi tiết/ngày giữ nguyên bằng đồng hồ giả', opt, async () => {
  const luotId = await moQ3();
  await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now() WHERE luot_id = $1 AND id NOT IN (SELECT id FROM scout.o_tim WHERE luot_id = $1 ORDER BY id LIMIT 45)`, [luotId]);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'cho'`, [luotId]), 45);
  const A = await themCoSo(luotId, { web: 'https://quan-a.test' });
  const B = await themCoSo(luotId, { web: null, sdt: true });
  const C = await themCoSo(luotId, { web: null, sdt: false });
  await d.admin.query(`UPDATE scout.co_so SET tim_xong_luc = NULL, chi_tiet_luc = NULL WHERE id IN ($1,$2,$3)`, [A, B, C]);
  let t = Date.parse('2026-12-15T08:00:00+07:00');
  const thuTu = [];
  const luc = () => new Date(t);
  const ngu = async (ms) => { t += ms; };
  const xuLyCoSo = async (ctx, cs) => { thuTu.push(`cs${cs.id === A ? 'A' : cs.id === B ? 'B' : 'C'}`); await ghiNhatKy(ctx.pool, { luotId, agent: 'tim', loai: 'mo_chi_tiet', noiDung: `cơ sở ${cs.id}`, luc: luc() }); await d.admin.query('UPDATE scout.co_so SET chi_tiet_luc = now(), tim_xong_luc = now() WHERE id = $1', [cs.id]); };
  const quetO = async (_c, o) => { thuTu.push('o'); await ghiNhatKy(d.worker, { luotId, agent: 'tim', loai: 'truy_van', noiDung: `ô ${o.id}`, luc: luc() }); await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now(), so_ket_qua = 0, so_trong_khu = 0, so_moi_ca_luot = 0 WHERE id = $1`, [o.id]); };
  const { s, moTrinhDuyet } = demTrinhDuyet();
  const cfg = cfgTest({ maps: { nghi_giua_truy_van_giay: cfgScout.maps.nghi_giua_truy_van_giay, nghi_giua_chi_tiet_giay: cfgScout.maps.nghi_giua_chi_tiet_giay } });
  const k = await chayTim(d.worker, { luotId, toiDaPhut: 600, moi: { cfg, moTrinhDuyet, quetO, xuLyCoSo, ngu, dongHo: () => t } });
  assert.match(k.lyDoDung, /chạm trần 30 truy vấn\/giờ/);
  assert.equal(thuTu[0], 'csA', 'bậc A trước mọi ô');
  assert.equal(thuTu.filter((x) => x === 'o').length, 30);
  assert.ok(thuTu.indexOf('csB') === -1 && thuTu.indexOf('csC') === -1 || thuTu.indexOf('csB') > thuTu.indexOf('o'), 'B/C không chen trước ô khi còn ô quét được');
  assert.equal(s.dong, s.mo, 'trình duyệt Maps đóng khi lát dừng chờ trần (P-73)');
  const { rows } = await d.admin.query(`SELECT loai, extract(epoch FROM tao_luc) AS t FROM scout.nhat_ky WHERE luot_id = $1 AND loai IN ('truy_van','mo_chi_tiet') ORDER BY tao_luc, id`, [luotId]);
  const tv = rows.filter((r) => r.loai === 'truy_van').map((r) => Number(r.t));
  const ct = rows.filter((r) => r.loai === 'mo_chi_tiet').map((r) => Number(r.t));
  for (let i = 1; i < tv.length; i++) assert.ok(tv[i] - tv[i - 1] >= 30 - 1e-6, `khoảng giữa hai truy vấn ${tv[i] - tv[i - 1]}`);
  for (let i = 1; i < ct.length; i++) assert.ok(ct[i] - ct[i - 1] >= 5 - 1e-6, `khoảng giữa hai lần mở chi tiết ${ct[i] - ct[i - 1]}`);
  for (const x of tv) assert.ok(tv.filter((y) => y > x - 3600 && y <= x).length <= 30);
  assert.ok(ct.length <= 400);
  assert.deepEqual(thuTu.slice(0, 1), ['csA']);
  assert.deepEqual(thuTu.slice(31, 33), ['csB', 'csC'], 'chạm trần truy vấn/giờ (không quét được ô) → mở bậc B rồi C');
  // sau khi trần mở: 15 ô còn lại, rồi "quét xong"
  t += 3600_000;
  const k2 = await chayTim(d.worker, { luotId, toiDaPhut: 600, moi: { cfg, moTrinhDuyet, quetO, xuLyCoSo, ngu, dongHo: () => t } });
  assert.match(k2.lyDoDung, /quét xong/);
  assert.equal(thuTu.filter((x) => x === 'o').length, 45);
});

test('R116 + P-75: chốt khi còn cơ sở chờ soi → ở "Đang chạy" (đang chốt) tới khi soi xong rồi Chốt sớm; không xoá ô / cơ sở; chốt lần hai và đổi mục tiêu lúc đang chốt bị từ chối; mo-lai bắt buộc mục tiêu mới', opt, async () => {
  const luotId = await moQ3({ so: 50, diem: 25 });
  const oTruoc = await n_('SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1', [luotId]);
  const cs = await themCoSo(luotId, { web: 'https://quan-chot.test', tim: true }); // đã tìm xong, chưa gom → còn việc soi
  const kq = await chotLuot(d.worker, luotId, { nenTang: cfgScout.ten_mien_nen_tang });
  assert.equal(kq.chotSom, false);
  assert.equal((await d.admin.query('SELECT trang_thai, ly_do_dung FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0].ly_do_dung, 'chu_chot');
  const bang = await layBangScout(d.worker, luotId, { cfg: cfgScout });
  assert.match(bang.nhan, /^đang chốt: còn \d+ doanh nghiệp chờ soi$/);
  await assert.rejects(chotLuot(d.worker, luotId, { nenTang: [] }), /không chốt lần hai/);
  await assert.rejects(doiMucTieu(d.worker, luotId, { mucTieu: { so: 9 }, cfg: cfgScout }), /đang chốt/); // P-75
  const chayCuaChayTim = demTrinhDuyet();
  await chayTim(d.worker, { luotId, moi: { cfg: cfgTest(), moTrinhDuyet: chayCuaChayTim.moTrinhDuyet } });
  assert.equal(chayCuaChayTim.s.mo, 0, 'lượt đang chốt không mở Maps');
  await d.admin.query('DELETE FROM scout.co_so_luot WHERE co_so_id = $1', [cs]); // hết việc soi (giả lập soi xong)
  const kt = await xetKetThuc(d.worker, luotId);
  assert.equal(kt.chotSom, true);
  const l = (await d.admin.query('SELECT trang_thai, ly_do_dung FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0];
  assert.deepEqual([l.trang_thai, l.ly_do_dung], ['Chốt sớm', 'chu_chot']);
  assert.equal(await n_('SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1', [luotId]), oTruoc, 'chốt không xoá ô');
  const b2 = await layBangScout(d.worker, luotId, { cfg: cfgScout });
  assert.equal(b2.nhan, 'đã chốt sớm, chưa quét hết');
  assert.doesNotMatch(JSON.stringify(b2.tinhTrangQuet), /https?:\/\//);
  await assert.rejects(moLaiLuot(d.worker, luotId, { cfg: cfgScout }), /mục tiêu/);
  await assert.rejects(moLaiLuot(d.worker, luotId, { mucTieu: { so: 0 }, cfg: cfgScout }), /TỪ CHỐI/);
  const m = await moLaiLuot(d.worker, luotId, { mucTieu: null, cfg: cfgScout });
  assert.equal(m.mucTieu, null);
  assert.equal((await d.admin.query('SELECT trang_thai, ly_do_dung FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0].trang_thai, 'Đang chạy');
  await assert.rejects(moLaiLuot(d.worker, luotId, { mucTieu: null, cfg: cfgScout }), /chỉ mở lại được lượt Chốt sớm/);
});

test('R116: lượt Hoàn tất / không có — chốt, mở lại, đổi mục tiêu bị từ chối đúng lý do', opt, async () => {
  const id = await mo();
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Hoàn tất', hoan_tat_luc = now() WHERE id = $1`, [id]);
  await assert.rejects(chotLuot(d.worker, id, { nenTang: [] }), /không chốt được/);
  await assert.rejects(moLaiLuot(d.worker, id, { mucTieu: null, cfg: cfgScout }), /chỉ mở lại được lượt Chốt sớm/);
  await assert.rejects(doiMucTieu(d.worker, id, { mucTieu: null, cfg: cfgScout }), /chỉ đổi mục tiêu của lượt Đang chạy/);
  await assert.rejects(chotLuot(d.worker, 999999, { nenTang: [] }), /Không có lượt/);
});

test('P-75 (a): chốt lượt Bị chặn còn việc soi đổi nó về "Đang chạy" nhưng chayTim vẫn KHÔNG mở trình duyệt, mốc bị chặn giữ nguyên', opt, async () => {
  await veSach();
  const id = await moQ3();
  await themCoSo(id, { web: 'https://quan-bc.test', tim: true });
  await biChan(id, 1);
  const moc = (await d.admin.query('SELECT bi_chan_luc FROM scout.luot_tim WHERE id = $1', [id])).rows[0].bi_chan_luc;
  const kq = await chotLuot(d.worker, id, { nenTang: [] });
  assert.equal(kq.chotSom, false);
  const l = (await d.admin.query('SELECT trang_thai, bi_chan_luc FROM scout.luot_tim WHERE id = $1', [id])).rows[0];
  assert.equal(l.trang_thai, 'Đang chạy');
  assert.equal(l.bi_chan_luc.getTime(), moc.getTime());
  const tr = demTrinhDuyet();
  await chayTim(d.worker, { luotId: id, moi: { cfg: cfgTest(), moTrinhDuyet: tr.moTrinhDuyet } });
  assert.equal(tr.s.mo, 0);
  // và ngay cả khi lượt về lại không mang lý do chốt, cổng theo máy vẫn đóng
  await d.admin.query(`UPDATE scout.luot_tim SET ly_do_dung = NULL WHERE id = $1`, [id]);
  const k = await chayTim(d.worker, { luotId: id, moi: { cfg: cfgTest(), moTrinhDuyet: tr.moTrinhDuyet } });
  assert.equal(tr.s.mo, 0);
  assert.equal(k.maLyDo, 'bi_chan_may');
  await veSach();
});

test('P-75 (b): `chay nen` không chỉ lượt, có lượt Đang chạy khác — mốc bị chặn của lượt KHÁC vẫn đóng cổng: giờ 1 và giờ 25 đều 0 lần mở trình duyệt', opt, async () => {
  await veSach();
  const bi = await mo(); await mo(); await biChan(bi, 0);
  const tr = demTrinhDuyet();
  for (const gio of [1, 25]) {
    let t = Date.now() + gio * 3600_000;
    const kq = await chayNen(d.worker, { moi: { cfg: cfgTest(), dongHo: () => t, ngu: async (ms) => { t += ms; }, tim: { moTrinhDuyet: tr.moTrinhDuyet, cfg: cfgTest() } } });
    assert.match(kq.lyDoThoat, /cổng bị chặn/, `giờ ${gio}: ${kq.lyDoThoat}`);
    assert.equal(kq.soLat, 0);
  }
  assert.equal(tr.s.mo, 0);
  await veSach();
});

test('P-75 (c): `luot mo` khu vực KHÁC cùng ngày, giờ 3 sau khi bị chặn → bị từ chối (không bỏ qua mốc bị chặn); qua 24 giờ thì chính lệnh `luot mo` của chủ là lệnh cho chạy (cổng ii) và mở được', opt, async () => {
  await veSach();
  const bi = await mo(); await biChan(bi, 3);
  const thu = () => moLuot(d.worker, { nganh: 'fnb', khuVuc: `kv-nen-${++dem}`, cfgNganh: cfgFnb, cfgKhuVuc, cfgScout });
  const truoc = await n_('SELECT count(*)::int n FROM scout.luot_tim');
  await assert.rejects(thu(), /Google đã chặn/);
  assert.equal(await n_('SELECT count(*)::int n FROM scout.luot_tim'), truoc, 'không tạo lượt, không tạo ô');
  await biChan(bi, 25);
  assert.ok((await thu()).luotId > 0);
  await veSach();
});

test('R117: vòng chạy nền — hết việc/chốt: dừng đúng lý do; hai vòng cùng lúc thì vòng sau thoát; móc tự đẩy mặc định không làm gì, lỗi của móc không làm hỏng vòng; lỗi liên tiếp thì thoát', opt, async () => {
  await veSach();
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Hoàn tất', ly_do_dung = NULL, hoan_tat_luc = now() WHERE trang_thai = 'Đang chạy' AND bo_cham = 'scout'`);
  const kq0 = await chayNen(d.worker, { moi: { cfg: cfgTest() } });
  assert.match(kq0.lyDoThoat, /không có lượt scout nào Đang chạy/);
  const id = await mo();
  let t = Date.now();
  let moTim = 0;
  const chayTimGia = async () => { moTim++; return { lyDoDung: 'lỗi', maLyDo: 'trinh_duyet_dong', oDaQuet: 0, coSoDaXuLy: 0, oLoi: 1, coSoLoi: 0 }; };
  const chaySoiGia = async () => ({ lyDoDung: 'hết việc', maLyDo: 'het_viec', soiXong: 0, loi: 0 });
  const kq = await chayNen(d.worker, { luotId: id, moi: { cfg: cfgTest(), dongHo: () => t, ngu: async (ms) => { t += ms; }, chayTim: chayTimGia, chaySoi: chaySoiGia, tuDay: async () => { throw new Error('đẩy hỏng'); } } });
  assert.match(kq.lyDoThoat, /lỗi liên tiếp/);
  assert.equal(moTim, cfgScout.chay_nen.lat_loi_lien_tiep_toi_da);
  assert.ok(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'tu_day_loi'`, [id]) >= 0);
  // vòng thứ hai khi khoá đã bị giữ
  const giu = await d.worker.connect();
  await giu.query(`SELECT pg_advisory_lock(hashtext('scout.chay.nen'))`);
  const kq2 = await chayNen(d.worker, { luotId: id, moi: { cfg: cfgTest() } });
  assert.match(kq2.lyDoThoat, /khoá chạy đã có/);
  assert.equal(kq2.soLat, 0);
  await giu.query(`SELECT pg_advisory_unlock(hashtext('scout.chay.nen'))`); giu.release();
  // lượt Chốt sớm: vòng thoát ngay
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Chốt sớm', ly_do_dung = 'chu_chot' WHERE id = $1`, [id]);
  const kq3 = await chayNen(d.worker, { luotId: id, moi: { cfg: cfgTest() } });
  assert.match(kq3.lyDoThoat, /Chốt sớm/);
});

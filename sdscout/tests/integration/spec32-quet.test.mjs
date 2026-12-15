// Spec 32 (R112–R116, NV40/NV41): bậc ưu tiên, thứ tự R113 + nhịp/trần bằng đồng hồ giả, mục tiêu kết quả, Chốt sớm, ràng buộc DB. Đúng Given/Assert của AC-278…AC-288.
// Postgres TẠM (mỗi test một DB riêng), Maps + trình duyệt là TRÌNH GIẢ; không Google, không mạng; số điện thoại GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BO_QUA } from './_db.mjs';
import { moi, cfgScout, cfgKhuVuc, cfgFnb, cfgT } from './_chay-nen-dung.mjs';
import { moLuot, luuTheDanhSach } from '../../src/tim/luu.mjs';
import { chayTim } from '../../src/tim/chay-tim.mjs';
import { bacCoSo } from '../../src/tim/bac-uu-tien.mjs';
import { chotLuot, doiMucTieu } from '../../src/soi/chot-luot.mjs';
import { xetKetThuc } from '../../src/soi/tien-do.mjs';
import { mucTieuCuaLuot, soDoanhNghiepDat, duMucTieu } from '../../src/chung/muc-tieu.mjs';
import { kiemScout } from '../../src/chung/cau-hinh.mjs';
import { ghiNhatKy } from '../../src/chung/nhat-ky.mjs';

const opt = { skip: BO_QUA };
const T10 = Date.parse('2026-12-15T10:00:00+07:00');
let dem = 0;
const oCho = (d, luotId, n) => d.admin.query(
  `INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc) SELECT $1, 'nhà hàng', 'x' || g, 0, 10.77, 10.78, 106.68, 106.69, 15, 'nha-hang' FROM generate_series(1, $2) g`, [luotId, n]);
const tatCaO = (d, luotId) => d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now() WHERE luot_id = $1`, [luotId]);

test('AC-278: thẻ M1 (số 0900 000 007 + web) → cờ true, bậc A; thẻ M2 (không số, không web) → cờ false, bậc C; không dòng liên hệ; chuỗi số không nằm ở MỌI bảng scout (kể cả nhật ký)', opt, () => moi(async ({ d, n_, mo }) => {
  const luotId = await mo();
  const ctx = { cfgNganh: cfgFnb, cfgKhuVuc, nganh: 'fnb', khuVuc: 'q3-hcm', tuKhoa: 'nhà hàng', phanKhuc: 'nha-hang' };
  const the = (ten, o) => ({ ma: `0xm${++dem}:0xm${dem}`, lat: 10.7731981, lng: 106.6887174, link: 'https://www.google.com/maps/place/x', ten, diemSao: 4.5, soDanhGia: 10, loaiHinh: 'Nhà hàng', diaChi: '1 Phố Giả', ...o });
  assert.equal(await luuTheDanhSach(d.worker, luotId, the('Quán M1', { sdtThe: '0900 000 007', web: 'https://quan-m1.test' }), ctx), 'moi');
  assert.equal(await luuTheDanhSach(d.worker, luotId, the('Quán M2', { sdtThe: null, web: null }), ctx), 'moi');
  const cs = Object.fromEntries((await d.admin.query(`SELECT ten, co_sdt_the, web_url FROM scout.co_so WHERE ten IN ('Quán M1','Quán M2')`)).rows.map((r) => [r.ten, r]));
  assert.equal(cs['Quán M1'].co_sdt_the, true);
  assert.equal(cs['Quán M2'].co_sdt_the, false);
  assert.equal(bacCoSo(cs['Quán M1'], cfgScout.ten_mien_nen_tang), 'A');
  assert.equal(bacCoSo(cs['Quán M2'], cfgScout.ten_mien_nen_tang), 'C');
  assert.equal(await n_('SELECT count(*)::int n FROM scout.lien_he'), 0, 'thẻ chưa mở chi tiết: chưa có liên hệ');
  const bang = (await d.admin.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'scout' AND table_type = 'BASE TABLE'`)).rows.map((r) => r.table_name);
  assert.ok(bang.length > 10 && bang.includes('nhat_ky') && bang.includes('co_so'));
  let toanBo = '';
  for (const b of bang) toanBo += (await d.admin.query(`SELECT row_to_json(t)::text AS j FROM scout."${b}" t`)).rows.map((r) => r.j).join('\n');
  assert.doesNotMatch(toanBo, /0900\s?000\s?007|900000007/);
}));

test('AC-279 (+ P-73 b): đúng Given của spec — 3 ô; ô1 ra 2A 3B 1C, ô2 ra 1A 2B, ô3 rỗng: thứ tự tv:1, A, A, tv:2, A, tv:3, B×5, C; nghỉ chi tiết 5–15 s, nghỉ truy vấn ≥ 30 s, mọi lần tải Maps liên tiếp cách nhau ≥ 5 s', opt, () => moi(async ({ d, mo, coSo, trinhDuyet }) => {
  assert.equal(cfgScout.maps.nghi_truy_van_gom_chi_tiet, false, 'P-73: config THẬT không bật nghỉ gộp chi tiết'); // đọc config thật, không ép
  assert.deepEqual(cfgScout.maps.nghi_giua_chi_tiet_giay, [5, 15]); assert.deepEqual(cfgScout.maps.nghi_giua_truy_van_giay, [30, 90]);
  assert.equal(cfgScout.maps.tran_truy_van_moi_gio, 30); assert.equal(cfgScout.maps.tran_chi_tiet_moi_ngay, 400);
  const luotId = await mo(undefined, 3);
  let t = T10; const ngu = async (ms) => { t += ms; };
  const viec = []; const bac = new Map(); let soO = 0;
  const kich = [['A', 'A', 'B', 'B', 'B', 'C'], ['A', 'B', 'B'], []];
  const quetO = async (_c, o) => {
    soO++; viec.push(`tv:${soO}`);
    await ghiNhatKy(d.worker, { luotId, agent: 'tim', loai: 'truy_van', noiDung: `ô ${o.id}`, luc: new Date(t) });
    for (const b of kich[soO - 1]) bac.set(await coSo(luotId, b === 'A' ? { web: `https://quan-a${++dem}.test`, sdt: true } : { sdt: b === 'B' }), b);
    await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now(), so_ket_qua = 0, so_trong_khu = 0, so_moi_ca_luot = 0 WHERE id = $1`, [o.id]);
  };
  const xuLyCoSo = async (c, cs) => {
    viec.push(bac.get(Number(cs.id)));
    await ghiNhatKy(c.pool, { luotId, agent: 'tim', loai: 'mo_chi_tiet', noiDung: `cơ sở ${cs.id}`, luc: new Date(t) });
    await d.admin.query('UPDATE scout.co_so SET tim_xong_luc = now(), chi_tiet_luc = now() WHERE id = $1', [cs.id]);
  };
  const tr = trinhDuyet();
  const k = await chayTim(d.worker, { luotId, toiDaPhut: 600, moi: { cfg: cfgT(), moTrinhDuyet: tr.moTrinhDuyet, quetO, xuLyCoSo, ngu, dongHo: () => t } });
  assert.deepEqual(viec, ['tv:1', 'A', 'A', 'tv:2', 'A', 'tv:3', 'B', 'B', 'B', 'B', 'B', 'C']);
  assert.match(k.lyDoDung, /quét xong/);
  const { rows } = await d.admin.query(`SELECT loai, extract(epoch FROM tao_luc)::float8 AS t FROM scout.nhat_ky WHERE luot_id = $1 AND loai IN ('truy_van','mo_chi_tiet') ORDER BY tao_luc, id`, [luotId]);
  const ctCt = []; const tvTv = []; const moi2 = [];
  for (let i = 1; i < rows.length; i++) {
    const g = rows[i].t - rows[i - 1].t; moi2.push(g);
    if (rows[i].loai === 'mo_chi_tiet' && rows[i - 1].loai === 'mo_chi_tiet') ctCt.push(g);
  }
  const tv = rows.filter((r) => r.loai === 'truy_van').map((r) => r.t); for (let i = 1; i < tv.length; i++) tvTv.push(tv[i] - tv[i - 1]);
  assert.ok(ctCt.length >= 6 && ctCt.every((g) => g >= 5 - 1e-6 && g <= 15 + 1e-6), `nghỉ chi tiết ${ctCt}`);
  assert.ok(tvTv.length === 2 && tvTv.every((g) => g >= 30 - 1e-6), `nghỉ truy vấn ${tvTv}`);
  assert.ok(moi2.every((g) => g >= 5 - 1e-6), `mọi lần tải Maps liên tiếp ≥ 5 s: ${moi2}`);
  assert.equal(tr.s.mo, tr.s.dong);
}));

test('AC-280 ca P: trần 2 truy vấn/giờ, 5 ô chờ, 4 cơ sở bậc B → đúng 2 truy vấn rồi 4 chi tiết bậc B, không truy vấn thứ ba trong giờ đó', opt, () => moi(async ({ d, n_, mo, coSo, trinhDuyet }) => {
  const luotId = await mo(undefined, 0); await oCho(d, luotId, 5);
  for (let i = 0; i < 4; i++) await coSo(luotId, { sdt: true });
  let t = T10; const ngu = async (ms) => { t += ms; };
  const quetO = async (_c, o) => { await ghiNhatKy(d.worker, { luotId, agent: 'tim', loai: 'truy_van', noiDung: `ô ${o.id}`, luc: new Date(t) }); await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now(), so_ket_qua = 0, so_trong_khu = 0, so_moi_ca_luot = 0 WHERE id = $1`, [o.id]); };
  const xuLyCoSo = async (c, cs) => { await ghiNhatKy(c.pool, { luotId, agent: 'tim', loai: 'mo_chi_tiet', noiDung: `cơ sở ${cs.id}`, luc: new Date(t) }); await d.admin.query('UPDATE scout.co_so SET tim_xong_luc = now(), chi_tiet_luc = now() WHERE id = $1', [cs.id]); };
  const tr = trinhDuyet();
  const k = await chayTim(d.worker, { luotId, toiDaPhut: 600, moi: { cfg: cfgT({ maps: { tran_truy_van_moi_gio: 2 } }), moTrinhDuyet: tr.moTrinhDuyet, quetO, xuLyCoSo, ngu, dongHo: () => t } });
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'truy_van'`, [luotId]), 2);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'mo_chi_tiet'`, [luotId]), 4);
  assert.match(k.lyDoDung, /chạm trần 2 truy vấn\/giờ/);
}));

test('AC-280 ca Q: trần chi tiết 3/ngày và đã mở 3 lần trong ngày giờ VN → không truy vấn, không chi tiết, lý do có "chi tiết/ngày", và KHÔNG mở Chrome (P-73 d)', opt, () => moi(async ({ d, n_, mo, coSo, trinhDuyet }) => {
  const luotId = await mo(undefined, 0); await oCho(d, luotId, 5);
  await coSo(luotId, { web: 'https://quan-q1.test', sdt: true }); await coSo(luotId, { web: 'https://quan-q2.test', sdt: true });
  let t = T10;
  for (let i = 0; i < 3; i++) await ghiNhatKy(d.worker, { luotId, agent: 'tim', loai: 'mo_chi_tiet', noiDung: `đã mở ${i}`, luc: new Date(t - (3 - i) * 600_000) });
  const tr = trinhDuyet(); let goi = 0;
  const quetO = async () => { goi++; }; const xuLyCoSo = async () => { goi++; };
  const k = await chayTim(d.worker, { luotId, toiDaPhut: 600, moi: { cfg: cfgT({ maps: { tran_chi_tiet_moi_ngay: 3 } }), moTrinhDuyet: tr.moTrinhDuyet, quetO, xuLyCoSo, ngu: async (ms) => { t += ms; }, dongHo: () => t } });
  assert.match(k.lyDoDung, /chi tiết\/ngày/); assert.match(k.lyDoDung, /trần/);
  assert.equal(goi, 0);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'truy_van'`, [luotId]), 0);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'mo_chi_tiet'`, [luotId]), 3);
  assert.equal(tr.s.mo, 0, 'biết trước không có việc Maps nào làm được thì không mở trình duyệt');
}));

test('AC-281: 127 doanh nghiệp Đã chấm (+ 37 Không nhận, 1 Chưa đủ dữ liệu, một doanh nghiệp chấm hai lần 20,0 rồi 25,0) → số đạt qua DB [7, 109, 0, 1]; đủ(25 → 20) sai, đủ(25 → 7) đúng', opt, () => moi(async ({ d, mo, dn, cham }) => {
  const luotId = await mo();
  const diem = [32.5, ...Array(5).fill(25), ...Array(102).fill(20), 17.5, ...Array(3).fill(12.5), ...Array(14).fill(5)]; // 25,0 × 6 gồm một doanh nghiệp chấm hai lần
  assert.equal(diem.length, 126);
  for (const x of diem) await dn(luotId, x);
  const hai = await dn(luotId, 20);
  const hs = (await d.admin.query('SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id = $1', [hai])).rows[0].id;
  await cham(luotId, hai, 25, { lan: 2, hsId: hs }); // lần trước 20,0, lần mới nhất 25,0
  for (let i = 0; i < 37; i++) await dn(luotId, 'khong-nhan');
  await dn(luotId, 'thieu');
  const dat = [];
  for (const n of [25, 20, 50, 30]) dat.push((await soDoanhNghiepDat(d.worker, luotId, n)).dat);
  assert.deepEqual(dat, [7, 109, 0, 1]);
  assert.equal(duMucTieu(dat[0], 20), false); assert.equal(duMucTieu(dat[0], 7), true);
}));

test('AC-282: mục tiêu 2 từ 25 điểm — D2 được chấm 32,5 → lý do du_muc_tieu, vẫn Đang chạy vì D3 chờ soi; lần quét sau không truy vấn / không mở chi tiết / không mở Chrome; D3 chấm 20,0 → Chốt sớm; 6 ô chờ, 1 ô lỗi, 4 cơ sở chưa mở giữ nguyên, không ô nào dừng lợi suất, không xoá gì', opt, () => moi(async ({ d, n_, mo, coSo, dn, cham, trinhDuyet }) => {
  const luotId = await mo({ so: 2, diem: 25 }, 7);
  await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'loi', so_lan_loi = 3 WHERE id = (SELECT min(id) FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'cho')`, [luotId]);
  await coSo(luotId, { web: 'https://quan-a.test', sdt: true }); await coSo(luotId, { sdt: true }); await coSo(luotId, { sdt: true }); await coSo(luotId, { sdt: false });
  await dn(luotId, 25); const d2 = await dn(luotId, null); const d3 = await dn(luotId, null);
  const xoaTruoc = [await n_('SELECT count(*)::int n FROM scout.co_so'), await n_('SELECT count(*)::int n FROM scout.o_tim'), await n_('SELECT count(*)::int n FROM scout.doanh_nghiep')];
  const trangThai = async () => (await d.admin.query('SELECT trang_thai, ly_do_dung FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0];
  await cham(luotId, d2, 32.5); // lát soi chấm D2
  const kt = await xetKetThuc(d.worker, luotId);
  assert.equal(kt.vuaDuMucTieu, true); assert.equal(kt.chotSom, false);
  assert.deepEqual(await trangThai(), { trang_thai: 'Đang chạy', ly_do_dung: 'du_muc_tieu' });
  const moc = new Date();
  const tr = trinhDuyet();
  await chayTim(d.worker, { luotId, moi: { cfg: cfgT(), moTrinhDuyet: tr.moTrinhDuyet, quetO: async () => assert.fail('không được truy vấn'), xuLyCoSo: async () => assert.fail('không được mở chi tiết') } });
  assert.equal(tr.s.mo, 0);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai IN ('truy_van','mo_chi_tiet') AND tao_luc > $1`, [moc]), 0);
  await cham(luotId, d3, 20); // lát soi kế chấm D3
  const kt2 = await xetKetThuc(d.worker, luotId);
  assert.equal(kt2.chotSom, true);
  assert.deepEqual(await trangThai(), { trang_thai: 'Chốt sớm', ly_do_dung: 'du_muc_tieu' });
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.doanh_nghiep WHERE id = $1 AND trang_thai = 'Đã chấm'`, [d3]), 1);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'cho'`, [luotId]), 6);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'loi'`, [luotId]), 1);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'bo_qua_loi_suat'`, [luotId]), 0);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.co_so c JOIN scout.co_so_luot cl ON cl.co_so_id = c.id WHERE cl.luot_id = $1 AND c.chi_tiet_luc IS NULL AND c.doanh_nghiep_id IS NULL`, [luotId]), 4);
  assert.deepEqual([await n_('SELECT count(*)::int n FROM scout.co_so'), await n_('SELECT count(*)::int n FROM scout.o_tim'), await n_('SELECT count(*)::int n FROM scout.doanh_nghiep')], xoaTruoc.map((x) => x));
}));

test('AC-283: P (không mục tiêu, 3 dn từ 25, còn 2 ô) và Q (mục tiêu 5, mới có 1, còn 2 ô) vẫn Đang chạy, lý do trống; R (mục tiêu 1, đã có 1, hết ô, hết việc) là Hoàn tất, không phải Chốt sớm', opt, () => moi(async ({ d, mo, dn }) => {
  const P = await mo(null, 2); for (let i = 0; i < 3; i++) await dn(P, 30);
  const Q = await mo({ so: 5, diem: 25 }, 2); await dn(Q, 30);
  const R = await mo({ so: 1, diem: 25 }, 0); await dn(R, 30);
  for (const id of [P, Q, R]) await xetKetThuc(d.worker, id);
  const tt = async (id) => (await d.admin.query('SELECT trang_thai, ly_do_dung FROM scout.luot_tim WHERE id = $1', [id])).rows[0];
  assert.deepEqual(await tt(P), { trang_thai: 'Đang chạy', ly_do_dung: null });
  assert.deepEqual(await tt(Q), { trang_thai: 'Đang chạy', ly_do_dung: null });
  const r = await tt(R);
  assert.equal(r.trang_thai, 'Hoàn tất'); assert.ok(!['du_muc_tieu', 'chu_chot'].includes(r.ly_do_dung));
}));

test('AC-284: chốt X (77 ô, 15 cơ sở, hết chờ soi) → Chốt sớm ngay, nhật ký nêu 77 và 15; Y (Bị chặn 3 giờ trước, 2 chờ soi) → chu_chot, sau lát soi Chốt sớm, mốc bị chặn còn nguyên; Z Hoàn tất bị từ chối; không truy vấn Maps', opt, () => moi(async ({ d, n_, mo, coSo, dn, cham }) => {
  const X = await mo(null, 0); await oCho(d, X, 77); for (let i = 0; i < 15; i++) await coSo(X, { sdt: null });
  const Y = await mo(null, 0); await oCho(d, Y, 10); const y1 = await dn(Y, null); const y2 = await dn(Y, null);
  const Z = await mo(null, 0); await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Hoàn tất', hoan_tat_luc = now() WHERE id = $1`, [Z]);
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = now() - interval '3 hours', ly_do_chan = 'thử' WHERE id = $1`, [Y]);
  const nen = cfgScout.ten_mien_nen_tang;
  assert.equal((await chotLuot(d.worker, X, { nenTang: nen })).chotSom, true);
  const l = async (id) => (await d.admin.query('SELECT trang_thai, ly_do_dung, bi_chan_luc FROM scout.luot_tim WHERE id = $1', [id])).rows[0];
  assert.deepEqual([(await l(X)).trang_thai, (await l(X)).ly_do_dung], ['Chốt sớm', 'chu_chot']);
  const nk = (await d.admin.query(`SELECT noi_dung FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'chot_luot'`, [X])).rows;
  assert.equal(nk.length, 1); assert.match(nk[0].noi_dung, /77/); assert.match(nk[0].noi_dung, /15/);
  const mocY = (await l(Y)).bi_chan_luc;
  assert.equal((await chotLuot(d.worker, Y, { nenTang: nen })).chotSom, false);
  assert.equal((await l(Y)).ly_do_dung, 'chu_chot');
  await cham(Y, y1, 40); await cham(Y, y2, 40); // lát soi chạy cho Y
  assert.equal((await xetKetThuc(d.worker, Y)).chotSom, true);
  assert.equal((await l(Y)).trang_thai, 'Chốt sớm'); assert.equal((await l(Y)).bi_chan_luc.getTime(), mocY.getTime());
  await assert.rejects(chotLuot(d.worker, Z, { nenTang: nen }), /không chốt được/);
  assert.equal((await l(Z)).trang_thai, 'Hoàn tất');
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'truy_van'`), 0);
}));

test('AC-286: mục tiêu đọc từ config (P 20 từ 25; Q --khong-muc-tieu; R 3 từ 27,5; S config trống), đổi P thành 5 và bỏ R: đúng 2 dòng nhật ký doi_muc_tieu; lượt Hoàn tất bị từ chối; config ngưỡng 26 bị từ chối', opt, () => moi(async ({ d, n_, mo }) => {
  const cfg20 = { ...cfgScout, muc_tieu_ket_qua: { so_doanh_nghiep: 20, diem_scout_tu: 25 } };
  const cfgTrong = { ...cfgScout, muc_tieu_ket_qua: { so_doanh_nghiep: null, diem_scout_tu: 25 } };
  const moV = async (cfgS, mucTieu) => (await moLuot(d.worker, { nganh: 'fnb', khuVuc: `kv-86-${++dem}`, cfgNganh: cfgFnb, cfgKhuVuc, cfgScout: cfgS, ...(mucTieu === undefined ? {} : { mucTieu }) })).luotId;
  const mt = async (id) => mucTieuCuaLuot((await d.admin.query('SELECT * FROM scout.luot_tim WHERE id = $1', [id])).rows[0]);
  const P = await moV(cfg20); const Q = await moV(cfg20, null); const R = await moV(cfg20, { so: 3, diem: 27.5 }); const S = await moV(cfgTrong);
  assert.deepEqual(await mt(P), { so: 20, diem: 25 }); assert.equal(await mt(Q), null); assert.equal(await mt(S), null); assert.deepEqual(await mt(R), { so: 3, diem: 27.5 });
  await doiMucTieu(d.worker, P, { mucTieu: { so: 5 }, cfg: cfg20 });
  await doiMucTieu(d.worker, R, { mucTieu: null, cfg: cfg20 });
  assert.deepEqual(await mt(P), { so: 5, diem: 25 }); assert.equal(await mt(R), null);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'doi_muc_tieu'`), 2);
  const H = await mo(); await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Hoàn tất', hoan_tat_luc = now() WHERE id = $1`, [H]);
  await assert.rejects(doiMucTieu(d.worker, H, { mucTieu: { so: 3 }, cfg: cfg20 }), /chỉ đổi mục tiêu của lượt Đang chạy/);
  assert.throws(() => kiemScout(structuredClone({ ...cfgScout, muc_tieu_ket_qua: { so_doanh_nghiep: 20, diem_scout_tu: 26 } })), /bội của 2,5/);
}));

test('AC-288: bảy phép ghi bằng tài khoản worker → [nhận, nhận, từ chối, từ chối, từ chối, từ chối, nhận]', opt, () => moi(async ({ d, mo }) => {
  const id = await mo();
  const thu = async (sql) => {
    await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Đang chạy', ly_do_dung = NULL, hoan_tat_luc = NULL WHERE id = $1`, [id]);
    try { await d.worker.query(sql, [id]); return 'nhận'; } catch (e) { assert.match(e.message, /check|constraint/i); return 'từ chối'; }
  };
  const kq = [
    await thu(`UPDATE scout.luot_tim SET ly_do_dung = 'du_muc_tieu' WHERE id = $1`),
    await thu(`UPDATE scout.luot_tim SET ly_do_dung = 'chu_chot' WHERE id = $1`),
    await thu(`UPDATE scout.luot_tim SET ly_do_dung = 'het_gio' WHERE id = $1`),
    await thu(`UPDATE scout.luot_tim SET trang_thai = 'Chốt sớm', ly_do_dung = 'loi_suat' WHERE id = $1`),
    await thu(`UPDATE scout.luot_tim SET trang_thai = 'Chốt sớm', ly_do_dung = NULL WHERE id = $1`),
    await thu(`UPDATE scout.luot_tim SET trang_thai = 'Hoàn tất', hoan_tat_luc = now(), ly_do_dung = 'chu_chot' WHERE id = $1`),
    await thu(`UPDATE scout.luot_tim SET trang_thai = 'Chốt sớm', ly_do_dung = 'chu_chot' WHERE id = $1`)
  ];
  assert.deepEqual(kq, ['nhận', 'nhận', 'từ chối', 'từ chối', 'từ chối', 'từ chối', 'nhận']);
}));

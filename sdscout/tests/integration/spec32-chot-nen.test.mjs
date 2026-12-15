// Spec 32 (R116–R119, R144): mở lại + cổng bị chặn THEO MÁY (AC-285, P-75), khối tình trạng quét + Chốt sớm nói thật (AC-287, AC-295), vòng chạy nền (AC-289…291, P-73),
// DB chưa áp migration (AC-297, R144), xoá theo yêu cầu xoá cờ thẻ (P-77). Postgres TẠM, trình giả, đồng hồ giả; tiến trình con chỉ nối Postgres tạm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { moi, cfgScout, cfgKhuVuc, cfgFnb, cfgT, PHAN_KHUC } from './_chay-nen-dung.mjs';
import { migrateLui, migrateLen } from '../../src/chung/migrate.mjs';
import { moLuot } from '../../src/tim/luu.mjs';
import { chayTim } from '../../src/tim/chay-tim.mjs';
import { chayNen } from '../../src/soi/chay-nen.mjs';
import { chotLuot, moLaiLuot, doiMucTieu } from '../../src/soi/chot-luot.mjs';
import { layBangScout } from '../../src/soi/bang-scout.mjs';
import { dongTinhTrangQuet } from '../../src/soi/tinh-trang-quet.mjs';
import { vanBanXem, dongPhang, taoCsv } from '../../src/cli/lenh-xem.mjs';
import { dungBaoCao } from '../../src/cli/bao-cao-html.mjs';
import { dungLo } from '../../src/day/dung-lo.mjs';
import { tiepLuot } from '../../src/cli/lenh-chay.mjs';
import { ghiNhatKy } from '../../src/chung/nhat-ky.mjs';
import { datDungKhan, DungKhanError } from '../../src/chung/dung-khan.mjs';
import { xoaLienHeTheoCoSo } from '../../src/chung/xoa-don.mjs';
import { kiemDaApMigration } from '../../src/chung/kiem-migration.mjs';

const opt = { skip: BO_QUA };
const nen = cfgScout.ten_mien_nen_tang;
const GIO = 3600_000;
let dem = 0;
const oMoi = (d, luotId, n, tt, tuKhoa = 'nhà hàng') => d.admin.query(
  `INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc, trang_thai, quet_luc) SELECT $1, $4, 'k' || g, 0, 10.77, 10.78, 106.68, 106.69, 15, 'nha-hang', $3, CASE WHEN $3 = 'cho' THEN NULL ELSE now() END FROM generate_series(1, $2) g`, [luotId, n, tt, tuKhoa]);
const xoaO = (d, luotId) => d.admin.query('DELETE FROM scout.o_tim WHERE luot_id = $1', [luotId]);

// Dữ liệu AC-285: X Chốt sớm (7 đạt, 3 ô đã quét, 5 ô chờ, 4 cơ sở chưa mở, 6 dn soi đủ), Y Bị chặn tại T0 (2 chờ soi), W Đang chạy (ô chờ), Z Hoàn tất, V Bị chặn từ T0 − 30 giờ.
async function kichBan285(c, T0) {
  const { d, mo, coSo, dn } = c;
  const X = await mo({ so: 7, diem: 25 }, 0); await xoaO(d, X); await oMoi(d, X, 3, 'xong'); await oMoi(d, X, 5, 'cho', 'quán cà phê');
  for (let i = 0; i < 7; i++) await dn(X, 30); for (let i = 0; i < 6; i++) await dn(X, 10); for (let i = 0; i < 4; i++) await coSo(X, { sdt: null });
  const Y = await mo(null, 3); await dn(Y, null); await dn(Y, null);
  const W = await mo(null, 5);
  const Z = await mo(null, 0);
  const V = await mo(null, 3);
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Chốt sớm', ly_do_dung = 'du_muc_tieu' WHERE id = $1`, [X]);
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Hoàn tất', hoan_tat_luc = now() WHERE id = $1`, [Z]);
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = $2, ly_do_chan = 'thử' WHERE id = $1`, [Y, T0]);
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = $2, ly_do_chan = 'thử' WHERE id = $1`, [V, new Date(T0.getTime() - 30 * GIO)]);
  return { X, Y, W, Z, V };
}
const lat = (c, id, bay, tr, xep) => chayTim(c.d.worker, { luotId: id, toiDaPhut: 600, moi: { cfg: cfgT(), moTrinhDuyet: tr.moTrinhDuyet, dongHo: () => bay.getTime(), ngu: async () => {},
  quetO: async (_c, o) => { xep?.push(Number(o.id)); await c.d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now(), so_ket_qua = 0, so_trong_khu = 0, so_moi_ca_luot = 0 WHERE id = $1`, [o.id]); },
  xuLyCoSo: async (cc, cs) => { await c.d.admin.query('UPDATE scout.co_so SET tim_xong_luc = now(), chi_tiet_luc = now() WHERE id = $1', [cs.id]); } } });

test('AC-285 + P-75: mốc T0 của Y; T0+1h chốt Y / quét Y / bỏ mục tiêu Y / chay nen đều không mở trình duyệt; T0+3h mở lại X, luot mo khu vực khác, quét W bị từ chối; tiep V ở T0+2h và T0+23,5h bị từ chối (không nhật ký tiep); T0+24,5h cổng vẫn đóng; tiep V sau 24 giờ được nhận và W mở được trình duyệt', opt, () => moi(async (c) => {
  const { d, n_, trinhDuyet } = c;
  const T0 = new Date(Date.now() - 600_000); const at = (h) => new Date(T0.getTime() + h * GIO);
  const { X, Y, W, V } = await kichBan285(c, T0);
  const tt = async (id) => (await d.admin.query('SELECT trang_thai, ly_do_dung, bi_chan_luc FROM scout.luot_tim WHERE id = $1', [id])).rows[0];
  const tr = trinhDuyet();
  // T0 + 1 giờ
  assert.equal((await chotLuot(d.worker, Y, { nenTang: nen })).chotSom, false);
  assert.deepEqual([(await tt(Y)).trang_thai, (await tt(Y)).ly_do_dung, (await tt(Y)).bi_chan_luc.getTime()], ['Đang chạy', 'chu_chot', T0.getTime()]);
  await lat(c, Y, at(1), tr);
  await assert.rejects(doiMucTieu(d.worker, Y, { mucTieu: null, cfg: cfgScout }), /đang chốt/);
  const nen1 = await chayNen(d.worker, { moi: { cfg: cfgT(), dongHo: () => at(1).getTime(), ngu: async () => {}, tim: { moTrinhDuyet: tr.moTrinhDuyet } } });
  assert.match(nen1.lyDoThoat, /cổng bị chặn/); assert.equal(nen1.soLat, 0);
  assert.equal(tr.s.mo, 0);
  // T0 + 3 giờ
  await assert.rejects(moLaiLuot(d.worker, X, { mucTieu: { so: 12 }, cfg: cfgScout, bay: at(3) }), /Google đã chặn/);
  const soLuot = await n_('SELECT count(*)::int n FROM scout.luot_tim');
  await assert.rejects(moLuot(d.worker, { nganh: 'fnb', khuVuc: 'kv-khac', cfgNganh: cfgFnb, cfgKhuVuc, cfgScout, bay: at(3) }), /Google đã chặn/);
  assert.equal(await n_('SELECT count(*)::int n FROM scout.luot_tim'), soLuot);
  assert.equal((await lat(c, W, at(3), tr)).maLyDo, 'bi_chan_may'); assert.equal(tr.s.mo, 0);
  // tiep V sớm
  for (const h of [2, 23.5]) await assert.rejects(tiepLuot(d.worker, V, cfgScout, { bay: at(h), luc: at(h) }), /TỪ CHỐI/);
  assert.equal((await tt(V)).trang_thai, 'Bị chặn');
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'tiep'`), 0);
  // T0 + 24,5 giờ, chủ chưa gõ gì thêm: hai lệnh tiep sớm KHÔNG làm cổng tự mở
  const nen2 = await chayNen(d.worker, { moi: { cfg: cfgT(), dongHo: () => at(24.5).getTime(), ngu: async () => {}, tim: { moTrinhDuyet: tr.moTrinhDuyet } } });
  assert.match(nen2.lyDoThoat, /cổng bị chặn/); assert.equal((await lat(c, W, at(24.5), tr)).maLyDo, 'bi_chan_may'); assert.equal(tr.s.mo, 0);
  await tiepLuot(d.worker, V, cfgScout, { bay: at(24.5), luc: at(24.5) });
  assert.equal((await tt(V)).trang_thai, 'Đang chạy');
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'tiep'`), 1);
  await lat(c, W, at(24.6), tr);
  assert.ok(tr.s.mo >= 1, 'sau tiep V hợp lệ, W mở được trình duyệt');
  assert.equal(tr.s.mo, tr.s.dong);
}));

test('AC-285 kịch bản riêng + P-75: T0+25h không tiep V → chay nen vẫn thoát, không trình duyệt; mở lại X thiếu cờ / N=7 bị từ chối; N=12 được (Đang chạy, lý do trống, mục tiêu 12); Z bị từ chối; X không truy vấn lại 3 ô đã quét, không tạo hồ sơ / doanh nghiệp / cơ sở trùng', opt, () => moi(async (c) => {
  const { d, n_, trinhDuyet } = c;
  const T0 = new Date(Date.now() - 600_000); const at = (h) => new Date(T0.getTime() + h * GIO);
  const { X, Z } = await kichBan285(c, T0);
  const daQuet = (await d.admin.query(`SELECT id FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'xong'`, [X])).rows.map((r) => Number(r.id));
  assert.equal(daQuet.length, 3);
  const tr = trinhDuyet();
  const nenR = await chayNen(d.worker, { moi: { cfg: cfgT(), dongHo: () => at(25).getTime(), ngu: async () => {}, tim: { moTrinhDuyet: tr.moTrinhDuyet } } });
  assert.match(nenR.lyDoThoat, /cổng bị chặn/); assert.equal(tr.s.mo, 0);
  const luc = at(25);
  await assert.rejects(moLaiLuot(d.worker, X, { cfg: cfgScout, bay: luc, luc }), /mục tiêu/);
  await assert.rejects(moLaiLuot(d.worker, X, { mucTieu: { so: 7 }, cfg: cfgScout, bay: luc, luc }), /không lớn hơn số đã đạt/);
  const truoc = [await n_('SELECT count(*)::int n FROM scout.ho_so_soi'), await n_('SELECT count(*)::int n FROM scout.doanh_nghiep'), await n_('SELECT count(*)::int n FROM scout.co_so')];
  await moLaiLuot(d.worker, X, { mucTieu: { so: 12 }, cfg: cfgScout, bay: luc, luc });
  const l = (await d.admin.query('SELECT trang_thai, ly_do_dung, muc_tieu_so FROM scout.luot_tim WHERE id = $1', [X])).rows[0];
  assert.deepEqual(l, { trang_thai: 'Đang chạy', ly_do_dung: null, muc_tieu_so: 12 });
  await assert.rejects(moLaiLuot(d.worker, Z, { mucTieu: { so: 12 }, cfg: cfgScout, bay: luc, luc }), /chỉ mở lại được lượt Chốt sớm/);
  const quet = []; const mo0 = tr.s.mo;
  await lat(c, X, new Date(luc.getTime() + 60_000), tr, quet);
  assert.ok(tr.s.mo > mo0, 'sau lệnh mở lại thành công việc Maps được phép');
  assert.equal(quet.length, 5); assert.ok(quet.every((id) => !daQuet.includes(id)), 'không truy vấn lại ô đã quét');
  assert.equal(await n_('SELECT count(*)::int n FROM scout.ho_so_soi'), truoc[0]); assert.equal(await n_('SELECT count(*)::int n FROM scout.doanh_nghiep'), truoc[1]);
  assert.equal(await n_('SELECT count(*)::int n FROM scout.co_so'), truoc[2]);
  assert.equal(await n_('SELECT count(*)::int n FROM (SELECT ma_dia_diem_maps FROM scout.co_so GROUP BY 1 HAVING count(*) > 1) t'), 0);
}));

// ---------- dữ liệu lượt 1 (AC-287, AC-295) ----------
const KW = ['nhà hàng', 'quán cà phê', 'tiệm bánh', 'trung tâm tiệc cưới', 'suất ăn công nghiệp'];
const SO_LIEU = { 'nhà hàng': [122, 77, 72], 'quán cà phê': [121, 44, 40], 'tiệm bánh': [120, 67, 58], 'trung tâm tiệc cưới': [120, 27, 16] };
async function dungLuot1(c) {
  const { d, mo, dn, coSo } = c;
  assert.equal(PHAN_KHUC.length, 4);
  const [pNH, pCF, pTB, pKhac] = PHAN_KHUC;
  const pk = [pNH, pCF, pTB, pKhac, pKhac];
  const luotId = await mo(null, 0); await xoaO(d, luotId);
  for (const [i, kw] of KW.entries()) {
    for (let g = 1; g <= 13; g++) await d.admin.query(`INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc) VALUES ($1,$2,$3,0,10.77,10.78,106.68,106.69,15,$4)`, [luotId, kw, `r${g}c0`, pk[i]]);
    if (SO_LIEU[kw]) {
      const [kq, kh, moi_] = SO_LIEU[kw];
      const { rows: [o] } = await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'da_chia', quet_luc = now(), so_ket_qua = $3, so_trong_khu = $4, so_moi_ca_luot = $5 WHERE luot_id = $1 AND tu_khoa = $2 AND o_ma = 'r1c0' RETURNING id`, [luotId, kw, kq, kh, moi_]);
      for (let q = 0; q < 4; q++) await d.admin.query(`INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, cha_id, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc) VALUES ($1,$2,$3,1,$4,10.77,10.78,106.68,106.69,16,$5)`, [luotId, kw, `r1c0.${q}`, o.id, pk[i]]);
    }
  }
  const cao = [[pNH, 32.5], [pNH, 25], [pCF, 25], ...Array(4).fill([pTB, 25])];
  const thap = [...Array(102).fill(20), 17.5, ...Array(3).fill(12.5), ...Array(14).fill(5)];
  const soThap = { [pNH]: 58, [pCF]: 25, [pTB]: 36, [pKhac]: 1 };
  let k = 0; const ids = [];
  for (const [p, x] of cao) ids.push(await dn(luotId, x, { phanKhuc: p }));
  for (const [p, n] of Object.entries(soThap)) for (let i = 0; i < n; i++) ids.push(await dn(luotId, thap[k++], { phanKhuc: p }));
  assert.equal(k, 120);
  for (let i = 0; i < 37; i++) await dn(luotId, 'khong-nhan'); await dn(luotId, 'thieu');
  for (let i = 0; i < 6; i++) await d.admin.query(`INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, doanh_nghiep_id, tim_xong_luc, chi_tiet_luc) VALUES ($1,'Cơ sở phụ','co so phu','https://www.google.com/maps/place/z',10.77,106.68,'fnb','q3-hcm',$2,$3,now(),now())`, [`0xp${++dem}`, luotId, ids[i]]);
  for (let i = 0; i < 15; i++) await coSo(luotId, { sdt: null });
  for (let i = 0; i < 20; i++) {
    const { rows: [cs] } = await d.admin.query(`INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, trang_thai, ly_do_loai) VALUES ($1,'Loại','loai','https://www.google.com/maps/place/z',10.77,106.68,'fnb','q3-hcm',$2,'Đã loại','ngoài ngành') RETURNING id`, [`0xl${++dem}`, luotId]);
    await d.admin.query(`INSERT INTO scout.co_so_luot (luot_id, co_so_id, la_moi) VALUES ($1,$2,true)`, [luotId, cs.id]);
  }
  const homQua = new Date(Date.parse(`${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())}T09:00:00+07:00`) - 24 * GIO);
  const m = (p) => new Date(homQua.getTime() + p * 60_000);
  const lanChay = (agent, bd, kt) => d.admin.query(`INSERT INTO scout.lan_chay (luot_id, agent, bat_dau_luc, ket_thuc_luc) VALUES ($1,$2,$3,$4)`, [luotId, agent, bd, kt]);
  await lanChay('tim', m(0), m(15)); await lanChay('tim', m(60), m(90)); await lanChay('soi', m(120), m(122.2)); await lanChay('soi', m(180), m(191.2)); await lanChay('soi', m(240), null); await lanChay('soi', m(300), null);
  for (let i = 0; i < 171; i++) await ghiNhatKy(d.worker, { luotId, agent: 'tim', loai: 'mo_chi_tiet', noiDung: `cơ sở ${i}`, luc: i < 86 ? m(1 + i * 0.15) : m(61 + (i - 86) * 0.3) });
  assert.equal((await chotLuot(d.worker, luotId, { nenTang: nen })).chotSom, true);
  return luotId;
}
const unescapeHtml = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('AC-287 + AC-295: số thật lượt 1 (65 gốc + 16 con, 4 gốc đã quét, 77 chưa quét, 15 cơ sở chưa mở, 127 chấm) — `xem`, báo cáo, lô đẩy cùng nhãn "đã chốt sớm, chưa quét hết", cùng khối tình trạng quét; chuỗi cấm theo hai phạm vi; lượt chưa chạy ghi "chưa chạy / chưa có / chưa đủ dữ liệu để ước lượng"', opt, () => moi(async (c) => {
  const { d, mo } = c;
  const luotId = await dungLuot1(c);
  const bay = new Date();
  const du = await layBangScout(d.worker, luotId, { cfg: cfgScout, bay });
  assert.equal(du.nhan, 'đã chốt sớm, chưa quét hết'); assert.equal(du.bang.length, 127);
  const xem = vanBanXem(du, luotId, du.bang.length, []);
  const html = dungBaoCao(du);
  const lo = await dungLo(d.worker, luotId, { khoaDinhDanh: 'a'.repeat(32) });
  assert.match(xem, /Chốt sớm/); assert.ok(html.includes('đã chốt sớm, chưa quét hết')); assert.ok(xem.includes('đã chốt sớm, chưa quét hết'));
  assert.equal(lo.luot.trang_thai_luot, 'Chốt sớm'); assert.equal(lo.luot.ly_do_dung, 'chu_chot');
  for (const v of [xem, unescapeHtml(html)]) {
    assert.match(v, /chủ chốt lúc/); assert.match(v, /77 ô chưa quét/); assert.match(v, /15 cơ sở/); assert.match(v, /bậc A 0, B 15, C 0/);
    assert.match(v, /không phải số của cả ngành \/ cả khu vực/i);
    for (const cam of ['đã quét hết', 'đang chạy, chưa đầy đủ', 'Dừng theo lợi suất']) assert.ok(!v.includes(cam), `cấm (b): ${cam}`);
  }
  // bản xuất: CSV của `xem --csv` mang cùng nhãn ở mọi dòng; lô đẩy mang trạng thái "Chốt sớm" + lý do (web tự dựng nhãn); cùng phạm vi chuỗi cấm (b)
  const csv = taoCsv(du.bang.map((b) => dongPhang(b, false, du.nhan)));
  assert.equal(csv.split('\n').filter(Boolean).length, 128, 'tiêu đề + 127 dòng');
  assert.equal(csv.split('đã chốt sớm, chưa quét hết').length - 1, 127, 'mọi dòng CSV mang đúng nhãn của bảng');
  for (const cam of ['đã quét hết', 'đang chạy, chưa đầy đủ', 'Dừng theo lợi suất']) { assert.ok(!csv.includes(cam), `CSV cấm: ${cam}`); assert.ok(!JSON.stringify(lo).includes(cam), `lô cấm: ${cam}`); }
  assert.equal(lo.dong.filter((x) => x.loai_dong === 'da_cham').length, 127);
  const phanTrangThai = xem.slice(0, xem.indexOf('TÌNH TRẠNG QUÉT:'));
  assert.doesNotMatch(phanTrangThai, /Hoàn tất|đầy đủ|lợi suất|quét xong/);
  assert.doesNotMatch(phanTrangThai.replaceAll('chưa quét hết', ''), /quét hết/);
  assert.equal(du.tinhTrangQuet.phanBo.oChuaQuet, 77); assert.equal(du.tinhTrangQuet.phanBo.oLoi, 0); assert.deepEqual(du.tinhTrangQuet.phanBo.coSoChuaMo, { A: 0, B: 15, C: 0 });
  // AC-295: khối
  const khoi = dongTinhTrangQuet(du.tinhTrangQuet);
  const chu = khoi.join('\n');
  assert.match(chu, /4 trên 81 ô \(65 gốc, 16 con\) — 4,9 %.*tổng số ô tăng khi ô bão hoà bị chia/);
  assert.doesNotMatch(chu + xem + html, /Ô quét LỖI|ô bỏ qua vì hết lợi suất|· ô lỗi/);
  assert.equal(du.tinhTrangQuet.o.boQuaLoiSuat, 0); assert.equal(lo.luot.phan_phu.tinhTrangQuet.o.boQuaLoiSuat, 0); assert.equal(lo.luot.phan_phu.tinhTrangQuet.o.loi, 0);
  assert.match(chu, /Lần chạy: 6 \(2 quét, 4 soi\), 2 lần không ghi được lúc kết thúc · thời gian chạy thực tế 58,4 phút/);
  assert.match(chu, /Tốc độ mở chi tiết: 3,8 cơ sở mỗi phút/);
  assert.match(chu, /0 trên 400 chi tiết hôm nay; 0 trên 30 truy vấn trong giờ qua/);
  assert.match(chu, /Từ khoá "nhà hàng": 1 ô đã quét, 122 kết quả trên thẻ, 77 cơ sở trong khu vực, 72 cơ sở mới/);
  assert.match(chu, /Từ khoá "quán cà phê": 1 ô đã quét, 121 kết quả trên thẻ, 44 cơ sở trong khu vực, 40 cơ sở mới/);
  assert.match(chu, /Từ khoá "tiệm bánh": 1 ô đã quét, 120 kết quả trên thẻ, 67 cơ sở trong khu vực, 58 cơ sở mới/);
  assert.match(chu, /Từ khoá "trung tâm tiệc cưới": 1 ô đã quét, 120 kết quả trên thẻ, 27 cơ sở trong khu vực, 16 cơ sở mới/);
  assert.match(chu, /Từ khoá "suất ăn công nghiệp": chưa quét/);
  assert.match(chu, /chưa ghi từ khoá/);
  const [pNH, pCF, pTB, pKhac] = PHAN_KHUC;
  assert.match(chu, new RegExp(`Phân khúc ${pNH}:.*đã chấm 60, từ ngưỡng điểm 2`)); assert.match(chu, new RegExp(`Phân khúc ${pCF}:.*đã chấm 26, từ ngưỡng điểm 1`));
  assert.match(chu, new RegExp(`Phân khúc ${pTB}:.*đã chấm 40, từ ngưỡng điểm 4`)); assert.match(chu, new RegExp(`Phân khúc ${pKhac}:.*đã chấm 1, từ ngưỡng điểm 0`));
  assert.match(chu, /khoảng 9,0 ngày.*ước lượng/); assert.match(chu, /không đặt mục tiêu kết quả/);
  assert.doesNotMatch(chu, /DN \d+|https?:|@|\+84|Quán |Loại/);
  // cùng một khối ở ba nơi
  const html2 = unescapeHtml(html);
  for (const dong of khoi) assert.ok(html2.includes(dong), `báo cáo thiếu dòng: ${dong}`);
  for (const dong of khoi) assert.ok(xem.includes(dong));
  assert.equal(JSON.stringify(lo.luot.phan_phu.tinhTrangQuet), JSON.stringify(du.tinhTrangQuet));
  assert.doesNotMatch(JSON.stringify(lo.luot.phan_phu), /0900|https?:\/\//);
  // lượt chưa chạy lần nào
  const moiLuot = await mo(null);
  const t2 = dongTinhTrangQuet((await layBangScout(d.worker, moiLuot, { cfg: cfgScout, bay })).tinhTrangQuet).join('\n');
  assert.match(t2, /Lần chạy: chưa chạy/); assert.match(t2, /Tốc độ mở chi tiết: chưa có/); assert.match(t2, /chưa đủ dữ liệu để ước lượng/);
  assert.doesNotMatch(t2, /Tốc độ mở chi tiết: 0/);
}));

test('AC-289: vòng nền xen kẽ tim, soi ×3 tới khi đủ mục tiêu → Chốt sớm, không lát quét nào sau đó; hai vòng cùng lúc thì vòng sau thoát không gọi lát nào', opt, () => moi(async ({ d, n_, mo, dn, cham }) => {
  const luotId = await mo({ so: 2, diem: 25 }, 3);
  const [a, b] = [await dn(luotId, null), await dn(luotId, null)];
  const thuTu = [];
  const tim = async () => { thuTu.push('tim'); return { lyDoDung: 'x', maLyDo: 'het_gio', oDaQuet: 1, coSoDaXuLy: 0, oLoi: 0, coSoLoi: 0 }; };
  const soi = async () => { thuTu.push('soi'); const n = thuTu.filter((x) => x === 'soi').length; if (n === 1) await cham(luotId, a, 30); if (n === 3) await cham(luotId, b, 30); return { lyDoDung: 'x', maLyDo: 'het_viec', soiXong: 1, loi: 0 }; };
  const giu = await d.worker.connect();
  await giu.query(`SELECT pg_advisory_lock(hashtext('scout.chay.nen'))`);
  const song = await chayNen(d.worker, { luotId, moi: { cfg: cfgT(), chayTim: tim, chaySoi: soi } });
  assert.match(song.lyDoThoat, /khoá chạy đã có/); assert.equal(thuTu.length, 0);
  await giu.query(`SELECT pg_advisory_unlock(hashtext('scout.chay.nen'))`); giu.release();
  const kq = await chayNen(d.worker, { luotId, moi: { cfg: cfgT(), chayTim: tim, chaySoi: soi } });
  assert.deepEqual(thuTu, ['tim', 'soi', 'tim', 'soi', 'tim', 'soi']);
  assert.match(kq.lyDoThoat, /Chốt sớm/);
  assert.deepEqual((await d.admin.query('SELECT trang_thai, ly_do_dung FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0], { trang_thai: 'Chốt sớm', ly_do_dung: 'du_muc_tieu' });
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'du_muc_tieu'`, [luotId]), 1);
}));

test('AC-290 ca P: bị chặn ở lát quét thứ hai → lượt Bị chặn, vòng thoát ngay sau lát đó; bật lại sau 1 giờ và 25 giờ vẫn thoát, không mở trình duyệt, lượt vẫn Bị chặn', opt, () => moi(async ({ d, mo, trinhDuyet }) => {
  const P = await mo(null, 3);
  const thuTu = [];
  const tim = async () => { thuTu.push('tim'); if (thuTu.filter((x) => x === 'tim').length === 2) { await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = now(), ly_do_chan = 'thử' WHERE id = $1`, [P]); return { maLyDo: 'bi_chan', lyDoDung: 'BỊ CHẶN', oDaQuet: 0, coSoDaXuLy: 0, oLoi: 0, coSoLoi: 0 }; } return { maLyDo: 'het_gio', lyDoDung: 'x', oDaQuet: 1, coSoDaXuLy: 0, oLoi: 0, coSoLoi: 0 }; };
  const soi = async () => { thuTu.push('soi'); return { maLyDo: 'het_viec', lyDoDung: 'x', soiXong: 0, loi: 0 }; };
  const kq = await chayNen(d.worker, { luotId: P, moi: { cfg: cfgT(), chayTim: tim, chaySoi: soi } });
  assert.deepEqual(thuTu, ['tim', 'soi', 'tim']); assert.match(kq.lyDoThoat, /Google chặn/);
  const tr = trinhDuyet();
  for (const h of [1, 25]) for (const id of [P, null]) {
    const k = await chayNen(d.worker, { luotId: id, moi: { cfg: cfgT(), dongHo: () => Date.now() + h * GIO, ngu: async () => {}, tim: { moTrinhDuyet: tr.moTrinhDuyet } } });
    assert.equal(k.soLat, 0, `bật lại sau ${h} giờ`);
  }
  assert.equal(tr.s.mo, 0);
  assert.equal((await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [P])).rows[0].trang_thai, 'Bị chặn');
}));

test('AC-290 ca Q: dừng khẩn bật giữa lát soi thứ nhất → vòng thoát, không lát nào sau đó; bật lại khi còn dừng khẩn thì thoát ngay, không mở trình duyệt', opt, () => moi(async ({ d, mo, trinhDuyet }) => {
  const Q = await mo(null, 3); const tr = trinhDuyet(); const thuTuQ = [];
  const timQ = async () => { thuTuQ.push('tim'); return { maLyDo: 'het_gio', lyDoDung: 'x', oDaQuet: 1, coSoDaXuLy: 0, oLoi: 0, coSoLoi: 0 }; };
  const soiQ = async () => { thuTuQ.push('soi'); await datDungKhan(d.worker, true); throw new DungKhanError(); };
  const kq2 = await chayNen(d.worker, { luotId: Q, moi: { cfg: cfgT(), chayTim: timQ, chaySoi: soiQ } });
  assert.deepEqual(thuTuQ, ['tim', 'soi']); assert.match(kq2.lyDoThoat, /dừng khẩn/);
  const kq3 = await chayNen(d.worker, { luotId: Q, moi: { cfg: cfgT(), tim: { moTrinhDuyet: tr.moTrinhDuyet } } });
  assert.match(kq3.lyDoThoat, /dừng khẩn/); assert.equal(kq3.soLat, 0); assert.equal(tr.s.mo, 0);
  await datDungKhan(d.worker, false);
}));

const hoiGio = async (d) => (await d.admin.query(`SELECT loai, tao_luc, (tao_luc AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS ngay, extract(hour FROM tao_luc AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS gio, noi_dung FROM scout.nhat_ky WHERE loai IN ('truy_van', 'mo_chi_tiet') ORDER BY tao_luc, id`)).rows;
for (const [batDau, nhan] of [['20:50:00', 'Given của spec 20:50'], ['20:59:50', 'qua 21:00 giữa lát']]) test(`AC-291 + P-73 (${nhan}): chạy từ ${batDau}, khung 08:00–21:00, trần 5 chi tiết/ngày, 8 cơ sở: không việc Maps nào 21:00–08:00, mỗi ngày ≤ 5, tắt giữa lát rồi bật lại không mở cơ sở lần hai, lượt Hoàn tất; Chrome đóng suốt các quãng chờ; ba lát lỗi liên tiếp → "lỗi liên tiếp"`, opt, () => moi(async ({ d, n_, mo, coSo, trinhDuyet }) => {
  const luotId = await mo(null, 0);
  for (let i = 0; i < 8; i++) await coSo(luotId, { web: `https://quan-${++dem}.test`, sdt: true });
  let t = Date.parse(`2026-12-15T${batDau}+07:00`);
  const cfg = cfgT({ gio_chay: { tu: '08:00', den: '21:00' }, maps: { tran_chi_tiet_moi_ngay: 5 } });
  const tr = trinhDuyet(); const cho = []; let dung = 0;
  const xuLyCoSo = async (c, cs) => {
    await ghiNhatKy(c.pool, { luotId, agent: 'tim', loai: 'mo_chi_tiet', noiDung: `cơ sở ${cs.id}`, luc: new Date(t) });
    await d.admin.query(`UPDATE scout.co_so SET trang_thai = 'Đã loại', ly_do_loai = 'ngoài ngành', tim_xong_luc = now(), chi_tiet_luc = now() WHERE id = $1`, [cs.id]);
    if (!dung && (await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'mo_chi_tiet' AND tao_luc > $1`, [new Date(Date.parse('2026-12-16T08:00:00+07:00'))])) === 2) { dung = 1; await datDungKhan(d.worker, true); } // "tắt tiến trình" giữa lát quét của ngày thứ hai
  };
  const soi = async () => ({ maLyDo: 'het_viec', lyDoDung: 'x', soiXong: 0, loi: 0 });
  const moiNen = { cfg, dongHo: () => t, ngu: async (ms) => { cho.push({ ms, moTrinhDuyet: tr.s.mo - tr.s.dong }); t += ms; }, chaySoi: soi, tim: { cfg, dongHo: () => t, ngu: async (ms) => { t += ms; }, moTrinhDuyet: tr.moTrinhDuyet, xuLyCoSo } };
  const k1 = await chayNen(d.worker, { luotId, moi: moiNen });
  assert.match(k1.lyDoThoat, /dừng khẩn/);
  assert.ok(cho.some((x) => x.ms >= 3 * GIO) || cho.length > 20, 'có quãng chờ dài (qua 21:00, qua trần ngày)');
  await datDungKhan(d.worker, false);
  const k2 = await chayNen(d.worker, { luotId, moi: moiNen });
  assert.match(k2.lyDoThoat, /Hoàn tất/);
  assert.ok(cho.every((x) => x.moTrinhDuyet === 0), 'Chrome Maps đóng trong mọi quãng chờ (P-73)');
  assert.equal(tr.s.mo, tr.s.dong);
  const ev = await hoiGio(d);
  assert.equal(ev.length, 8); assert.ok(ev.every((e) => e.gio >= 8 && e.gio < 21), `không việc Maps nào từ 21:00 tới 08:00: ${ev.map((e) => e.gio)}`);
  const theoNgay = new Map(); for (const e of ev) theoNgay.set(String(e.ngay), (theoNgay.get(String(e.ngay)) ?? 0) + 1);
  assert.ok([...theoNgay.values()].every((n) => n <= 5) && theoNgay.size >= 2, `mỗi ngày ≤ 5: ${[...theoNgay]}`);
  if (batDau === '20:50:00') { const ng = [...theoNgay.values()]; assert.equal(ng.length, 2); assert.equal(ng[1], 8 - ng[0], 'số mở ngày 2 = 8 − số mở ngày 1'); assert.equal(ng[0], 5); }
  assert.equal(new Set(ev.map((e) => e.noi_dung)).size, 8, 'không cơ sở nào mở chi tiết hai lần');
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.luot_tim WHERE id = $1 AND trang_thai = 'Hoàn tất'`, [luotId]), 1);
  assert.equal(await n_('SELECT count(*)::int n FROM (SELECT khoa FROM scout.doanh_nghiep GROUP BY 1 HAVING count(*) > 1) t'), 0);
  // kịch bản lỗi
  const L = await mo(null, 3); let goi = 0;
  const kl = await chayNen(d.worker, { luotId: L, moi: { cfg: cfgT(), chayTim: async () => { goi++; throw new Error('hỏng giả'); }, chaySoi: soi } });
  assert.match(kl.lyDoThoat, /lỗi liên tiếp/); assert.equal(goi, cfgScout.chay_nen.lat_loi_lien_tiep_toi_da);
}));

test('AC-291 (tắt tiến trình THẬT): tiến trình con chạy chayNen bị SIGKILL giữa lát → khoá advisory được nhả, lan_chay dở không tính vào thời gian chạy, bật lại (tiến trình con mới) không mở lại cơ sở đã xong, lượt Hoàn tất', opt, () => moi(async ({ d, n_, mo, coSo }) => {
  const { spawn } = await import('node:child_process');
  const luotId = await mo(null, 0);
  for (let i = 0; i < 8; i++) await coSo(luotId, { web: `https://quan-k${++dem}.test`, sdt: true });
  const thu = mkdtempSync(join(tmpdir(), 'scout-kill-')); const envFile = join(thu, '.env'); writeFileSync(envFile, '', { mode: 0o600 });
  const U = new URL(process.env.SCOUT_TEST_DATABASE_URL);
  const env = { PATH: process.env.PATH, HOME: thu, SCOUT_ENV_FILE: envFile, SCOUT_DB_HOST: U.hostname, SCOUT_DB_PORT: U.port, SCOUT_DB_NAME: (await d.admin.query('SELECT current_database() AS n')).rows[0].n, SCOUT_DB_WORKER_PASSWORD: d.matKhauWorker, SCOUT_HMAC_KEY: 'khoa-thu-kill-0123456789abcdef' };
  const con = fileURLToPath(new URL('./_chay-nen-con.mjs', import.meta.url));
  const goc = fileURLToPath(new URL('../..', import.meta.url));
  const p = spawn(process.execPath, [con, 'treo', String(luotId), '3'], { env, cwd: goc });
  let ra = ''; p.stdout.on('data', (b) => { ra += b; }); p.stderr.on('data', (b) => { ra += b; });
  await new Promise((xong, loi) => { const h = setInterval(() => { if (ra.includes('SAN-SANG')) { clearInterval(h); xong(); } }, 50); p.on('exit', () => { clearInterval(h); if (!ra.includes('SAN-SANG')) loi(new Error(`tiến trình con thoát sớm: ${ra}`)); }); setTimeout(() => loi(new Error(`quá hạn: ${ra}`)), 30_000); });
  const thoat = new Promise((r) => p.on('exit', (ma, tin) => r(tin)));
  p.kill('SIGKILL');
  assert.equal(await thoat, 'SIGKILL');
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'mo_chi_tiet' AND luot_id = $1`, [luotId]), 3);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.lan_chay WHERE luot_id = $1 AND ket_thuc_luc IS NULL`, [luotId]), 1, 'lần chạy dở còn mở (không ghi được lúc kết thúc)');
  // khoá advisory đã nhả (phiên DB của tiến trình bị giết đã đóng): lấy được cả hai khoá
  for (let i = 0; i < 40; i++) { const { rows: [k] } = await d.admin.query(`SELECT pg_try_advisory_lock(hashtext('scout.chay.nen')) AS a, pg_try_advisory_lock(hashtext('scout.chay.tim')) AS b`); if (k.a && k.b) { await d.admin.query(`SELECT pg_advisory_unlock_all()`); break; } await new Promise((r) => setTimeout(r, 100)); if (i === 39) assert.fail('khoá advisory chưa được nhả'); }
  const tt = await layBangScout(d.worker, luotId, { cfg: cfgScout });
  assert.equal(tt.tinhTrangQuet.lanChay.khongKetThuc, 1);
  assert.equal(tt.tinhTrangQuet.lanChay.thucTePhut, 0, 'lần chạy dở KHÔNG cộng vào thời gian chạy thực tế');
  const c2 = spawn(process.execPath, [con, 'het', String(luotId)], { env, cwd: goc }); let ra2 = ''; c2.stdout.on('data', (b) => { ra2 += b; }); c2.stderr.on('data', (b) => { ra2 += b; });
  await new Promise((r) => c2.on('exit', r));
  assert.match(ra2, /THOAT: .*Hoàn tất/, ra2);
  const ev = (await d.admin.query(`SELECT noi_dung FROM scout.nhat_ky WHERE loai = 'mo_chi_tiet' AND luot_id = $1`, [luotId])).rows.map((r) => r.noi_dung);
  assert.equal(ev.length, 8); assert.equal(new Set(ev).size, 8, 'không cơ sở nào mở lần hai sau khi bật lại');
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.luot_tim WHERE id = $1 AND trang_thai = 'Hoàn tất'`, [luotId]), 1);
}));

test('P-75 (ca verifier): tiep của lượt A gõ TRONG 24 giờ sau khi lượt B bị chặn bị từ chối (không đổi trạng thái, không nhật ký tiep); mốc + 2h, + 23,5h từ chối, + 24,5h nhận; lệnh tiep gõ sớm không tính là lệnh cho chạy ở cổng (ii)', opt, () => moi(async ({ d, n_, mo }) => {
  const T0 = new Date(Date.now() - 600_000); const at = (h) => new Date(T0.getTime() + h * GIO);
  const A = await mo(null, 3); const B = await mo(null, 3); const C = await mo(null, 3);
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = $2, ly_do_chan = 'thử' WHERE id = $1`, [B, T0]);
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = $2, ly_do_chan = 'thử' WHERE id = $1`, [A, new Date(T0.getTime() - 40 * GIO)]);
  for (const h of [2, 23.5]) await assert.rejects(tiepLuot(d.worker, A, cfgScout, { bay: at(h), luc: at(h) }), /TỪ CHỐI/);
  assert.equal((await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [A])).rows[0].trang_thai, 'Bị chặn');
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'tiep'`), 0);
  const { congBiChan } = await import('../../src/tim/cong-bi-chan.mjs');
  assert.equal((await congBiChan(d.worker, cfgScout, at(24.5))).phan, 'ii', 'cổng KHÔNG tự mở ở mốc + 24,5 giờ');
  await tiepLuot(d.worker, A, cfgScout, { bay: at(24.5), luc: at(24.5) });
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'tiep'`), 1);
  assert.equal((await congBiChan(d.worker, cfgScout, at(24.6))).dong, false, 'sau lệnh tiep hợp lệ cổng mở');
  void C;
}));

test('P-77 + AC-278: xoá theo yêu cầu (đường xoa-lien-he theo cơ sở) đưa cờ co_sdt_the về NULL; lô đẩy lên trang không mang số của thẻ', opt, () => moi(async ({ d, mo }) => {
  const luotId = await mo(null, 0);
  const ctx = { cfgNganh: cfgFnb, cfgKhuVuc, nganh: 'fnb', khuVuc: 'q3-hcm', tuKhoa: 'nhà hàng', phanKhuc: 'nha-hang' };
  const { luuTheDanhSach } = await import('../../src/tim/luu.mjs');
  await luuTheDanhSach(d.worker, luotId, { ma: `0xx${++dem}:0xx`, lat: 10.7731981, lng: 106.6887174, link: 'https://www.google.com/maps/place/x', ten: 'Quán xoá', diemSao: 4, soDanhGia: 3, loaiHinh: 'Nhà hàng', sdtThe: '0900 000 009', web: null }, ctx);
  const cs = (await d.admin.query(`SELECT id, co_sdt_the FROM scout.co_so WHERE ten = 'Quán xoá'`)).rows[0];
  assert.equal(cs.co_sdt_the, true);
  const lo = await dungLo(d.worker, luotId, { khoaDinhDanh: 'b'.repeat(32) });
  assert.doesNotMatch(JSON.stringify(lo), /0900\s?000\s?009|900000009/);
  await xoaLienHeTheoCoSo(d.worker, Number(cs.id), { khoaHmac: 'khoa-thu-xoa-0123456789abcdef' });
  assert.equal((await d.admin.query('SELECT co_sdt_the FROM scout.co_so WHERE id = $1', [cs.id])).rows[0].co_sdt_the, null);
}));

test('R144 (đơn vị): thiếu migration → câu đúng "DB chưa áp migration NNNN — chạy scout db migrate" (số của migration cũ nhất còn thiếu); DB có migration lạ → "DB mới hơn bản mã — cập nhật mã"; đủ → qua', opt, () => moi(async ({ d }) => {
  await kiemDaApMigration(d.worker);
  await d.admin.query(`INSERT INTO public.scout_migrations (ten) VALUES ('9999_tuong_lai')`);
  await assert.rejects(kiemDaApMigration(d.worker), /^Error: DB mới hơn bản mã — cập nhật mã$/);
  await d.admin.query(`DELETE FROM public.scout_migrations WHERE ten IN ('9999_tuong_lai', '0005_x')`);
  const ten = (await d.admin.query(`SELECT ten FROM public.scout_migrations WHERE ten LIKE '0004%'`)).rows[0].ten;
  await d.admin.query('DELETE FROM public.scout_migrations WHERE ten = $1', [ten]);
  await assert.rejects(kiemDaApMigration(d.worker), /^Error: DB chưa áp migration 0004 — chạy scout db migrate$/);
}));

test('R144 (ca 0010 + 0011 cùng thiếu): worker không đọc được sổ → câu báo KHÔNG khẳng định sai số: thiếu cả 0010 thì "0010 hoặc cũ hơn", chỉ thiếu 0011 thì đúng "0011"', opt, async () => {
  const d = await taoDbTam();
  try {
    await migrateLui(d.admin, { soBuoc: 1 });
    await assert.rejects(kiemDaApMigration(d.worker), /^Error: DB chưa áp migration 0011 — chạy scout db migrate$/);
    await migrateLui(d.admin, { soBuoc: 1 });
    await assert.rejects(kiemDaApMigration(d.worker), /^Error: DB chưa áp migration 0010 hoặc cũ hơn — chạy scout db migrate$/);
    await migrateLen(d.admin, { matKhauWorker: d.matKhauWorker });
    await kiemDaApMigration(d.worker);
  } finally { await d.bo(); }
});

test('AC-297: DB chưa áp 0011 — tiep, chay nen, chay tim, luot chot, luot mo, xem, bao-cao, day-trang <lượt>, day-trang <lượt> --thu, day-trang --thu-hoi --thu đều thoát khác 0 với đúng câu, không đổi dòng / nhật ký nào; dung-khan (bat, xem, tat) và db migrate chạy được; sau đó tiep (qua CLI) nhận', opt, async () => {
  const d = await taoDbTam();
  try {
    const sao = async () => ({ luot: (await d.admin.query('SELECT id, trang_thai, ly_do_dung FROM scout.luot_tim ORDER BY id')).rows, nk: (await d.admin.query('SELECT count(*)::int n FROM scout.nhat_ky')).rows[0].n });
    const mkMoLuot = async (khu) => (await moLuot(d.worker, { nganh: 'fnb', khuVuc: khu, cfgNganh: cfgFnb, cfgKhuVuc, cfgScout })).luotId;
    const X = await mkMoLuot('kv-297a'); const W = await mkMoLuot('kv-297b');
    await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = now() - interval '30 hours', ly_do_chan = 'thử' WHERE id = $1`, [X]);
    await migrateLui(d.admin, { soBuoc: 1 }); // DB dừng ở 0010
    await d.admin.query('UPDATE scout.cau_hinh_chay SET dung_khan = true WHERE id = 1'); // chốt an toàn: lỡ phép kiểm hỏng thì lệnh chạy việc cũng dừng ở công tắc, không mở Chrome
    const thu = mkdtempSync(join(tmpdir(), 'scout-297-'));
    const envFile = join(thu, '.env'); writeFileSync(envFile, '', { mode: 0o600 });
    const env = { PATH: process.env.PATH, HOME: thu, SCOUT_ENV_FILE: envFile, SCOUT_DB_HOST: new URL(process.env.SCOUT_TEST_DATABASE_URL).hostname, SCOUT_DB_PORT: new URL(process.env.SCOUT_TEST_DATABASE_URL).port, SCOUT_DB_NAME: d.ten,
      SCOUT_DB_WORKER_PASSWORD: d.matKhauWorker, SCOUT_DB_ADMIN_USER: decodeURIComponent(new URL(process.env.SCOUT_TEST_DATABASE_URL).username), SCOUT_DB_ADMIN_PASSWORD: decodeURIComponent(new URL(process.env.SCOUT_TEST_DATABASE_URL).password), SCOUT_HMAC_KEY: 'khoa-thu-297-0123456789abcdef' };
    const goc = fileURLToPath(new URL('../..', import.meta.url));
    const chay = (...a) => spawnSync(process.execPath, ['src/cli/scout.mjs', ...a], { env, cwd: goc, encoding: 'utf8', timeout: 60_000 });
    const truoc = await sao();
    const bi = [['tiep', String(X)], ['chay', 'nen'], ['chay', 'tim'], ['luot', 'chot', String(W)], ['luot', 'mo', '--nganh', 'fnb', '--khu-vuc', 'q3-hcm'], ['xem', String(W)], ['bao-cao', String(W)], ['day-trang', String(W)], ['day-trang', String(W), '--thu'], ['day-trang', '--thu-hoi', '--thu']];
    for (const lenh of bi) {
      const r = chay(...lenh);
      assert.notEqual(r.status, 0, `${lenh.join(' ')}: ${r.stdout}${r.stderr}`);
      assert.ok((r.stdout + r.stderr).includes('DB chưa áp migration 0011 — chạy scout db migrate'), `${lenh.join(' ')}: ${r.stdout}${r.stderr}`);
    }
    assert.deepEqual(await sao(), truoc, 'không đổi lượt, không nhật ký nào');
    for (const lenh of [['dung-khan', 'bat'], ['dung-khan', 'xem'], ['dung-khan', 'tat']]) { const r = chay(...lenh); assert.equal(r.status, 0, `${lenh.join(' ')}: ${r.stdout}${r.stderr}`); }
    assert.equal((await d.admin.query('SELECT dung_khan FROM scout.cau_hinh_chay WHERE id = 1')).rows[0].dung_khan, false);
    await d.admin.query('UPDATE scout.cau_hinh_chay SET dung_khan = true WHERE id = 1');
    const mg = chay('db', 'migrate'); assert.equal(mg.status, 0, mg.stdout + mg.stderr);
    assert.equal((await d.admin.query(`SELECT count(*)::int n FROM public.scout_migrations WHERE ten LIKE '0011%'`)).rows[0].n, 1);
    // `day-trang --mau --thu` (lô mẫu, không đọc DB scout) KHÔNG bị chặn bởi kiểm migration (và chạy được cả trên DB cũ)
    const mau = chay('day-trang', '--mau', '--thu'); assert.equal(mau.status, 0, mau.stdout + mau.stderr);
    // sau migrate: `tiep X` QUA CLI (tiến trình con) được nhận. Công tắc dừng khẩn còn BẬT nên `chayTim` dừng trước khi mở Chrome.
    const tiep = chay('tiep', String(X));
    assert.ok(!(tiep.stdout + tiep.stderr).includes('DB chưa áp migration'), tiep.stdout + tiep.stderr);
    assert.match(tiep.stdout + tiep.stderr, /dừng khẩn|ngoài khung giờ/);
    assert.equal((await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [X])).rows[0].trang_thai, 'Đang chạy');
    assert.equal((await d.admin.query(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'tiep' AND luot_id = $1`, [X])).rows[0].n, 1);
  } finally { await d.bo(); }
});

// ---------- R119 + AC-295 ca thứ hai: lần nghỉ ngay là một lần chạy quét ----------
const quet = (d, id) => d.admin.query(`SELECT bat_dau_luc, ket_thuc_luc, ly_do_dung FROM scout.lan_chay WHERE luot_id = $1 AND agent = 'tim' ORDER BY id`, [id]).then((r) => r.rows);

test('AC-295 ca 2 (R119): lượt 1 mở lại, chạm trần 30 truy vấn/giờ, không cơ sở chờ → chayTim nghỉ ngay: 0 lần mở trình duyệt, sổ thêm đúng 1 dòng quét có lúc kết thúc + lý do; khối ghi 3 lần quét (1 nghỉ ngay), lý do gần nhất "chạm trần 30 truy vấn/giờ" (không phải lý do lần trước), tốc độ vẫn 3,8', opt, () => moi(async (c) => {
  const { d, trinhDuyet } = c;
  const luotId = await dungLuot1(c);
  await d.admin.query(`UPDATE scout.lan_chay SET ly_do_dung = 'hết thời gian của lần chạy' WHERE luot_id = $1 AND agent = 'tim' AND bat_dau_luc = (SELECT max(bat_dau_luc) FROM scout.lan_chay WHERE luot_id = $1 AND agent = 'tim')`, [luotId]);
  await moLaiLuot(d.worker, luotId, { mucTieu: { so: 500 }, cfg: cfgScout });
  await d.admin.query(`UPDATE scout.co_so SET chi_tiet_luc = now(), tim_xong_luc = now() WHERE luot_dau_tien_id = $1 AND chi_tiet_luc IS NULL`, [luotId]); // không còn cơ sở chờ chi tiết
  for (let i = 0; i < cfgScout.maps.tran_truy_van_moi_gio; i++) await ghiNhatKy(d.worker, { luotId, agent: 'tim', loai: 'truy_van', noiDung: `ô ${i}` });
  const truoc = (await quet(d, luotId)).length; assert.equal(truoc, 2);
  const tr = trinhDuyet();
  const kq = await chayTim(d.worker, { luotId, moi: { cfg: cfgScout, moTrinhDuyet: tr.moTrinhDuyet } });
  assert.equal(kq.maLyDo, 'tran_truy_van_gio'); assert.equal(tr.s.mo, 0, 'không mở trình duyệt');
  const sau = await quet(d, luotId);
  assert.equal(sau.length, 3, 'đúng 1 dòng quét mới');
  assert.ok(sau[2].ket_thuc_luc instanceof Date && sau[2].bat_dau_luc instanceof Date); assert.match(sau[2].ly_do_dung, /chạm trần 30 truy vấn\/giờ/);
  const du = await layBangScout(d.worker, luotId, { cfg: cfgScout, bay: new Date() });
  const chu = dongTinhTrangQuet(du.tinhTrangQuet).join('\n');
  assert.equal(du.tinhTrangQuet.lanChay.tim, 3); assert.equal(du.tinhTrangQuet.lanChay.nghiNgay, 1);
  assert.match(chu, /Lần chạy: 7 \(3 quét, trong đó 1 lần nghỉ ngay, không mở trình duyệt; 4 soi\), 2 lần không ghi được lúc kết thúc/);
  assert.match(chu, /Lý do dừng của lần chạy quét gần nhất: chạm trần 30 truy vấn\/giờ/); assert.doesNotMatch(chu, /gần nhất: hết thời gian/);
  assert.match(chu, /Tốc độ mở chi tiết: 3,8 cơ sở mỗi phút/);
  const xem = vanBanXem(du, luotId, du.bang.length, []);
  assert.ok(xem.includes('1 lần nghỉ ngay'));
  const lo = await dungLo(d.worker, luotId, { khoaDinhDanh: 'c'.repeat(32) });
  assert.equal(lo.luot.phan_phu.tinhTrangQuet.lanChay.nghiNgay, 1);
}));

test('R119: ngoài khung giờ cũng ghi một lần nghỉ ngay; dừng khẩn thì KHÔNG ghi (ném lỗi trước)', opt, () => moi(async ({ d, mo, trinhDuyet }) => {
  const luotId = await mo(null, 0);
  const tr = trinhDuyet();
  const cfg = cfgT({ gio_chay: { tu: '08:00', den: '21:00' } });
  const dongHo = () => Date.parse('2026-12-15T22:00:00+07:00');
  const kq = await chayTim(d.worker, { luotId, moi: { cfg, dongHo, moTrinhDuyet: tr.moTrinhDuyet } });
  assert.equal(kq.maLyDo, 'ngoai_khung_gio'); assert.equal(tr.s.mo, 0);
  const r = await quet(d, luotId); assert.equal(r.length, 1); assert.ok(r[0].ket_thuc_luc); assert.match(r[0].ly_do_dung, /ngoài khung giờ chạy 08:00–21:00/);
  await datDungKhan(d.worker, true);
  await assert.rejects(chayTim(d.worker, { luotId, moi: { cfg, dongHo, moTrinhDuyet: tr.moTrinhDuyet } }), DungKhanError);
  assert.equal((await quet(d, luotId)).length, 1, 'dừng khẩn: không ghi thêm');
  assert.equal(tr.s.mo, 0);
}));

test('R119: vòng chạy nền chờ qua đêm (ngoài khung giờ) chỉ ghi MỘT lần nghỉ ngay cho cả lần chờ, không mỗi bước 300 s một dòng', opt, () => moi(async ({ d, mo, dn, trinhDuyet }) => {
  const luotId = await mo(null, 0);
  await dn(luotId, null); // còn một doanh nghiệp chờ soi: lượt chưa kết thúc
  const tr = trinhDuyet();
  const cfg = cfgT({ gio_chay: { tu: '08:00', den: '21:00' } });
  let t = Date.parse('2026-12-15T22:00:00+07:00'); let buoc = 0;
  const kq = await chayNen(d.worker, { luotId, moi: { cfg, dongHo: () => t, ngu: async (ms) => { buoc++; t += ms; }, chaySoi: async () => ({ lyDoDung: 'không việc', maLyDo: 'khong_viec' }), tim: { cfg, dongHo: () => t, moTrinhDuyet: tr.moTrinhDuyet } } });
  assert.ok(buoc >= 100, `đã thức dậy nhiều lần (${buoc}): ${kq.lyDoThoat}`);
  const nghi = (await quet(d, luotId)).filter((r) => String(r.ly_do_dung).startsWith('nghỉ ngay'));
  assert.equal(nghi.length, 1, `một dòng cho cả lần chờ (${kq.lyDoThoat})`); assert.match(nghi[0].ly_do_dung, /ngoài khung giờ/);
  assert.equal(await d.admin.query(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'chay_nen_cho'`, [luotId]).then((r) => r.rows[0].n), 1);
}));

// T-029: bảng xếp hạng scout (xem / báo cáo / xác nhận hạng A chờ xem lại). Postgres tạm; dữ liệu dựng thẳng vào DB (không mạng, không trình duyệt).
// Số điện thoại / email đều GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { layBangScout, xacNhanHang, hangHieuLuc, NHAN_DANG_CHAY } from '../../src/soi/bang-scout.mjs';
import { dongPhang, taoCsv } from '../../src/cli/lenh-xem.mjs';
import { xuatBaoCao } from '../../src/cli/lenh-bao-cao.mjs';
import { dungBaoCao } from '../../src/cli/bao-cao-html.mjs';

const opt = { skip: BO_QUA };
let d; let dem = 0;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });
const n_ = async (sql, tham = []) => (await d.admin.query(sql, tham)).rows[0].n;

async function luot({ trangThai = 'Hoàn tất', mucTieu = null } = {}) {
  return (await d.admin.query(
    `INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham, muc_tieu_phut, trang_thai, hoan_tat_luc, ngay_mo) VALUES ('fnb','q3-hcm','[]','scout',$1,$2, CASE WHEN $2 = 'Hoàn tất' THEN now() END, current_date - $3::int) RETURNING id`, [mucTieu, trangThai, ++dem])).rows[0].id;
}
const chia = (diem) => { const tran = [15, 15, 15, 15, 10, 10, 10, 10]; let con = diem; return tran.map((t) => { const x = Math.min(t, con); con -= x; return x; }); };
// Doanh nghiệp + cơ sở + (tuỳ chọn) hồ sơ soi + lần chấm. trangThai: Đã chấm | Chưa đủ dữ liệu | Chờ xét | ...
async function dn(luotId, { ten, trangThai = 'Đã chấm', diem = null, hang = 'B', choXemLai = false, phanKhuc = 'nha-hang', soiDo = false, khongRo = {}, nguonThieu = [], dieuKienThieu = [], truc = 3, suy = 1, kr = 2, w9 = [], lienHe = [] }) {
  const k = ++dem;
  const id = (await d.admin.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh, trang_thai, dieu_kien_thieu) VALUES ($1,'maps',$2,'fnb',$3,$4::jsonb) RETURNING id`, [`maps:0xbs${k}`, ten, trangThai, JSON.stringify(dieuKienThieu)])).rows[0].id;
  const cs = (await d.admin.query(
    `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, doanh_nghiep_id, tim_xong_luc) VALUES ($1,$2,$3,'https://www.google.com/maps/place/bs',10.77,106.68,'fnb','q3-hcm',$4,$5, now()) RETURNING id`, [`0xbs${k}`, ten, ten.toLowerCase(), luotId, id])).rows[0].id;
  await d.admin.query(`INSERT INTO scout.co_so_luot (luot_id, co_so_id, la_moi, phan_khuc) VALUES ($1,$2,true,$3)`, [luotId, cs, phanKhuc]);
  for (const l of lienHe) await d.admin.query(`INSERT INTO scout.lien_he (co_so_id, loai, gia_tri, loai_lien_he, nguon_url) VALUES ($1,$2,$3,$4,'https://x.test/lh')`, [cs, l.loai, l.giaTri, l.loaiLienHe]);
  if (trangThai === 'Chờ xét') return { id, cs, hs: null };
  const hs = (await d.admin.query(`INSERT INTO scout.ho_so_soi (doanh_nghiep_id, luot_id, phan_khuc, trang_thai_soi, soi_du) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [id, luotId, phanKhuc, soiDo ? 'soi dở' : 'soi đủ', !soiDo])).rows[0].id;
  for (let i = 0; i < truc; i++) await d.admin.query(`INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu, link, ngay_xem) VALUES ($1,$2,'có','thấy trực tiếp','https://x.test/a','2026-12-11')`, [hs, `K${i}`]);
  for (let i = 0; i < suy; i++) await d.admin.query(`INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu, link, ngay_xem) VALUES ($1,$2,'có','suy luận','https://x.test/b','2026-12-11')`, [hs, `S${i}`]);
  for (let i = 0; i < kr; i++) await d.admin.query(`INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu) VALUES ($1,$2,'không rõ','không rõ')`, [hs, `R${i}`]);
  for (const x of w9) await d.admin.query(`INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu, link, ngay_xem) VALUES ($1,'W9',$2,'thấy trực tiếp',$3,'2026-12-11')`, [hs, x.nhan, x.link]);
  if (diem != null) {
    const t = chia(diem);
    const tc = Object.fromEntries(t.map((v, i) => [`T${i + 1}`, { diem: v, ly_do: khongRo[`T${i + 1}`] ?? null }]));
    await d.admin.query(
      `INSERT INTO scout.lan_cham (ho_so_id, lan, t1,t2,t3,t4,t5,t6,t7,t8, diem_scout, hang, cho_xem_lai, ghi_chu_tieu_chi, nguon_thieu, cau_hinh) VALUES ($1,1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,'{}')`,
      [hs, ...t, diem, hang, choXemLai, JSON.stringify(tc), JSON.stringify(nguonThieu.map((n) => ({ tieu_chi: 'T6', nguon: n })))]);
  }
  return { id, cs, hs };
}

test('AC-134: 2 hạng A, 3 B, 4 C, 5 Chưa đủ dữ liệu, 1 Đã loại → bảng 9 doanh nghiệp theo điểm giảm dần, mỗi dòng 8 tiêu chí + hạng + đếm mức chứng cứ; 5 Chưa đủ và 1 Đã loại truy được riêng kèm điều kiện thiếu / lý do; bản xem không có liên hệ', opt, async () => {
  const l = await luot();
  const mau = [[92.5, 'A'], [85, 'A'], [70, 'B'], [65, 'B'], [60, 'B'], [45, 'C'], [40, 'C'], [30, 'C'], [20, 'C']];
  for (const [i, [diem, hang]] of mau.entries()) await dn(l, { ten: `DN ${i}`, diem, hang, lienHe: i === 0 ? [{ loai: 'sdt', giaTri: '+84900000091', loaiLienHe: 'co_the_ca_nhan' }, { loai: 'email', giaTri: 'chu.ca-nhan@gmail.test', loaiLienHe: 'co_the_ca_nhan' }, { loai: 'email', giaTri: 'info@quan-0.test', loaiLienHe: 'co_so' }] : [] });
  for (let i = 0; i < 5; i++) await dn(l, { ten: `Thiếu ${i}`, trangThai: 'Chưa đủ dữ liệu', dieuKienThieu: ['N1'] });
  const loai = await dn(l, { ten: 'Đã loại 1', trangThai: 'Chờ xét' });
  await d.admin.query(`UPDATE scout.doanh_nghiep SET trang_thai = 'Đã loại', ly_do_loai = 'L4' WHERE id = $1`, [loai.id]);
  const du = await layBangScout(d.worker, l);
  assert.equal(du.bang.length, 9);
  assert.deepEqual(du.bang.map((b) => b.diem), mau.map((m) => m[0]), 'điểm scout giảm dần');
  assert.deepEqual(['A', 'B', 'C'].map((h) => du.bang.filter((b) => b.hang === h).length), [2, 3, 4]);
  for (const b of du.bang) { assert.ok(b.hang); assert.equal(Object.keys(b.tieuChi).length, 8); assert.equal(b.soTrucTiep + b.soSuyLuan + b.soKhongRo, 6); }
  assert.equal(du.chuaDuDuLieu.length, 5); assert.ok(du.chuaDuDuLieu.every((x) => x.dieuKienThieu.includes('N1')));
  assert.deepEqual(du.daLoai.map((x) => [x.ten, x.lyDo]), [['Đã loại 1', 'L4']]);
  const rut = JSON.stringify(du) + taoCsv(du.bang.map((b) => dongPhang(b, false, du.nhan))) + dungBaoCao(du);
  assert.ok(!/84900000091|chu\.ca-nhan|info@quan-0/.test(rut), 'bản rút gọn không có liên hệ nào');
  const day = await layBangScout(d.worker, l, { dayDu: true });
  assert.ok(day.bang[0].lienHe.some((x) => x.gia_tri === '+84900000091'));
  assert.equal(du.nhan, null);
});

test('AC-133: xác nhận hồ sơ thứ nhất, bác hồ sơ thứ hai → thứ nhất vào danh sách hạng A kèm thời điểm; thứ hai hạng B kèm ghi chú; bác phải có ghi chú; hồ sơ không chờ xem lại bị từ chối', opt, async () => {
  const l = await luot();
  const a = await dn(l, { ten: 'Chờ 1', diem: 87.5, hang: 'A', choXemLai: true });
  const b = await dn(l, { ten: 'Chờ 2', diem: 85, hang: 'A', choXemLai: true });
  const c = await dn(l, { ten: 'A thường', diem: 90, hang: 'A' });
  const hang = async () => Object.fromEntries((await layBangScout(d.worker, l)).bang.map((x) => [x.ten, x]));
  let h = await hang();
  assert.equal(h['Chờ 1'].choXemLai, true); assert.equal(h['Chờ 1'].hang, 'A');
  const dsA = async () => (await d.worker.query(`SELECT doanh_nghiep_id FROM scout.v_bang_scout WHERE luot_id = $1 AND trong_danh_sach_a`, [l])).rows.map((r) => r.doanh_nghiep_id);
  assert.deepEqual(await dsA(), [c.id], 'chờ xem lại chưa vào danh sách A');
  await assert.rejects(xacNhanHang(d.worker, l, b.id, { ketQua: 'bac' }), /ghi chú/);
  await xacNhanHang(d.worker, l, a.id, { ketQua: 'xac_nhan' });
  await xacNhanHang(d.worker, l, b.id, { ketQua: 'bac', ghiChu: 'chưa thấy đủ nguồn' });
  h = await hang();
  assert.deepEqual([h['Chờ 1'].hang, h['Chờ 1'].choXemLai, h['Chờ 2'].hang, h['Chờ 2'].choXemLai], ['A', false, 'B', false]);
  assert.ok(h['Chờ 1'].xacNhanLuc); assert.equal(h['Chờ 2'].ghiChuXacNhan, 'chưa thấy đủ nguồn');
  assert.deepEqual((await dsA()).sort(), [a.id, c.id].sort());
  assert.equal(h['Chờ 2'].hangMay, 'A', 'cột hạng của máy chấm không bị sửa');
  await assert.rejects(xacNhanHang(d.worker, l, c.id, { ketQua: 'xac_nhan' }), /chờ xem lại/);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'xac_nhan_hang'`, [l]), 2);
  assert.deepEqual(hangHieuLuc({ hang: 'B', cho_xem_lai: true }), { hang: 'B', choXemLai: false });
});

test('AC-181: W9 chỉ ở bản đầy đủ — bản mặc định và bản xuất rút gọn (HTML, CSV) không có URL / tên miền W9; bản đầy đủ có, ghi file quyền 600', opt, async () => {
  const l = await luot();
  for (let i = 0; i < 3; i++) await dn(l, { ten: `W9 ${i}`, diem: 50 + i * 5, w9: [{ nhan: 'Cổng khách hàng', link: `https://cong-khach-${i}.nha-hang-mau.test/dang-nhap` }] });
  const dir = mkdtempSync(join(tmpdir(), 'bao-cao-'));
  const rut = await xuatBaoCao(d.worker, l, { thuMucXuat: dir });
  const day = await xuatBaoCao(d.worker, l, { thuMucXuat: dir, dayDu: true });
  const du = await layBangScout(d.worker, l);
  const csvRut = taoCsv(du.bang.map((b) => dongPhang(b, false, du.nhan)));
  assert.ok(!/nha-hang-mau\.test|dang-nhap/.test(JSON.stringify(du) + csvRut + readFileSync(rut.file, 'utf8')), 'không URL / tên miền W9 trong bản rút gọn');
  const noiDay = readFileSync(day.file, 'utf8');
  assert.equal((noiDay.match(/cong-khach-\d\.nha-hang-mau\.test/g) ?? []).length >= 3, true);
  assert.equal(statSync(day.file).mode & 0o777, 0o600); assert.equal(statSync(rut.file).mode & 0o777, 0o600);
  const duDay = await layBangScout(d.worker, l, { dayDu: true });
  assert.ok(taoCsv(duDay.bang.map((b) => dongPhang(b, true)), ['ten', 'w9']).includes('cong-khach-0'));
});

test('AC-185: xem giữa chừng — nhãn "đang chạy, chưa đầy đủ" ở bảng, báo cáo HTML, CSV; còn 34 nhánh quét, 1 soi dở, 12 chờ soi theo từng phân khúc; bảng đúng 5 doanh nghiệp, doanh nghiệp soi dở không có hạng', opt, async () => {
  const l = await luot({ trangThai: 'Đang chạy' });
  for (let i = 0; i < 40; i++) await d.admin.query(`INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc, trang_thai) VALUES ($1,'k',$2,0,10.77,10.78,106.68,106.69,15,$3,$4)`, [l, `o${i}`, i % 2 ? 'ca-phe' : 'nha-hang', i < 6 ? 'xong' : 'cho']);
  for (let i = 0; i < 5; i++) await dn(l, { ten: `Đủ ${i}`, diem: 60 + i * 2.5, hang: 'B', phanKhuc: i % 2 ? 'ca-phe' : 'nha-hang' });
  await dn(l, { ten: 'Dở 1', trangThai: 'Đã nhận', soiDo: true, phanKhuc: 'ca-phe' });
  for (let i = 0; i < 12; i++) await dn(l, { ten: `Chờ ${i}`, trangThai: 'Chờ xét', phanKhuc: i < 7 ? 'nha-hang' : 'ca-phe' });
  const du = await layBangScout(d.worker, l);
  assert.equal(du.nhan, NHAN_DANG_CHAY); assert.equal(du.nhan, 'đang chạy, chưa đầy đủ');
  assert.deepEqual([du.tienDo.nhanhConLai, du.tienDo.soiDo, du.tienDo.choSoi], [34, 1, 12]);
  assert.equal(du.tienDo.dayDu, false);
  assert.equal(du.bang.length, 5);
  assert.ok(!du.bang.some((b) => b.ten === 'Dở 1'), 'soi dở không có hạng');
  const pk = du.tienDo.theoPhanKhuc;
  assert.deepEqual([pk['nha-hang'].nhanhConLai + pk['ca-phe'].nhanhConLai, pk['nha-hang'].choSoi, pk['ca-phe'].choSoi, pk['ca-phe'].soiDo], [34, 7, 5, 1]);
  const html = dungBaoCao(du);
  assert.ok(html.includes('đang chạy, chưa đầy đủ') && html.includes('còn 34 nhánh quét, 1 doanh nghiệp soi dở, 12 chờ soi'));
  const csv = taoCsv(du.bang.map((b) => dongPhang(b, false, du.nhan)));
  assert.ok(csv.split('\n').slice(1).filter(Boolean).every((dong) => dong.startsWith('"đang chạy, chưa đầy đủ",')));
  assert.equal((await layBangScout(d.worker, await luot())).nhan, null, 'lượt đã Hoàn tất không còn nhãn');
});

test('AC-186: báo cáo ghi thời gian thực tế so với mục tiêu — hai lần chạy 25,0 + 20,5 phút, mục tiêu 30 → 45,5 phút, chênh +15,5, từ mở tới đầy đủ 105,5 phút; lượt không đặt mục tiêu: không có dòng chênh', opt, async () => {
  const l = await luot({ mucTieu: 30 });
  await d.admin.query(`UPDATE scout.luot_tim SET mo_luc = '2026-12-11 08:00+07', hoan_tat_luc = '2026-12-11 08:00+07'::timestamptz + interval '105 minutes 30 seconds' WHERE id = $1`, [l]);
  await d.admin.query(`INSERT INTO scout.lan_chay (luot_id, agent, bat_dau_luc, ket_thuc_luc) VALUES ($1,'tim','2026-12-11 08:00+07','2026-12-11 08:25+07'), ($1,'soi','2026-12-11 09:25+07', '2026-12-11 09:45:30+07')`, [l]);
  const t = (await layBangScout(d.worker, l)).thoiGian;
  assert.deepEqual([t.thucTePhut, t.mucTieuPhut, t.chenhPhut, t.tuMoToiDayDuPhut, t.vuotMucTieu], [45.5, 30, 15.5, 105.5, true]);
  const html = dungBaoCao(await layBangScout(d.worker, l));
  assert.match(html, /45,5 phút; mục tiêu 30 phút, chênh \+15,5/); assert.match(html, /105,5 phút/); assert.ok(!html.includes('đang chạy, chưa đầy đủ'));
  const l2 = await luot();
  await d.admin.query(`INSERT INTO scout.lan_chay (luot_id, agent, bat_dau_luc, ket_thuc_luc) VALUES ($1,'tim', now() - interval '10 minutes', now())`, [l2]);
  const t2 = (await layBangScout(d.worker, l2)).thoiGian;
  assert.equal(t2.chenhPhut, null); assert.ok(t2.thucTePhut > 9);
  assert.ok(!/chênh/.test(dungBaoCao(await layBangScout(d.worker, l2))));
});

test('R46 + AC-192 (hiển thị): điểm 0 tách "không rõ" khỏi "nguồn chưa mở"; nguồn chưa kiểm được liệt kê riêng; chữ độc hại bị thoát, báo cáo không tải gì từ mạng', opt, async () => {
  const l = await luot();
  await dn(l, { ten: '<script>alert(1)</script>"onmouseover="x', diem: 55, khongRo: { T5: 'không rõ', T6: 'nguồn chưa mở' }, nguonThieu: ['loi_danh_gia_maps'] });
  const du = await layBangScout(d.worker, l);
  const dong = dongPhang(du.bang[0]);
  assert.match(dong.diem_0_vi_sao, /T5: không rõ/); assert.match(dong.diem_0_vi_sao, /T6: nguồn chưa mở/); assert.equal(dong.nguon_chua_kiem_duoc, 'loi_danh_gia_maps');
  const html = dungBaoCao(du);
  assert.ok(!html.includes('<script>alert') && html.includes('&lt;script&gt;alert(1)'));
  assert.ok(!/\b(src|href)=["']?https?:|<link|<script|@import|url\(/i.test(html), 'không tải gì từ mạng');
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
});

test('AC-193: chỉ còn một bộ chấm — 3 doanh nghiệp Đã chấm đều có điểm scout + hạng; bảng xem, CSV, HTML, bản đầy đủ không có điểm cơ hội / nhóm ưu tiên / K1–K7; lệnh bộ cũ là "không có lệnh này"', opt, async () => {
  const l = await luot();
  for (const [i, [diem, hang]] of [[80, 'A'], [55, 'B'], [30, 'C']].entries()) await dn(l, { ten: `Một bộ ${i}`, diem, hang });
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.v_bang_scout WHERE luot_id = $1 AND (diem_scout IS NULL OR hang IS NULL)`, [l]), 0);
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.v_bang_scout WHERE luot_id = $1`, [l]), 3);
  const cot = (await d.admin.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'scout' AND table_name = 'v_bang_scout'`)).rows.map((r) => r.column_name);
  assert.ok(!cot.some((c) => /co_hoi|diem_co_hoi|nhom_uu_tien|^k[1-7]/.test(c)), `cột view: ${cot}`);
  const du = await layBangScout(d.worker, l);
  const dayDu = await layBangScout(d.worker, l, { dayDu: true });
  const dau = [JSON.stringify(du), JSON.stringify(dayDu), taoCsv(du.bang.map((b) => dongPhang(b, false, du.nhan))), taoCsv(dayDu.bang.map((b) => dongPhang(b, true, dayDu.nhan))), dungBaoCao(du), dungBaoCao(dayDu)].join('\n');
  assert.ok(!/điểm cơ hội|diem_co_hoi|nhóm ưu tiên|nhom_uu_tien|\bK[1-7]\b/i.test(dau.replace(/Tiêu chí|\bT[1-8]\b/g, '')), 'không đầu ra nào có điểm cơ hội / nhóm ưu tiên / K1–K7');
  assert.ok(du.bang.every((b) => b.diem != null && b.hang && Object.keys(b.tieuChi).length === 8));
  // lệnh của bộ cũ: không tồn tại (không phải "bị chặn")
  const cli = fileURLToPath(new URL('../../src/cli/scout.mjs', import.meta.url));
  for (const lenh of [['chay', 'danh-gia'], ['danh-gia-lai', '1']]) {
    const r = spawnSync(process.execPath, [cli, ...lenh], { encoding: 'utf8', env: { ...process.env, SCOUT_ENV_FILE: '/khong-co' } });
    const ra = r.stdout + r.stderr;
    assert.match(ra, lenh[0] === 'chay' ? /LỖI: Dùng: scout chay tim .*scout chay soi/ : /Lệnh lạ: danh-gia-lai/, ra);
    assert.ok(!/\bchay danh-gia\b/.test(ra.split('\n').filter((x) => /Dùng/.test(x)).join('')), 'cách dùng không còn nhắc lệnh bộ cũ');
  }
});

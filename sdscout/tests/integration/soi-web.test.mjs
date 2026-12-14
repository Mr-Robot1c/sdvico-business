// T-025: soi web bằng Postgres tạm + máy chủ web giả (127.0.0.1 / localhost) + Chrome thật không giao diện. Không Google, không web thật, không `claude`.
// Bỏ chặn IP nội bộ BẰNG TIÊM (kiem, laIp) chỉ trong test; mã chặn có test riêng (mang-an-toan). Số điện thoại / email đều GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { chromium } from 'playwright';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napDiemScout, napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { NhipTenMien } from '../../src/chung/nhip-ten-mien.mjs';
import { soiWeb } from '../../src/soi/soi-web.mjs';
import { taoHoSoSoi, docKetLuan } from '../../src/soi/luu-soi.mjs';
import { gomKetLuan } from '../../src/soi/ket-luan.mjs';
import { demMucThieu } from '../../src/soi/diem-scout.mjs';

const opt = { skip: BO_QUA };
const NGAY = '2026-12-11';
const cfg = napScout();
const cfgDiem = napDiemScout();
const cfgNganh = napNganh('fnb');
const CHO_PHEP = async () => ({ ok: true });
let d; let luotId; let dem = 0;
test.before(async () => {
  if (BO_QUA) return;
  d = await taoDbTam();
  luotId = (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham) VALUES ('fnb','kv-web','[]','scout') RETURNING id`)).rows[0].id;
});
test.after(async () => { await d?.bo(); });

function may(cauHinh) { // { log: [{ phuongThuc, url }], port, dong }
  const log = [];
  const s = http.createServer((q, r) => {
    log.push({ phuongThuc: q.method, url: q.url });
    const t = cauHinh(q.url);
    if (t == null) { r.statusCode = 404; return r.end('khong co'); }
    r.setHeader('content-type', t.startsWith('User-agent') ? 'text/plain' : 'text/html; charset=utf-8'); r.end(t);
  });
  return new Promise((res) => s.listen(0, '127.0.0.1', () => res({ log, port: s.address().port, dong: () => { s.closeAllConnections?.(); s.close(); } })));
}
const trang = (than) => `<html><head><meta name="viewport" content="width=device-width"></head><body>${than}</body></html>`;

async function taoTrinhDuyet() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  return {
    async taoNguCanh(loai) {
      const o = loai === 'dien_thoai' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } };
      return { ctx: await browser.newContext(o), dem: { biChan: 0, chuyenHuong: null } };
    },
    dong: () => browser.close()
  };
}
const moi = (tb) => ({ pool: d.worker, cfg, cfgNganh, cfgDiem, nhip: new NhipTenMien({ khoangGiay: [0, 0] }), kiem: CHO_PHEP, tb, mang: { laIp: () => true, congChoPhep: null }, khoaHmac: 'khoa-thu-soi', luotId });

async function hoSo(web) {
  dem++;
  const dn = (await d.admin.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh, trang_thai) VALUES ($1,'maps','DN mẫu','fnb','Đã nhận') RETURNING id`, [`maps:0xsw${dem}`])).rows[0].id;
  const cs = (await d.admin.query(
    `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, web_url, nganh, khu_vuc, luot_dau_tien_id, doanh_nghiep_id)
     VALUES ($1,'Quán mẫu','quan mau','https://www.google.com/maps/place/mau',10.77,106.68,$2,'fnb','kv',$3,$4) RETURNING id, web_url, link_maps`, [`0xsw${dem}`, web, luotId, dn])).rows[0];
  const hs = await taoHoSoSoi(d.worker, { doanhNghiepId: dn, luotId });
  return { cs, hs };
}
async function chay(fn) {
  const tb = await taoTrinhDuyet();
  try { return await fn(moi(tb)); } finally { await tb.dong(); }
}
const w = async (hsId) => { const rows = await docKetLuan(d.worker, hsId); return { rows, g: gomKetLuan(rows), theoMa: (ma) => rows.filter((r) => r.ma === ma) }; };

test('AC-112: web có bài ghi 15/03/2026 và không có ngày mới hơn → W5 có kèm link bài, ngày xem 2026-12-11, đoạn trích chứa ngày', opt, async () => {
  const s = await may((u) => (u === '/' ? trang('<a href="/tin-tuc">Tin tức</a>') : u === '/tin-tuc' ? trang('Khai trương chi nhánh mới ngày 15/03/2026. Cảm ơn quý khách.') : null));
  try {
    const { cs, hs } = await hoSo(`http://127.0.0.1:${s.port}/`);
    await chay((E) => soiWeb(E, { hoSoId: hs.id, cs, ngayXem: NGAY }));
    const { theoMa } = await w(hs.id);
    const w5 = theoMa('W5')[0];
    assert.equal(w5.gia_tri, 'có'); assert.ok(w5.link.endsWith('/tin-tuc')); assert.equal(w5.ngay_xem, NGAY); assert.match(w5.trich, /15\/03\/2026/);
    assert.equal(theoMa('W1')[0].gia_tri, 'có');
  } finally { s.dong(); }
});

test('AC-113: web không ghi ngày ở trang nào đã mở → W5 là "không rõ", không tính vào số mục thiếu', opt, async () => {
  const s = await may((u) => (u === '/' ? trang('Chào mừng quý khách. <a href="/lien-he">Liên hệ</a>') : u === '/lien-he' ? trang('Địa chỉ: số 1 đường Mẫu') : null));
  try {
    const { cs, hs } = await hoSo(`http://127.0.0.1:${s.port}/`);
    await chay((E) => soiWeb(E, { hoSoId: hs.id, cs, ngayXem: NGAY }));
    const { g, theoMa } = await w(hs.id);
    assert.equal(theoMa('W5')[0].gia_tri, 'không rõ');
    assert.equal(g.w.W5, 'không rõ');
    assert.equal(demMucThieu({ ...g.w, W5: 'thiếu' }).so_thieu - demMucThieu(g.w).so_thieu, 1); // W5 không rõ không nằm trong tử số
  } finally { s.dong(); }
});

test('AC-114: W9 — một dòng đã xác nhận (URL cắt tham số + #), hai dòng "chưa mở" (khác tên miền, robots cấm); không GET nào tới nơi cấm, không phương thức ngoài GET, tối đa 1 trang đăng nhập', opt, async () => {
  const khac = await may(() => trang('khác tên miền'));
  const s = await may((u) => {
    if (u === '/robots.txt') return 'User-agent: *\nDisallow: /admin\n';
    if (u === '/') return trang(`<a href="/dang-nhap?next=/don-hang&phien=abc123#top">Cổng khách hàng</a> <a href="http://localhost:${khac.port}/login">Nhân viên</a> <a href="/admin">Quản trị</a>`);
    if (u === '/dang-nhap') return trang('Đăng nhập <input type="password" name="mk"> <input name="tk">');
    return null;
  });
  try {
    const { cs, hs } = await hoSo(`http://127.0.0.1:${s.port}/`);
    await chay((E) => soiWeb(E, { hoSoId: hs.id, cs, ngayXem: NGAY }));
    const { rows, theoMa } = await w(hs.id);
    const w9 = theoMa('W9');
    const xacNhan = w9.filter((r) => r.muc_chung_cu === 'thấy trực tiếp');
    const chuaMo = w9.filter((r) => r.muc_chung_cu === 'suy luận');
    assert.deepEqual(xacNhan.map((r) => [r.gia_tri, r.link, r.ngay_xem]), [['Cổng khách hàng', `http://127.0.0.1:${s.port}/dang-nhap`, NGAY]]);
    assert.deepEqual(chuaMo.map((r) => r.gia_tri).sort(), ['Nhân viên', 'Quản trị']);
    assert.equal(rows.filter((r) => /[?#]/.test(r.link ?? '')).length, 0);
    assert.equal(khac.log.length, 0, 'không yêu cầu nào tới tên miền khác');
    assert.equal(s.log.filter((q) => q.url.startsWith('/admin') || q.url.startsWith('/quan-tri')).length, 0);
    assert.equal(s.log.filter((q) => q.phuongThuc !== 'GET').length, 0);
    assert.equal(s.log.filter((q) => q.url.startsWith('/dang-nhap')).length, 1);
    assert.ok(s.log.every((q) => !q.url.includes('phien=') && !q.url.includes('next=')), 'URL mở đã cắt tham số');
    assert.equal((await d.worker.query(`SELECT count(*)::int n FROM scout.lien_he WHERE co_so_id = $1`, [cs.id])).rows[0].n, 0); // trang đăng nhập không cho liên hệ
  } finally { s.dong(); khac.dong(); }
});

test('AC-115: chỉ có liên kết "Tra cứu công nợ" tới trang đòi đăng nhập → W7 có ở mức suy luận, và liên kết đó có trong W9', opt, async () => {
  const s = await may((u) => (u === '/' ? trang('<a href="/cong-no">Tra cứu công nợ</a>') : u === '/cong-no' ? trang('Vui lòng đăng nhập <input type="password">') : null));
  try {
    const { cs, hs } = await hoSo(`http://127.0.0.1:${s.port}/`);
    await chay((E) => soiWeb(E, { hoSoId: hs.id, cs, ngayXem: NGAY }));
    const { theoMa } = await w(hs.id);
    const w7 = theoMa('W7')[0];
    assert.deepEqual([w7.gia_tri, w7.muc_chung_cu], ['có', 'suy luận']);
    assert.equal(theoMa('W9').filter((r) => r.gia_tri === 'Tra cứu công nợ').length, 1);
  } finally { s.dong(); }
});

test('AC-117: web không phản hồi ở cả 2 lần thử → W1 có, W2–W8 không rõ, số mục thiếu 0, W9 chưa kiểm được; lần 1 chỉ hẹn thử lại', opt, async () => {
  const s = await may(() => trang('x'));
  const port = s.port;
  s.dong(); // cổng đóng: không phản hồi
  const { cs, hs } = await hoSo(`http://127.0.0.1:${port}/`);
  const l1 = await chay((E) => soiWeb(E, { hoSoId: hs.id, cs, ngayXem: NGAY }));
  assert.equal(l1.choThuLai, true);
  assert.equal((await w(hs.id)).rows.length, 0, 'lần 1 chưa kết luận gì');
  await chay((E) => soiWeb(E, { hoSoId: hs.id, cs, ngayXem: NGAY }));
  const { g, theoMa } = await w(hs.id);
  assert.equal(g.w.W1, 'có');
  for (const m of ['W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8']) assert.equal(g.w[m], 'không rõ', m);
  assert.equal(g.soMucThieu, 0);
  assert.equal(theoMa('W9')[0].gia_tri, 'chưa kiểm được');
});

test('AC-180: SĐT cố định ở trang liên hệ được lưu; SĐT + email trong trang tuyển dụng của chính web đó KHÔNG thành liên hệ', opt, async () => {
  const s = await may((u) => (u === '/' ? trang('<a href="/lien-he">Liên hệ</a> <a href="/tuyen-dung">Tuyển dụng</a>')
    : u === '/lien-he' ? trang('Hotline: 028 0000 0001') : u === '/tuyen-dung' ? trang('Liên hệ anh Mẫu 0900000006, tuyendung.mau@gmail.com') : null));
  try {
    const { cs, hs } = await hoSo(`http://127.0.0.1:${s.port}/`);
    await chay((E) => soiWeb(E, { hoSoId: hs.id, cs, ngayXem: NGAY }));
    assert.ok(s.log.some((q) => q.url === '/tuyen-dung'), 'trang tuyển dụng đã được mở để soi');
    const lh = (await d.worker.query('SELECT loai, gia_tri FROM scout.lien_he WHERE co_so_id = $1', [cs.id])).rows;
    assert.deepEqual(lh, [{ loai: 'sdt', gia_tri: '+842800000001' }]);
  } finally { s.dong(); }
});

test('AC-184 (nền): soi web ghi bước đã xong; gọi lại không mở lại trang nào', opt, async () => {
  const s = await may((u) => (u === '/' ? trang('Trang chủ') : null));
  try {
    const { cs, hs } = await hoSo(`http://127.0.0.1:${s.port}/`);
    await chay((E) => soiWeb(E, { hoSoId: hs.id, cs, ngayXem: NGAY }));
    const truoc = s.log.length;
    const l2 = await chay((E) => soiWeb(E, { hoSoId: hs.id, cs, ngayXem: NGAY }));
    assert.equal(l2.boQua, true);
    assert.equal(s.log.length, truoc);
  } finally { s.dong(); }
});

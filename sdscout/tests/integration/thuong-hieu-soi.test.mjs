// T-092 / T-094 / T-095 — thu thông tin thương hiệu lúc soi web (37 AC-256…AC-262, AC-268; 35 P-61, P-62, P-64, P-65, P-66b).
// Postgres tạm + máy chủ web giả ở 127.0.0.1 + Chrome thật không giao diện. KHÔNG web thật, KHÔNG DB thật. Bỏ chặn IP nội bộ bằng TIÊM (kiem, laIp), như soi-web.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napDiemScout, napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { NhipTenMien } from '../../src/chung/nhip-ten-mien.mjs';
import { soiWeb } from '../../src/soi/soi-web.mjs';
import { taoHoSoSoi, datNguonSoi } from '../../src/soi/luu-soi.mjs';
import { xoaLienHeTheoCoSo, donTheoHanLuu } from '../../src/chung/xoa-don.mjs';
import { taoPng } from '../../src/day/png-mau.mjs';

const opt = { skip: BO_QUA };
const NGAY = '2026-12-14';
const cfgGoc = napScout();
const cfgBat = { ...cfgGoc, thuong_hieu: { ...cfgGoc.thuong_hieu, tai_logo: true } };
const cfgDiem = napDiemScout();
const cfgNganh = napNganh('fnb');
const FIX = (ten) => readFileSync(new URL(`../fixtures/web/${ten}/index.html`, import.meta.url), 'utf8');
const CHO_PHEP = async () => ({ ok: true });
let d; let luotId; let dem = 0;
test.before(async () => {
  if (BO_QUA) return;
  d = await taoDbTam();
  luotId = (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham) VALUES ('fnb','kv-th','[]','scout') RETURNING id`)).rows[0].id;
});
test.after(async () => { await d?.bo(); });

// tuyen: đường dẫn → chuỗi | Buffer | { status, type, body, headers }
function may(tuyen) {
  const log = [];
  const s = http.createServer((q, r) => {
    log.push({ phuongThuc: q.method, url: q.url, ua: q.headers['user-agent'] });
    let t = typeof tuyen === 'function' ? tuyen(q.url) : tuyen[q.url];
    if (t == null) { r.statusCode = 404; return r.end('khong co'); }
    if (typeof t === 'string' || Buffer.isBuffer(t)) t = { body: t };
    r.statusCode = t.status ?? 200;
    r.setHeader('content-type', t.type ?? (q.url === '/robots.txt' ? 'text/plain' : 'text/html; charset=utf-8'));
    for (const [k, v] of Object.entries(t.headers ?? {})) r.setHeader(k, v);
    r.end(t.body ?? '');
  });
  return new Promise((res) => s.listen(0, '127.0.0.1', () => res({ log, port: s.address().port, goc: `http://127.0.0.1:${s.address().port}/`, dong: () => { s.closeAllConnections?.(); s.close(); } })));
}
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
const moi = (tb, cfg) => ({ pool: d.worker, cfg, cfgNganh, cfgDiem, nhip: new NhipTenMien({ khoangGiay: [0, 0] }), kiem: CHO_PHEP, tb, mang: { laIp: () => true, congChoPhep: null }, khoaHmac: 'khoa-thu-th', luotId });
async function hoSo(web) {
  dem++;
  const dn = (await d.admin.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh, trang_thai) VALUES ($1,'maps','DN mẫu','fnb','Đã nhận') RETURNING id`, [`maps:0xth${dem}`])).rows[0].id;
  const cs = (await d.admin.query(
    `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, web_url, nganh, khu_vuc, luot_dau_tien_id, doanh_nghiep_id)
     VALUES ($1,'Quán mẫu','quan mau','https://www.google.com/maps/place/mau',10.77,106.68,$2,'fnb','kv',$3,$4) RETURNING id, web_url, link_maps`, [`0xth${dem}`, web, luotId, dn])).rows[0];
  const hs = await taoHoSoSoi(d.worker, { doanhNghiepId: dn, luotId });
  return { cs, hs, dn };
}
async function soi(web, cfg = cfgGoc) {
  const h = await hoSo(web);
  const tb = await taoTrinhDuyet();
  try { h.kq = await soiWeb(moi(tb, cfg), { hoSoId: h.hs.id, cs: h.cs, ngayXem: NGAY }); } finally { await tb.dong(); }
  return h;
}
const dongTH = async (hsId) => Object.fromEntries((await d.admin.query('SELECT * FROM scout.thuong_hieu WHERE ho_so_id = $1 ORDER BY thu', [hsId])).rows.map((r) => [r.thu, r]));
const n_ = async (q, p = []) => (await d.admin.query(q, p)).rows[0].n;
const PNG = taoPng(16, 16);
// Lần tải file logo của CODE SDScout (layHttp gửi user-agent 'SDScout'); Chrome tự nạp thẻ img của trang là việc đọc trang sẵn có, không phải do việc thu thương hiệu thêm.
const taiLogoCuaMa = (s) => s.log.filter((q) => q.url.startsWith('/logo') && q.ua === 'SDScout').length;
const trangDem = (log) => log.filter((q) => q.url !== '/robots.txt' && q.url !== '/favicon.ico' && !/\.(png|jpe?g|webp|svg)$/.test(q.url)).length;

test('AC-256 (T-094): web tự khai đủ → sáu dòng thấy trực tiếp, kèm nguồn + link + ngày xem; không mở thêm trang; khoá tải logo TẮT → không yêu cầu nào tới file logo', opt, async () => {
  const s = await may({ '/': FIX('thuong-hieu-day-du'), '/logo.png': { body: PNG, type: 'image/png' } });
  try {
    const { hs } = await soi(s.goc);
    const r = await dongTH(hs.id);
    assert.deepEqual(Object.keys(r).sort(), ['dia_chi_web', 'logo', 'mau_chu_dao', 'mau_phu', 'mo_ta_ngan', 'ten_hien_thi']);
    assert.equal(Object.values(r).filter((x) => x.gia_tri).length, 6);
    assert.ok(Object.values(r).every((x) => x.muc_chung_cu === 'thấy trực tiếp' && x.link && x.ngay_xem));
    assert.equal(r.mau_chu_dao.gia_tri, '#C8102E'); assert.equal(r.mau_phu.gia_tri, '#FFD100');
    assert.equal(r.ten_hien_thi.gia_tri, 'Mẫu Bảy Restaurant');
    assert.equal(r.logo.gia_tri, `${s.goc}logo.png`);
    assert.ok(trangDem(s.log) <= 5);
    assert.equal(taiLogoCuaMa(s), 0, 'khoá TẮT: 0 lần tải file logo (AC-262 A)');
    assert.equal(await n_('SELECT count(*)::int n FROM scout.logo WHERE ho_so_id = $1', [hs.id]), 0);
    assert.ok(s.log.every((q) => q.phuongThuc === 'GET'));
  } finally { s.dong(); }
});

test('AC-257 + AC-260 (T-094): không tự khai → suy luận; ba lần soi cho cùng bộ giá trị, nguồn, mức', opt, async () => {
  const s = await may({ '/': FIX('thuong-hieu-suy-luan'), '/logo.png': { body: PNG, type: 'image/png' } });
  try {
    const bo = [];
    for (let i = 0; i < 3; i++) { const { hs } = await soi(s.goc); const r = await dongTH(hs.id); bo.push(JSON.stringify(Object.values(r).map((x) => [x.thu, x.gia_tri, x.ca_vang, x.muc_chung_cu, x.nguon_so, x.link]))); if (i === 0) {
      assert.equal(r.ten_hien_thi.gia_tri, 'Quán Mẫu Chín'); assert.equal(r.mau_chu_dao.gia_tri, '#0A7F3F'); assert.equal(r.logo.gia_tri, `${s.goc}logo.png`);
      assert.equal(Object.values(r).filter((x) => x.muc_chung_cu === 'suy luận').length, 3);
      assert.equal(r.mau_phu.ca_vang, 'không rõ'); assert.equal(r.mo_ta_ngan.ca_vang, 'không rõ');
    } }
    assert.equal(new Set(bo).size, 1);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai LIKE 'ai_%' AND noi_dung ILIKE '%thương hiệu%'`), 0, 'không lời gọi AI mang nhãn thương hiệu');
  } finally { s.dong(); }
});

test('R110 / AC-259 (T-094): thương hiệu KHÔNG vào ket_luan, không đổi kết luận W1…W9, không đổi mảng `trang` của bước AI', opt, async () => {
  const co = await may({ '/': FIX('thuong-hieu-day-du') });
  const khong = await may({ '/': FIX('thuong-hieu-khong-khai') });
  try {
    const a = await soi(co.goc); const b = await soi(khong.goc);
    const kl = async (id) => (await d.admin.query('SELECT ma, gia_tri, muc_chung_cu FROM scout.ket_luan WHERE ho_so_id = $1 ORDER BY ma, gia_tri', [id])).rows;
    const [ka, kb] = [await kl(a.hs.id), await kl(b.hs.id)];
    assert.ok(ka.length > 0);
    assert.ok(ka.every((r) => /^(W[1-9]|dau_hieu_hoat_dong|N1|maps_trang_thai)$/.test(r.ma)), 'không có mã thương hiệu trong ket_luan');
    assert.equal(ka.filter((r) => /thuong_hieu|logo|mau_|ten_hien/.test(r.ma)).length, 0);
    assert.deepEqual(ka.map((r) => [r.ma, r.muc_chung_cu]), kb.map((r) => [r.ma, r.muc_chung_cu]), 'số thấy trực tiếp / suy luận không đổi');
    assert.deepEqual(a.kq.trang.map((t) => Object.keys(t).sort()), [['mucDich', 'url', 'vanBan']]);
    assert.equal(a.kq.trang.length, b.kq.trang.length);
    assert.equal(a.kq.trang[0].vanBan.includes('#C8102E'), false);
  } finally { co.dong(); khong.dong(); }
});

test('AC-258 (T-094): R đọc được mà không có gì → "không rõ"; web nền tảng / không web → "không có web"; web không truy cập → "chưa thu"', opt, async () => {
  const s = await may({ '/': FIX('thuong-hieu-khong-khai') });
  try {
    const r = await dongTH((await soi(s.goc)).hs.id);
    assert.equal(r.mau_chu_dao.ca_vang, 'không rõ'); assert.equal(r.logo.ca_vang, 'không rõ'); assert.equal(r.mau_phu.ca_vang, 'không rõ');
    assert.equal(r.dia_chi_web.gia_tri, s.goc);
  } finally { s.dong(); }
  const hong = await may({ '/': { status: 500, body: 'loi' } });
  try { // lần thử thứ hai vẫn hỏng → không truy cập được → "chưa thu" (địa chỉ web vẫn có)
    const h = await hoSo(hong.goc); await datNguonSoi(d.worker, h.hs.id, 'web_lan_thu', 1);
    const tb = await taoTrinhDuyet();
    try { await soiWeb(moi(tb, cfgGoc), { hoSoId: h.hs.id, cs: h.cs, ngayXem: NGAY }); } finally { await tb.dong(); }
    const r = await dongTH(h.hs.id);
    assert.ok(['ten_hien_thi', 'logo', 'mau_chu_dao', 'mau_phu', 'mo_ta_ngan'].every((t) => r[t].ca_vang === 'chưa thu'));
    assert.equal(r.dia_chi_web.gia_tri, hong.goc);
  } finally { hong.dong(); }
  const mxh = await dongTH((await soi('https://www.facebook.com/quan.mau')).hs.id);
  assert.ok(Object.values(mxh).every((x) => x.ca_vang === 'không có web' && x.gia_tri === null));
  const khong = await dongTH((await soi('')).hs.id);
  assert.ok(Object.values(khong).every((x) => x.ca_vang === 'không có web'));
});

test('35 P-66b (T-094): web trùng một liên hệ facebook của cơ sở → "không có web" cả sáu, không lưu địa chỉ', opt, async () => {
  const s = await may({ '/': FIX('thuong-hieu-day-du') });
  try {
    const h = await hoSo(s.goc);
    await d.admin.query(`INSERT INTO scout.lien_he (co_so_id, loai, gia_tri, loai_lien_he, nguon_url) VALUES ($1,'facebook',$2,'co_so','https://x.example/')`, [h.cs.id, `facebook.com/${s.port}`]);
    // liên hệ facebook giống HỆT web (host + đường dẫn): giả lập bằng cách đặt giá trị bằng chính địa chỉ web
    await d.admin.query(`UPDATE scout.lien_he SET gia_tri = $2 WHERE co_so_id = $1`, [h.cs.id, s.goc]);
    const tb = await taoTrinhDuyet();
    try { await soiWeb(moi(tb, cfgGoc), { hoSoId: h.hs.id, cs: h.cs, ngayXem: NGAY }); } finally { await tb.dong(); }
    const r = await dongTH(h.hs.id);
    assert.ok(Object.values(r).every((x) => x.ca_vang === 'không có web' && x.gia_tri === null && x.link === null));
  } finally { s.dong(); }
});

test('AC-262 (T-095): khoá BẬT → đúng 1 lần tải file, một bản sao PNG; xoá theo yêu cầu gỡ cả hai bảng; soi lại thay trọn bộ cũ', opt, async () => {
  const s = await may({ '/': FIX('thuong-hieu-day-du'), '/logo.png': { body: PNG, type: 'image/png' } });
  try {
    const { hs, cs, dn } = await soi(s.goc, cfgBat);
    assert.equal(taiLogoCuaMa(s), 1);
    const [lg] = (await d.admin.query('SELECT loai, rong, cao, octet_length(du_lieu) AS n FROM scout.logo WHERE ho_so_id = $1', [hs.id])).rows;
    assert.deepEqual([lg.loai, lg.rong, lg.cao, lg.n], ['png', 16, 16, PNG.length]);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE loai = 'tai_logo'`) > 0, true);
    // soi lại: thay trọn bộ cũ (không nhân đôi)
    const tb = await taoTrinhDuyet();
    try { const E = moi(tb, cfgBat); const { ghiThuongHieu } = await import('../../src/soi/thu-thuong-hieu.mjs'); await ghiThuongHieu(E.pool, hs.id, [{ thu: 'ten_hien_thi', gia_tri: null, ca_vang: 'chưa thu', muc_chung_cu: null, nguon_so: null, link: null, ngay_xem: null }], null); } finally { await tb.dong(); }
    assert.equal(await n_('SELECT count(*)::int n FROM scout.thuong_hieu WHERE ho_so_id = $1', [hs.id]), 1);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.logo WHERE ho_so_id = $1', [hs.id]), 0);
    // xoá theo yêu cầu (thucHienXoa) với bộ đầy đủ
    const h2 = await soi(s.goc, cfgBat);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.logo WHERE ho_so_id = $1', [h2.hs.id]), 1);
    await xoaLienHeTheoCoSo(d.worker, h2.cs.id, { khoaHmac: 'khoa-thu-th' });
    assert.equal(await n_('SELECT count(*)::int n FROM scout.thuong_hieu WHERE ho_so_id = $1', [h2.hs.id]), 0);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.logo WHERE ho_so_id = $1', [h2.hs.id]), 0);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.thuong_hieu WHERE ho_so_id = $1', [hs.id]), 1, 'doanh nghiệp khác không bị đụng');
    void cs; void dn;
  } finally { s.dong(); }
});

test('AC-195 / T-092: dọn theo hạn lưu — hàm hẹp xoá hai bảng theo cascade; nhánh dự phòng (xoaHoSoSoi=false) xoá trực tiếp; không đụng hồ sơ trong hạn', opt, async () => {
  const s = await may({ '/': FIX('thuong-hieu-day-du'), '/logo.png': { body: PNG, type: 'image/png' } });
  try {
    const cu = await soi(s.goc, cfgBat); const moiH = await soi(s.goc, cfgBat); const cu2 = await soi(s.goc, cfgBat);
    for (const h of [cu, cu2]) await d.admin.query(`UPDATE scout.ho_so_soi SET tao_luc = now() - interval '13 months' WHERE id = $1`, [h.hs.id]);
    const han = { ...cfgGoc.han_luu, ho_so_soi_thang: 12 };
    const dem = (id, b) => n_(`SELECT count(*)::int n FROM scout.${b} WHERE ho_so_id = $1`, [id]);
    assert.equal(await dem(cu.hs.id, 'logo'), 1);
    await donTheoHanLuu(d.worker, han, { xoaHoSoSoi: false }); // nhánh dự phòng
    for (const b of ['thuong_hieu', 'logo']) assert.equal(await dem(cu.hs.id, b), 0, `dự phòng xoá ${b}`);
    assert.equal(await dem(moiH.hs.id, 'thuong_hieu'), 6); assert.equal(await dem(moiH.hs.id, 'logo'), 1);
    const kq = await donTheoHanLuu(d.worker, han, {}); // hàm hẹp: xoá ho_so_soi → cascade
    assert.equal(kq.hoSoSoiDaXoa, true);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.ho_so_soi WHERE id = $1', [cu2.hs.id]), 0);
    for (const b of ['thuong_hieu', 'logo']) assert.equal(await dem(cu2.hs.id, b), 0, `cascade xoá ${b}`);
    assert.equal(await dem(moiH.hs.id, 'thuong_hieu'), 6, 'hồ sơ trong hạn còn nguyên');
  } finally { s.dong(); }
});

// ---- T-095: sáu ca file logo không hợp lệ (AC-268) ----
const ihdrDoi = (b, rong, cao) => { const c = Buffer.from(b); c.writeUInt32BE(rong, 16); c.writeUInt32BE(cao, 20); return c; };
const phinhTo = () => { const t = Buffer.from(PNG); const iend = t.subarray(t.length - 12); return Buffer.concat([t.subarray(0, t.length - 12), Buffer.from([0, 1, 0x90, 0]), Buffer.from('tEXt'), Buffer.alloc(0x00019000 / 1), Buffer.alloc(4), iend]); };
const trangVoiLogo = (url) => `<!doctype html><html><head><meta charset="utf-8"><title>Quán Mẫu</title><script type="application/ld+json">{"@type":"Organization","name":"Quán Mẫu","logo":${JSON.stringify(url)}}</script></head><body><main>Chào quý khách</main></body></html>`;

test('AC-268 (T-095): sáu file logo không hợp lệ → không bản sao, vẫn giữ địa chỉ; khác tên miền 0 lần tải; mỗi web tối đa 1 lần; việc soi vẫn xong', opt, async () => {
  const khac = await may({ '/logo.png': { body: PNG, type: 'image/png' } });
  const ca = {
    svg: { body: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', type: 'image/svg+xml' },
    chuDoiDuoi: { body: '<html><body>khong phai anh</body></html>', type: 'image/png' },
    qua100kb: { body: phinhTo(), type: 'image/png' },
    qua2000px: { body: ihdrDoi(PNG, 20000, 20000), type: 'image/png' },
    chuyenHuong: { status: 302, headers: { location: `${khac.goc}logo.png` }, body: '' }
  };
  const may1 = {};
  try {
    for (const [ten, t] of Object.entries(ca)) may1[ten] = await may({ '/': trangVoiLogo('/logo.png'), '/logo.png': t });
    may1.khacMien = await may({ '/': trangVoiLogo(`http://localhost:${khac.port}/logo.png`) });
    const hs = {};
    for (const [ten, s] of Object.entries(may1)) hs[ten] = (await soi(s.goc, cfgBat)).hs.id;
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.logo WHERE ho_so_id = ANY($1::bigint[])`, [Object.values(hs)]), 0);
    for (const [ten, id] of Object.entries(hs)) {
      const r = await dongTH(id);
      assert.ok(r.logo.gia_tri?.endsWith('/logo.png'), `${ten}: giữ địa chỉ logo`);
      assert.equal(r.ten_hien_thi.gia_tri, 'Quán Mẫu', `${ten}: việc soi xong`);
    }
    for (const [ten, s] of Object.entries(may1)) assert.ok(taiLogoCuaMa(s) <= 1, `${ten}: tối đa 1 lần`);
    assert.equal(taiLogoCuaMa(may1.khacMien), 0);
    assert.equal(khac.log.length, 0, 'tên miền khác: 0 yêu cầu (kể cả theo chuyển hướng)');
    assert.equal(taiLogoCuaMa(may1.chuyenHuong), 1);
  } finally { khac.dong(); Object.values(may1).forEach((s) => s.dong()); }
});

test('P-61 (T-095): robots.txt cấm file logo → không tải; PNG hợp lệ sau đó (cùng tên miền, được phép) thì lưu; địa chỉ logo lưu đã bỏ tham số', opt, async () => {
  const cam = await may({ '/robots.txt': 'User-agent: *\nDisallow: /logo.png\n', '/': trangVoiLogo('/logo.png'), '/logo.png': { body: PNG, type: 'image/png' } });
  const duoc = await may({ '/': trangVoiLogo('/logo.png?v=1#x'), '/logo.png': { body: PNG, type: 'image/png' } });
  try {
    const a = await soi(cam.goc, cfgBat);
    assert.equal(taiLogoCuaMa(cam), 0);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.logo WHERE ho_so_id = $1', [a.hs.id]), 0);
    const b = await soi(duoc.goc, cfgBat);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.logo WHERE ho_so_id = $1', [b.hs.id]), 1);
    assert.equal((await dongTH(b.hs.id)).logo.gia_tri, `${duoc.goc}logo.png`, 'P-66b: địa chỉ logo bỏ tham số và phần sau dấu thăng');
    assert.equal(taiLogoCuaMa(duoc), 1, 'đã tải đúng đường dẫn đã cắt');
  } finally { cam.dong(); duoc.dong(); }
});

test('T-094/T-095: quét mã — hai file thương hiệu không lấy bytes từ Chrome, không chụp phần tử, không mở trang; không ký tự ẩn', () => {
  for (const f of ['thu-thuong-hieu.mjs', 'thuong-hieu.mjs']) {
    const m = readFileSync(new URL(`../../src/soi/${f}`, import.meta.url), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    assert.doesNotMatch(m, /response\.body|\.screenshot|page\.request|context\.request|\.goto\(|newPage|waitForResponse|route\.fetch/, f);
    assert.doesNotMatch(m, /console\.log/);
  }
  const t = readFileSync(new URL('../../src/soi/thu-thuong-hieu.mjs', import.meta.url), 'utf8');
  assert.match(t, /layHttp\(/); assert.match(t, /kiemTraDungKhan/); assert.match(t, /robotsCho/); assert.match(t, /nhip\.cho/);
  assert.doesNotMatch(t, /[\u0000-\u0008\u000B\u000C\u000E-\u001F​-‏‪-‮⁠-⁩﻿]/);
  assert.ok(readdirSync(new URL('../fixtures/web/', import.meta.url)).filter((x) => x.startsWith('thuong-hieu-')).length >= 3);
});

test('F-19 / 35 §3.8 a, b (T-105): docThuongHieuTho cắt số phần tử + độ dài ngay trong trang; soi hỏng sau khi tải logo rồi chạy lại không tải logo lần hai', opt, async () => {
  const tb = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const trang = await (await tb.newContext()).newPage();
    const ld = Array.from({ length: 100 }, (_, i) => `<script type="application/ld+json">{"@type":"Organization","name":"${'n'.repeat(5000)}${i}","logo":"/l${i}.png"}</script>`).join('');
    const icon = Array.from({ length: 100 }, (_, i) => `<link rel="icon" href="/i${i}.png">`).join('');
    await trang.setContent(`<html><head><title>${'t'.repeat(9000)}</title><meta name="description" content="${'m'.repeat(9000)}">${ld}${icon}</head><body></body></html>`);
    const { docThuongHieuTho } = await import('../../src/soi/thu-thuong-hieu.mjs');
    const tho = await docThuongHieuTho(trang, cfgGoc.thuong_hieu);
    assert.ok(tho.jsonLd.length <= 20 && tho.bieuTuong.length <= 20);
    assert.ok(tho.tieuDe.length <= 2000 && tho.moTa.length <= 2000 && tho.jsonLd.every((x) => x.name.length <= 2000));
  } finally { await tb.close(); }
  const s = await may({ '/': FIX('thuong-hieu-day-du'), '/logo.png': { body: PNG, type: 'image/png' } });
  try {
    const h = await hoSo(s.goc);
    for (let i = 0; i < 2; i++) { // lần hai mô phỏng "hỏng trước khi đánh dấu bước web xong": bước web chưa xong, bản sao logo đã có
      const b = await taoTrinhDuyet();
      try { await soiWeb(moi(b, cfgBat), { hoSoId: h.hs.id, cs: h.cs, ngayXem: NGAY }); } finally { await b.dong(); }
      await d.admin.query(`UPDATE scout.ho_so_soi SET buoc_da_xong = '{}'::jsonb WHERE id = $1`, [h.hs.id]);
    }
    assert.equal(taiLogoCuaMa(s), 1, 'đúng một lần tải file logo dù soi hai lần');
    assert.equal(await n_('SELECT count(*)::int n FROM scout.logo WHERE ho_so_id = $1', [h.hs.id]), 1);
  } finally { s.dong(); }
});

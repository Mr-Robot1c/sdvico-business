// T-031: `scout chay soi` — gom → soi web → bước AI → cổng lọc → chấm → Hoàn tất khi đầy đủ. Postgres tạm + máy chủ web giả (127.0.0.1 / localhost) + Chrome thật không giao diện.
// Không Google, không web thật, không `claude` (chayAi giả). Số điện thoại / email đều GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { chromium } from 'playwright';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napDiemScout, napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { NhipTenMien } from '../../src/chung/nhip-ten-mien.mjs';
import { DungKhanError } from '../../src/chung/dung-khan.mjs';
import { chaySoi } from '../../src/soi/chay-soi.mjs';
import { xetHoanTat, tienDoLuot } from '../../src/soi/tien-do.mjs';

process.env.SCOUT_HMAC_KEY = process.env.SCOUT_HMAC_KEY || 'khoa-thu-chay-soi-0123456789abcdef';
const opt = { skip: BO_QUA };
const cfg = napScout();
const cfgDiem = napDiemScout();
const cfgNganh = { ...napNganh('fnb'), nhom_nganh: 'pho_bien' }; // chủ chưa khai nhóm cho fnb thật; test tự khai
const NGAY = '2026-12-11';
let d; let dem = 0;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });
const n_ = async (sql, tham = []) => (await d.admin.query(sql, tham)).rows[0].n;

// Máy chủ web giả. `theoDoi` = bộ đếm dùng chung (đo đồng thời + thời điểm) cho các máy chủ cùng "tên miền".
function may(cauHinh, { theoDoi = null, tre = 0 } = {}) {
  const log = [];
  const s = http.createServer((q, r) => {
    const laTrang = !/^\/(robots\.txt|favicon\.ico)/.test(q.url);
    log.push({ phuongThuc: q.method, url: q.url, luc: Date.now() });
    if (laTrang && theoDoi) { theoDoi.dangMo++; theoDoi.toiDa = Math.max(theoDoi.toiDa, theoDoi.dangMo); theoDoi.luc.push(Date.now()); r.on('close', () => { theoDoi.dangMo--; }); }
    const t = cauHinh(q.url);
    const gui = () => { if (t == null) { r.statusCode = 404; return r.end('khong co'); } r.setHeader('content-type', t.startsWith('User-agent') ? 'text/plain' : 'text/html; charset=utf-8'); r.end(t); };
    if (laTrang && tre) setTimeout(gui, tre); else gui();
  });
  return new Promise((res) => s.listen(0, '127.0.0.1', () => res({ log, port: s.address().port, dong: () => { s.closeAllConnections?.(); s.close(); } })));
}
const trang = (than) => `<html><head><meta name="viewport" content="width=device-width"></head><body>${than}</body></html>`;
// Trang đủ để đi qua cổng lọc: hoạt động gần đây (W5 có ngày), kênh liên hệ công khai (email cùng tên miền).
const TRANG_TOT = (ten) => trang(`<h1>${ten}</h1><p>Khai trương chi nhánh mới ngày 20/11/2026. Liên hệ: lien-he@quan-mau.test</p><a href="/lien-he">Liên hệ</a>`);

function taoTrinhDuyet(thongKe = null, khiMoNguCanh = null) {
  return async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    return {
      async taoNguCanh(loai) {
        const o = loai === 'dien_thoai' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } };
        const ctx = await browser.newContext(o);
        if (loai === 'may_tinh' && thongKe) {
          thongKe.dangSoi++; thongKe.toiDa = Math.max(thongKe.toiDa, thongKe.dangSoi);
          const dong = ctx.close.bind(ctx); ctx.close = async () => { thongKe.dangSoi--; return dong(); };
        }
        if (loai === 'may_tinh') await khiMoNguCanh?.();
        return { ctx, dem: { biChan: 0, chuyenHuong: null } };
      },
      dong: () => browser.close()
    };
  };
}
const aiRong = async () => ({ ok: true, doi_tuong: { ket_luan: [] } });
const moiMacDinh = (extra = {}) => ({ cfg, cfgDiem, cfgNganh, kiem: async () => ({ ok: true }), mang: { laIp: () => true, congChoPhep: null }, nhip: new NhipTenMien({ khoangGiay: [0, 0] }), chayAi: aiRong, khoaHmac: 'khoa-thu-soi', ngayXem: NGAY, taoTrinhDuyet: taoTrinhDuyet(), ...extra });

async function luotScout({ mucTieu = null } = {}) {
  return (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham, muc_tieu_phut, ngay_mo) VALUES ('fnb','q3-hcm','[]','scout',$1, current_date - $2::int) RETURNING id`, [mucTieu, ++dem])).rows[0].id;
}
// Một doanh nghiệp (đã gom) + một cơ sở đã tìm xong với web_url. Trả { dn, cs }.
async function doanhNghiep(luotId, web, { ten = 'Quán mẫu', phanKhuc = 'nha-hang', gom = false } = {}) {
  const k = ++dem;
  const dn = gom ? null : (await d.admin.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh) VALUES ($1,'maps',$2,'fnb') RETURNING id`, [`maps:0xcs${k}`, ten])).rows[0].id;
  const cs = (await d.admin.query(
    `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, web_url, nganh, khu_vuc, luot_dau_tien_id, doanh_nghiep_id, tim_xong_luc, chi_tiet_luc)
     VALUES ($1,$2,$3,$4,10.77,106.68,$5,'fnb','q3-hcm',$6,$7, now(), now()) RETURNING id`, [`0xcs${k}`, ten, ten.toLowerCase(), `https://www.google.com/maps/place/cs${k}`, web, luotId, dn])).rows[0].id;
  await d.admin.query(`INSERT INTO scout.co_so_luot (luot_id, co_so_id, la_moi, phan_khuc) VALUES ($1,$2,true,$3)`, [luotId, cs, phanKhuc]);
  return { dn, cs };
}
const trangThaiDn = async (dn) => (await d.admin.query('SELECT trang_thai FROM scout.doanh_nghiep WHERE id = $1', [dn])).rows[0].trang_thai;
const hoSoCua = async (dn, luotId) => (await d.admin.query('SELECT * FROM scout.ho_so_soi WHERE doanh_nghiep_id = $1 AND luot_id = $2 ORDER BY lan DESC LIMIT 1', [dn, luotId])).rows[0];

test('T-031: soi một doanh nghiệp tới cùng — gom, soi web, cổng lọc, chấm, ghi lan_chay; không còn gì thì lượt Hoàn tất', opt, async () => {
  const s = await may(() => TRANG_TOT('Quán A'));
  try {
    const luotId = await luotScout();
    const { cs } = await doanhNghiep(luotId, `http://127.0.0.1:${s.port}/`, { gom: true }); // chưa thuộc doanh nghiệp nào: chaySoi phải gom
    const kq = await chaySoi(d.worker, { luotId, moi: moiMacDinh() });
    const dn = (await d.admin.query('SELECT doanh_nghiep_id FROM scout.co_so WHERE id = $1', [cs])).rows[0].doanh_nghiep_id;
    assert.ok(dn, 'đã gom');
    const hs = await hoSoCua(dn, luotId);
    assert.equal(hs.trang_thai_soi, 'soi đủ');
    assert.equal(await trangThaiDn(dn), 'Đã chấm', JSON.stringify(kq));
    assert.equal(await n_('SELECT count(*)::int n FROM scout.lan_cham WHERE ho_so_id = $1', [hs.id]), 1);
    assert.equal(kq.hoanTat, true);
    assert.equal((await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0].trang_thai, 'Hoàn tất');
    const lc = (await d.admin.query(`SELECT agent, ket_thuc_luc, ly_do_dung FROM scout.lan_chay WHERE luot_id = $1`, [luotId])).rows;
    assert.deepEqual(lc.map((x) => x.agent), ['soi']); assert.ok(lc[0].ket_thuc_luc); assert.match(lc[0].ly_do_dung, /Hoàn tất/);
    // AC-192 ở tầng lưu: nguồn chưa code ghi "chưa kiểm được", lý do 0 điểm là "nguồn chưa mở" chứ không phải "không rõ"
    assert.deepEqual(Object.values(hs.nguon).filter((v) => v === 'chua_kiem_duoc').length > 0, true);
    const ghi = (await d.admin.query('SELECT ghi_chu_tieu_chi FROM scout.lan_cham WHERE ho_so_id = $1', [hs.id])).rows[0].ghi_chu_tieu_chi;
    assert.equal(ghi.T6.ly_do, 'nguồn chưa mở');
  } finally { s.dong(); }
});

test('AC-178: nhiều luồng soi dùng CHUNG một bộ giữ nhịp — không lúc nào hai yêu cầu đồng thời tới cùng tên miền, hai yêu cầu liên tiếp cách ≥ 3 giây, không quá 2 doanh nghiệp đang soi', opt, async () => {
  const mienA = { dangMo: 0, toiDa: 0, luc: [] }; const mienB = { dangMo: 0, toiDa: 0, luc: [] };
  // 127.0.0.1 và localhost là HAI tên miền khác nhau (tenMien bỏ cổng): mỗi miền có hai doanh nghiệp ở hai máy chủ khác cổng. Thứ tự hàng đợi A1, A2, B1, B2: hai luồng cùng nhận hai doanh nghiệp của MỘT tên miền (luồng sau phải đợi), rồi A và B chạy song song.
  const a1 = await may(() => TRANG_TOT('A1'), { theoDoi: mienA, tre: 150 }), a2 = await may(() => TRANG_TOT('A2'), { theoDoi: mienA, tre: 150 });
  const b1 = await may(() => TRANG_TOT('B1'), { theoDoi: mienB, tre: 150 }), b2 = await may(() => TRANG_TOT('B2'), { theoDoi: mienB, tre: 150 });
  const thongKe = { dangSoi: 0, toiDa: 0 };
  try {
    const luotId = await luotScout();
    await doanhNghiep(luotId, `http://127.0.0.1:${a1.port}/`, { ten: 'A1' });
    await doanhNghiep(luotId, `http://127.0.0.1:${a2.port}/`, { ten: 'A2' });
    await doanhNghiep(luotId, `http://localhost:${b1.port}/`, { ten: 'B1' });
    await doanhNghiep(luotId, `http://localhost:${b2.port}/`, { ten: 'B2' });
    const kq = await chaySoi(d.worker, { luotId, moi: moiMacDinh({ soLuong: 2, nhip: new NhipTenMien({ khoangGiay: [3, 3] }), taoTrinhDuyet: taoTrinhDuyet(thongKe) }) });
    assert.equal(kq.soiXong, 4, JSON.stringify(kq));
    assert.equal(mienA.toiDa, 1, 'miền A: không có hai yêu cầu đồng thời');
    assert.equal(mienB.toiDa, 1, 'miền B: không có hai yêu cầu đồng thời');
    for (const m of [mienA, mienB]) {
      const t = [...m.luc].sort((x, y) => x - y);
      assert.ok(t.length >= 4, `đã đo ${t.length} yêu cầu`);
      for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 2800, `hai yêu cầu cách ${t[i] - t[i - 1]} ms`); // 3 giây trừ sai số hẹn giờ
    }
    assert.ok(thongKe.toiDa <= 2 && thongKe.toiDa >= 2, `số doanh nghiệp soi đồng thời tối đa ${thongKe.toiDa}`);
  } finally { for (const s of [a1, a2, b1, b2]) s.dong(); }
});

test('AC-182 + AC-183(đầu): hết thời gian của lần chạy KHÔNG cắt ngang doanh nghiệp đang soi — soi đủ cái đang làm, không nhận cái mới, lượt vẫn Đang chạy', opt, async () => {
  const sv = [await may(() => TRANG_TOT('S1')), await may(() => TRANG_TOT('S2')), await may(() => TRANG_TOT('S3'))];
  try {
    const luotId = await luotScout({ mucTieu: 30 });
    const dns = [];
    for (const [i, s] of sv.entries()) dns.push(await doanhNghiep(luotId, `http://127.0.0.1:${s.port}/`, { ten: `S${i + 1}` }));
    let t = 0;
    const kq = await chaySoi(d.worker, { luotId, toiDaPhut: 30, moi: moiMacDinh({ soLuong: 1, dongHo: () => t, taoTrinhDuyet: taoTrinhDuyet(null, async () => { t += 40 * 60_000; }) }) }); // mở trang của doanh nghiệp đầu thì đồng hồ nhảy qua phút 30
    assert.equal(kq.soiXong, 1);
    const hs = await hoSoCua(dns[0].dn, luotId);
    assert.equal(hs.trang_thai_soi, 'soi đủ'); assert.equal(await trangThaiDn(dns[0].dn), 'Đã chấm'); // không bị cắt ngang: soi đủ và chấm xong
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.ho_so_soi WHERE trang_thai_soi = 'soi đủ' AND luot_id = $1`, [luotId]), 1);
    assert.equal(sv[1].log.length + sv[2].log.length, 0, 'không mở trang nào của doanh nghiệp chưa nhận');
    assert.match(kq.lyDoDung, /hết thời gian của lần chạy/);
    const l = (await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0];
    assert.equal(l.trang_thai, 'Đang chạy', 'hết giờ không đổi trạng thái lượt; chưa đầy đủ nên chưa Hoàn tất');
    assert.equal(kq.tienDo.choSoi, 2);
  } finally { for (const s of sv) s.dong(); }
});

test('AC-182 (mục tiêu thời gian chỉ để báo cáo): lượt đã chạy vượt mục tiêu 30 phút vẫn chạy tiếp tới khi đầy đủ, ghi nhận "vượt thời gian mục tiêu", không đổi trạng thái vì lý do thời gian', opt, async () => {
  const s = await may(() => TRANG_TOT('V1'));
  try {
    const luotId = await luotScout({ mucTieu: 30 });
    await d.admin.query(`INSERT INTO scout.lan_chay (luot_id, agent, bat_dau_luc, ket_thuc_luc) VALUES ($1,'tim', now() - interval '80 minutes', now() - interval '30 minutes')`, [luotId]); // đã chạy 50 phút > 30
    await doanhNghiep(luotId, `http://127.0.0.1:${s.port}/`);
    const kq = await chaySoi(d.worker, { luotId, moi: moiMacDinh() });
    assert.equal(kq.soiXong, 1); assert.equal(kq.hoanTat, true);
    assert.equal(kq.thoiGian.vuotMucTieu, true); assert.ok(kq.thoiGian.chenhPhut > 15);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'vuot_muc_tieu'`, [luotId]), 1);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND (noi_dung ILIKE '%huỷ%' OR muc = 'loi')`, [luotId]), 0);
    assert.ok(!/thời gian/.test((await d.admin.query('SELECT ly_do_dung FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0].ly_do_dung ?? ''));
  } finally { s.dong(); }
});

test('AC-183: lượt chỉ Hoàn tất khi đầy đủ — P (8 nhánh xong + 2 dừng lợi suất, 7 doanh nghiệp soi đủ) Hoàn tất; Q (một soi dở) và R (một nhánh chưa kết thúc) vẫn Đang chạy', opt, async () => {
  const dung = async (loiSoi, nhanhCho) => {
    const luotId = await luotScout();
    for (let i = 0; i < 10; i++) {
      const tt = i < 8 ? 'xong' : 'bo_qua_loi_suat';
      await d.admin.query(`INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc, trang_thai) VALUES ($1,'nhà hàng',$2,0,10.77,10.78,106.68,106.69,15,'nha-hang',$3)`, [luotId, `o${i}`, i === 0 && nhanhCho ? 'cho' : tt]);
    }
    for (let i = 0; i < 7; i++) {
      const { dn } = await doanhNghiep(luotId, null, { ten: `P${i}` });
      const hs = (await d.admin.query(`INSERT INTO scout.ho_so_soi (doanh_nghiep_id, luot_id, trang_thai_soi, soi_du) VALUES ($1,$2,$3,$4) RETURNING id`, [dn, luotId, i === 0 && loiSoi ? 'soi dở' : 'soi đủ', !(i === 0 && loiSoi)])).rows[0];
      if (i > 1) await d.admin.query(`UPDATE scout.doanh_nghiep SET trang_thai = 'Không nhận', dieu_kien_khong_dat = '["N3"]' WHERE id = $1`, [dn]); // trạng thái cuối không phải chấm
      void hs;
    }
    return luotId;
  };
  const tt = async (id) => (await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [id])).rows[0].trang_thai;
  const P = await dung(false, false), Q = await dung(true, false), R = await dung(false, true);
  assert.equal((await xetHoanTat(d.worker, P)).hoanTat, true); assert.equal(await tt(P), 'Hoàn tất');
  assert.equal((await tienDoLuot(d.worker, P)).nhanhBoQua, 2);
  assert.equal((await xetHoanTat(d.worker, Q)).hoanTat, false); assert.equal(await tt(Q), 'Đang chạy');
  assert.equal((await xetHoanTat(d.worker, R)).hoanTat, false); assert.equal(await tt(R), 'Đang chạy');
  assert.equal((await tienDoLuot(d.worker, Q)).soiDo, 1);
  assert.equal((await tienDoLuot(d.worker, R)).nhanhConLai, 1);
});

test('AC-184 (chữ mới): dừng THẬT sau soi web, trước bước AI → lần hai chạy tiếp tới Hoàn tất: X (đã chấm) không có yêu cầu mạng / lời gọi AI nào; Y tải lại web trong trần 5 trang, đúng MỘT bộ W1–W8, W9 cũ được thay; không tạo trùng; nhánh quét không bị quét lại', opt, async () => {
  let pha = 1;
  const x = await may(() => TRANG_TOT('X'));
  const z = await may(() => TRANG_TOT('Z'));
  const y = await may((u) => {
    if (u !== '/') return trang('<h1>Đăng nhập</h1>');
    return trang(`<h1>Y</h1><p>Khai trương chi nhánh mới ngày 20/11/2026. Liên hệ: lien-he@quan-mau.test</p><a href="/${pha === 1 ? 'dang-nhap-cu' : 'dang-nhap-moi'}">Đăng nhập khách hàng</a><a href="/lien-he">Liên hệ</a>`);
  });
  try {
    const luotId = await luotScout();
    for (const o of ['o1', 'o2', 'o3']) await d.admin.query(`INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc, trang_thai, quet_luc) VALUES ($1,'nhà hàng',$2,0,10.77,10.78,106.68,106.69,15,'nha-hang','xong', now())`, [luotId, o]);
    const dX = await doanhNghiep(luotId, `http://127.0.0.1:${x.port}/`, { ten: 'X' });
    const dY = await doanhNghiep(luotId, `http://localhost:${y.port}/`, { ten: 'Y' });
    const dZ = await doanhNghiep(luotId, `http://127.0.0.1:${z.port}/`, { ten: 'Z' });
    // Công tắc dừng khẩn bật NGAY SAU khi nhật ký `soi_web` của Y được ghi (soiWeb vừa đánh dấu xong web) — tức dừng thật giữa soi web và bước AI. Trigger chỉ có ở DB tạm của test.
    await d.admin.query(`CREATE OR REPLACE FUNCTION scout.tam_dung_sau_web() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.loai = 'soi_web' AND NEW.luot_id = ${luotId} AND NEW.noi_dung LIKE 'hồ sơ ' || (SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id = ${dY.dn} AND luot_id = ${luotId} LIMIT 1) || ':%' THEN UPDATE scout.cau_hinh_chay SET dung_khan = true WHERE id = 1; END IF; RETURN NEW; END $$`);
    await d.admin.query('CREATE TRIGGER tam_dung_sau_web AFTER INSERT ON scout.nhat_ky FOR EACH ROW EXECUTE FUNCTION scout.tam_dung_sau_web()');
    let goiAi = 0;
    const dem2 = async () => { goiAi++; return { ok: true, doi_tuong: { ket_luan: [] } }; };
    const k1 = await chaySoi(d.worker, { luotId, moi: moiMacDinh({ soLuong: 1, chayAi: dem2 }) });
    assert.equal(k1.lyDoDung, 'công tắc dừng khẩn', JSON.stringify(k1));
    assert.equal(await trangThaiDn(dX.dn), 'Đã chấm');
    const hsY = await hoSoCua(dY.dn, luotId);
    assert.equal(hsY.trang_thai_soi, 'soi dở');
    assert.ok(hsY.buoc_da_xong?.web && !hsY.buoc_da_xong?.ai_trang_web, 'dừng THẬT giữa web và bước AI');
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.ket_luan WHERE ho_so_id = $1 AND ma = 'W9'`, [hsY.id]), 1);
    assert.equal(goiAi, 1, 'lần một: chỉ X gọi AI');
    const logX = x.log.length, logZ = z.log.length; // Z chưa được soi
    const nhatKyTim = await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND agent = 'tim'`, [luotId]);
    const logY1 = y.log.length;
    pha = 2; goiAi = 0;
    await d.admin.query('DROP TRIGGER tam_dung_sau_web ON scout.nhat_ky');
    await d.admin.query('UPDATE scout.cau_hinh_chay SET dung_khan = false WHERE id = 1');
    const k2 = await chaySoi(d.worker, { luotId, moi: moiMacDinh({ soLuong: 1, chayAi: dem2 }) });
    assert.equal(k2.hoanTat, true, JSON.stringify(k2));
    assert.equal(x.log.length, logX, 'X: không yêu cầu mạng nào ở lần hai');
    assert.equal(goiAi, 2, 'lần hai: AI chỉ cho Y và Z, không cho X');
    const yeuCauY = y.log.slice(logY1).map((l) => l.url).filter((u) => !/^\/(robots\.txt|favicon\.ico)/.test(u));
    const trangY = new Set(yeuCauY);
    assert.ok(yeuCauY.length <= 5, `Y: ${yeuCauY.length} lần tải trang (≤ 5)`);
    assert.ok(trangY.size >= 1 && trangY.size <= 5, `Y tải lại ${trangY.size} trang (≤ 5)`);
    assert.ok(z.log.length > logZ, 'Z được soi ở lần hai');
    for (const m of ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8']) assert.equal(await n_(`SELECT count(*)::int n FROM scout.ket_luan WHERE ho_so_id = $1 AND ma = $2`, [hsY.id, m]), 1, `đúng một dòng ${m} cho Y`);
    const w9 = (await d.admin.query(`SELECT link FROM scout.ket_luan WHERE ho_so_id = $1 AND ma = 'W9'`, [hsY.id])).rows.map((r) => r.link);
    assert.equal(w9.length, 1); assert.match(w9[0], /dang-nhap-moi|\/$/, 'W9 mới thay W9 cũ'); assert.ok(!w9.some((u) => /dang-nhap-cu/.test(u)));
    assert.equal(await n_('SELECT count(*)::int n FROM scout.ho_so_soi WHERE luot_id = $1', [luotId]), 3);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND agent = 'tim'`, [luotId]), nhatKyTim, 'không quét lại nhánh nào');
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'xong'`, [luotId]), 3);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.doanh_nghiep WHERE id = ANY($1)', [[dX.dn, dY.dn, dZ.dn]]), 3);
  } finally { for (const s of [x, y, z]) s.dong(); await d.admin.query('DROP TRIGGER IF EXISTS tam_dung_sau_web ON scout.nhat_ky'); await d.admin.query('UPDATE scout.cau_hinh_chay SET dung_khan = false WHERE id = 1'); }
});

test('AC-184 (phần Z — dựng lại trạng thái bằng admin): lần chạy thứ hai không làm lại phần đã xong — doanh nghiệp soi đủ không bị mở lại trang nào; hồ sơ dở sau khi web + AI xong chỉ chấm tiếp, không đo lại; không tạo trùng', opt, async () => {
  const sv = [await may(() => TRANG_TOT('R1')), await may(() => TRANG_TOT('R2')), await may(() => TRANG_TOT('R3'))];
  try {
    const luotId = await luotScout();
    const dns = [];
    for (const [i, s] of sv.entries()) dns.push(await doanhNghiep(luotId, `http://127.0.0.1:${s.port}/`, { ten: `R${i + 1}` }));
    const k1 = await chaySoi(d.worker, { luotId, moi: moiMacDinh() });
    assert.equal(k1.soiXong, 3);
    // dựng lại trạng thái "dừng giữa chừng sau khi web + AI đã xong, chưa chấm" cho doanh nghiệp thứ ba (admin: worker không được xoá lan_cham)
    const hs3 = await hoSoCua(dns[2].dn, luotId);
    await d.admin.query('DELETE FROM scout.lan_cham WHERE ho_so_id = $1', [hs3.id]);
    await d.admin.query(`UPDATE scout.ho_so_soi SET trang_thai_soi = 'soi dở', soi_du = false WHERE id = $1`, [hs3.id]);
    await d.admin.query(`UPDATE scout.doanh_nghiep SET trang_thai = 'Đã nhận' WHERE id = $1`, [dns[2].dn]);
    await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Đang chạy', hoan_tat_luc = NULL WHERE id = $1`, [luotId]);
    const truoc = sv.map((s) => s.log.length);
    const nKetLuan = await n_('SELECT count(*)::int n FROM scout.ket_luan WHERE ho_so_id = $1', [hs3.id]);
    const k2 = await chaySoi(d.worker, { luotId, moi: moiMacDinh() });
    assert.equal(k2.soiXong, 1);
    assert.deepEqual(sv.map((s) => s.log.length), truoc, 'lần hai không mở trang nào của ba doanh nghiệp');
    assert.equal(await n_('SELECT count(*)::int n FROM scout.ket_luan WHERE ho_so_id = $1', [hs3.id]), nKetLuan, 'không đo lại, không thêm kết luận');
    assert.equal((await hoSoCua(dns[2].dn, luotId)).trang_thai_soi, 'soi đủ'); assert.equal(await trangThaiDn(dns[2].dn), 'Đã chấm');
    assert.equal(await n_('SELECT count(*)::int n FROM scout.lan_cham WHERE ho_so_id = $1', [hs3.id]), 1);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.ho_so_soi WHERE luot_id = $1', [luotId]), 3, 'không tạo hồ sơ trùng');
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.doanh_nghiep d WHERE EXISTS (SELECT 1 FROM scout.co_so c WHERE c.doanh_nghiep_id = d.id AND c.luot_dau_tien_id = $1)`, [luotId]), 3);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND agent = 'tim'`, [luotId]), 0, 'soi không quét lại Maps');
    assert.equal(k2.hoanTat, true);
  } finally { for (const s of sv) s.dong(); }
});

test('AC-190 + hẹn thử lại: web chưa mở được → hẹn lần hai sau k2_thu_lai_sau_phut; lần hai vẫn hỏng → Chưa đủ dữ liệu; lượt có Chưa đủ dữ liệu / Không nhận / Đã loại vẫn Hoàn tất, bảng chỉ có doanh nghiệp Đã chấm', opt, async () => {
  const tot = [await may(() => TRANG_TOT('T1')), await may(() => TRANG_TOT('T2')), await may(() => TRANG_TOT('T3'))];
  const hong = await may(() => 'x'); const congHong = hong.port; hong.dong(); // cổng đóng
  try {
    const luotId = await luotScout();
    for (const [i, s] of tot.entries()) await doanhNghiep(luotId, `http://127.0.0.1:${s.port}/`, { ten: `T${i + 1}` });
    const chuaDu = await doanhNghiep(luotId, `http://127.0.0.1:${congHong}/`, { ten: 'Web hỏng' });
    const khongNhan = await doanhNghiep(luotId, null, { ten: 'Không nhận sẵn' });
    await d.admin.query(`UPDATE scout.doanh_nghiep SET trang_thai = 'Không nhận', dieu_kien_khong_dat = '["N3"]' WHERE id = $1`, [khongNhan.dn]);
    await d.admin.query(`INSERT INTO scout.ho_so_soi (doanh_nghiep_id, luot_id, trang_thai_soi, soi_du) VALUES ($1,$2,'soi đủ',true)`, [khongNhan.dn, luotId]);
    const daLoai = await doanhNghiep(luotId, null, { ten: 'Đã loại sẵn' });
    await d.admin.query(`UPDATE scout.doanh_nghiep SET trang_thai = 'Đã loại', ly_do_loai = 'L4' WHERE id = $1`, [daLoai.dn]);
    let t = 0; const nghi = [];
    const kq = await chaySoi(d.worker, { luotId, moi: moiMacDinh({ dongHo: () => t, ngu: async (ms) => { nghi.push(ms); t += ms; } }) });
    assert.equal(kq.choThuLai, 1, JSON.stringify(kq));
    assert.equal(nghi.length, 1); assert.ok(nghi[0] >= cfg.danh_gia.k2_thu_lai_sau_phut * 60_000, `đợi ${nghi[0]} ms`);
    assert.equal(await trangThaiDn(chuaDu.dn), 'Chưa đủ dữ liệu');
    assert.equal((await hoSoCua(chuaDu.dn, luotId)).trang_thai_soi, 'soi đủ', 'trạng thái cuối, không phải soi dở');
    assert.equal(kq.hoanTat, true);
    assert.equal((await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0].trang_thai, 'Hoàn tất');
    assert.equal(await n_('SELECT count(*)::int n FROM scout.v_bang_scout WHERE luot_id = $1', [luotId]), 3);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.lan_cham lc JOIN scout.ho_so_soi h ON h.id = lc.ho_so_id WHERE h.luot_id = $1 AND h.doanh_nghiep_id = ANY($2)`, [luotId, [chuaDu.dn, khongNhan.dn, daLoai.dn]]), 0, 'không có điểm scout');
    assert.equal(kq.tienDo.soiDo, 0);
  } finally { for (const s of tot) s.dong(); }
});

test('một doanh nghiệp lỗi không làm hỏng cả lượt: hồ sơ thành "soi dở", doanh nghiệp khác vẫn soi, lượt chưa Hoàn tất; chạy lại thì soi tiếp', opt, async () => {
  const sv = [await may(() => TRANG_TOT('E1')), await may(() => TRANG_TOT('E2'))];
  try {
    const luotId = await luotScout();
    const a = await doanhNghiep(luotId, `http://127.0.0.1:${sv[0].port}/`, { ten: 'E1' });
    const b = await doanhNghiep(luotId, `http://127.0.0.1:${sv[1].port}/`, { ten: 'E2' });
    let lan = 0;
    const aiHong = async () => { if (++lan === 1) throw new Error('claude chết giữa chừng'); return aiRong(); };
    const k1 = await chaySoi(d.worker, { luotId, moi: moiMacDinh({ soLuong: 1, chayAi: aiHong }) });
    assert.equal(k1.loi, 1); assert.equal(k1.soiXong, 1); assert.equal(k1.hoanTat, false);
    assert.equal((await hoSoCua(a.dn, luotId)).trang_thai_soi, 'soi dở'); assert.equal(await trangThaiDn(b.dn), 'Đã chấm');
    const k2 = await chaySoi(d.worker, { luotId, moi: moiMacDinh({ chayAi: aiRong }) });
    assert.equal(k2.soiXong, 1); assert.equal(k2.hoanTat, true);
    assert.equal(await trangThaiDn(a.dn), 'Đã chấm');
    assert.equal(await n_('SELECT count(*)::int n FROM scout.ho_so_soi WHERE luot_id = $1', [luotId]), 2);
  } finally { for (const s of sv) s.dong(); }
});

test('dừng khẩn: không mở trang nào, lượt không đổi trạng thái; từ chối lượt không phải scout / lượt không Đang chạy; hai lần chạy cùng lúc bị khoá advisory chặn', opt, async () => {
  const s = await may(() => TRANG_TOT('D1'));
  try {
    const luotId = await luotScout();
    await doanhNghiep(luotId, `http://127.0.0.1:${s.port}/`);
    await d.admin.query('UPDATE scout.cau_hinh_chay SET dung_khan = true WHERE id = 1');
    await assert.rejects(chaySoi(d.worker, { luotId, moi: moiMacDinh() }), (e) => e instanceof DungKhanError);
    await d.admin.query('UPDATE scout.cau_hinh_chay SET dung_khan = false WHERE id = 1');
    assert.equal(s.log.length, 0);
    const cu = (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham, ngay_mo) VALUES ('nha-khoa','q3-hcm','[]','co_hoi', current_date - $1::int) RETURNING id`, [++dem])).rows[0].id;
    assert.match((await chaySoi(d.worker, { luotId: cu, moi: moiMacDinh() })).lyDoDung, /không phải lượt scout/);
    await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = now(), ly_do_chan = 'thử' WHERE id = $1`, [luotId]);
    assert.match((await chaySoi(d.worker, { luotId, moi: moiMacDinh() })).lyDoDung, /không soi/);
    await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Đang chạy', bi_chan_luc = NULL, ly_do_chan = NULL WHERE id = $1`, [luotId]);
    const giu = await d.worker.connect();
    try {
      await giu.query(`SELECT pg_advisory_lock(hashtext('scout.chay.soi'))`);
      assert.match((await chaySoi(d.worker, { luotId, moi: moiMacDinh() })).lyDoDung, /khoá advisory/);
    } finally { await giu.query(`SELECT pg_advisory_unlock(hashtext('scout.chay.soi'))`); giu.release(); }
  } finally { s.dong(); }
});

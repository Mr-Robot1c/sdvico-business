// Luồng đầy đủ T-020…T-031 trên Maps giả + web giả: mở lượt (ngành thử có khai nhóm) → `chay tim` (quét, KHÔNG mở web, không tự Hoàn tất) → `chay soi` (gom, soi, AI giả, cổng lọc, chấm)
// → lượt Hoàn tất → bảng xếp hạng có hạng (xem / báo cáo / xác nhận). Postgres tạm; không Google, không web thật, không `claude`. Số điện thoại / email GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napDiemScout, napKhuVuc, napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { NhipTenMien } from '../../src/chung/nhip-ten-mien.mjs';
import { moLuot, luuTheDanhSach } from '../../src/tim/luu.mjs';
import { chayTim } from '../../src/tim/chay-tim.mjs';
import { chaySoi } from '../../src/soi/chay-soi.mjs';
import { layBangScout } from '../../src/soi/bang-scout.mjs';
import { xuatBaoCao } from '../../src/cli/lenh-bao-cao.mjs';
import { dongPhang, taoCsv } from '../../src/cli/lenh-xem.mjs';

process.env.SCOUT_HMAC_KEY = process.env.SCOUT_HMAC_KEY || 'khoa-thu-luong-day-du-0123456789ab';
const opt = { skip: BO_QUA };
const cfg = napScout();
const cfgKhuVuc = napKhuVuc('q3-hcm');
const cfgNganh = { ...napNganh('fnb'), nhom_nganh: 'pho_bien' }; // chủ chưa khai nhóm cho fnb thật; test tự khai
let d;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });

const trang = (than) => `<html><head><meta name="viewport" content="width=device-width"></head><body>${than}</body></html>`;
function may(cauHinh) {
  const log = [];
  const s = http.createServer((q, r) => { log.push(q.url); const t = cauHinh(q.url); if (t == null) { r.statusCode = 404; return r.end('khong co'); } r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(t); });
  return new Promise((res) => s.listen(0, '127.0.0.1', () => res({ log, port: s.address().port, dong: () => { s.closeAllConnections?.(); s.close(); } })));
}
const taoTrinhDuyet = async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  return {
    async taoNguCanh(loai) {
      const o = loai === 'dien_thoai' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } };
      return { ctx: await browser.newContext(o), dem: { biChan: 0, chuyenHuong: null } };
    },
    dong: () => browser.close()
  };
};

test('luồng đầy đủ: mở lượt → chay tim (Maps giả) → chay soi (web giả) → Hoàn tất → bảng xếp hạng có hạng + báo cáo HTML', opt, async () => {
  const webs = [await may(() => trang('<h1>Quán 1</h1><p>Khai trương chi nhánh mới ngày 20/11/2026. Liên hệ: lien-he@quan-mau.test</p>')),
    await may(() => trang('<h1>Quán 2</h1><p>Thông báo ngày 05/12/2026. Liên hệ: info@quan-hai.test</p>'))];
  try {
    // 1. mở lượt (ngành đã khai nhóm) — thu nhỏ hàng ô còn 4 ô, mỗi phân khúc một ô
    const r = await moLuot(d.worker, { nganh: 'fnb', khuVuc: 'q3-hcm', cfgNganh, cfgKhuVuc, cfgScout: cfg, mucTieuPhut: 30 });
    assert.equal(r.boCham, 'scout');
    const giu = (await d.admin.query(`SELECT DISTINCT ON (phan_khuc) id FROM scout.o_tim WHERE luot_id = $1 ORDER BY phan_khuc, id`, [r.luotId])).rows.map((x) => x.id);
    await d.admin.query('DELETE FROM scout.o_tim WHERE luot_id = $1 AND id <> ALL($2::bigint[])', [r.luotId, giu]);

    // 2. Agent 1 trên Maps giả: ô đầu tiên của mỗi phân khúc "thấy" 2 cơ sở; chi tiết cơ sở cũng giả (không mở trang nào)
    let ma = 0;
    const quetO = async (_c, o) => {
      for (let i = 0; i < 2; i++) {
        const k = ++ma;
        await luuTheDanhSach(d.worker, r.luotId, { ma: `0xfull${k}:0x${k}`, placeId: null, lat: 10.7731981, lng: 106.6887174, link: `https://www.google.com/maps/place/x/data=!1s${k}`, ten: `Quán ${o.phan_khuc} ${k}`, diemSao: 4.2, soDanhGia: 120, loaiHinh: 'nhà hàng', web: k % 3 === 0 ? null : `http://127.0.0.1:${webs[k % 2].port}/`, dongCuaVinhVien: false },
          { cfgNganh, cfgKhuVuc, nganh: 'fnb', khuVuc: 'q3-hcm', phanKhuc: o.phan_khuc });
      }
      await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now(), so_ket_qua = 2, so_trong_khu = 2, so_moi_ca_luot = 2 WHERE id = $1`, [o.id]);
    };
    const cfgTim = { ...cfg, gio_chay: { tu: '00:00', den: '24:00' }, maps: { ...cfg.maps, nghi_giua_truy_van_giay: [0, 0], nghi_giua_chi_tiet_giay: [0, 0], nghi_truy_van_gom_chi_tiet: false } };
    const xuLyCoSo = async (_ctx, cs) => { await d.worker.query('UPDATE scout.co_so SET tim_xong_luc = now(), chi_tiet_luc = now() WHERE id = $1', [cs.id]); };
    const tim = await chayTim(d.worker, { luotId: r.luotId, moi: { cfg: cfgTim, moTrinhDuyet: async () => ({ ctx: { close: async () => {} }, page: { isClosed: () => false } }), quetO, xuLyCoSo } });
    assert.match(tim.lyDoDung, /quét xong/);
    assert.equal((await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [r.luotId])).rows[0].trang_thai, 'Đang chạy', 'Agent 1 không tự Hoàn tất');
    assert.equal(webs[0].log.length + webs[1].log.length, 0, 'Agent 1 không mở web');
    assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.co_so WHERE luot_dau_tien_id = $1 AND doanh_nghiep_id IS NULL', [r.luotId])).rows[0].n, 8);

    // 3. Agent 2: gom + soi + chấm
    const aiRong = async () => ({ ok: true, doi_tuong: { ket_luan: [] } });
    const soi = await chaySoi(d.worker, { luotId: r.luotId, moi: { cfg: cfg, cfgNganh, cfgDiem: napDiemScout(), kiem: async () => ({ ok: true }), mang: { laIp: () => true, congChoPhep: null }, nhip: new NhipTenMien({ khoangGiay: [0, 0] }), chayAi: aiRong, khoaHmac: 'khoa-thu', ngayXem: '2026-12-11', taoTrinhDuyet } });
    assert.equal(soi.hoanTat, true, JSON.stringify({ ...soi, tienDo: soi.tienDo }));
    assert.equal((await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [r.luotId])).rows[0].trang_thai, 'Hoàn tất');
    assert.ok(webs[0].log.length + webs[1].log.length > 0, 'web đã được soi');

    // 4. bảng xếp hạng có hạng; mọi doanh nghiệp truy được (chấm / chưa đủ / không nhận / loại)
    const du = await layBangScout(d.worker, r.luotId);
    assert.equal(du.nhan, null);
    assert.ok(du.bang.length >= 1, 'có doanh nghiệp được chấm');
    assert.ok(du.bang.every((b) => ['A', 'B', 'C'].includes(b.hang) && Object.keys(b.tieuChi).length === 8));
    const tong = du.bang.length + du.chuaDuDuLieu.length + du.khongNhan.length + du.daLoai.length;
    assert.equal(tong, (await d.admin.query('SELECT count(DISTINCT doanh_nghiep_id)::int n FROM scout.co_so WHERE luot_dau_tien_id = $1', [r.luotId])).rows[0].n, 'không doanh nghiệp nào bị rơi khỏi báo cáo');
    assert.ok(taoCsv(du.bang.map((b) => dongPhang(b, false, du.nhan))).split('\n').length > 2);
    const f = await xuatBaoCao(d.worker, r.luotId, { thuMucXuat: mkdtempSync(join(tmpdir(), 'luong-')) });
    assert.match(readFileSync(f.file, 'utf8'), /bảng xếp hạng scout/);
    assert.ok(du.thoiGian.thucTePhut >= 0 && du.thoiGian.mucTieuPhut === 30);
  } finally { for (const s of webs) s.dong(); }
});

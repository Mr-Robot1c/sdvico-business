import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { taoDbTam, BO_QUA } from './_db.mjs';
import { xoaLienHeTheoCoSo, danhDauYeuCauXong } from '../../src/chung/xoa-don.mjs';
import { dauBam } from '../../src/chung/dau-bam.mjs';
import { themLienHe } from '../../src/tim/luu.mjs';

const KHOA = 'khoa-thu';
test('xoa-lien-he --co-so: xoá mọi liên hệ + ảnh của cơ sở, lưu dấu băm, yêu cầu CHƯA xong cho tới khi đánh dấu (đường hoàn tất)', { skip: BO_QUA }, async () => {
  const d = await taoDbTam();
  try {
    const { rows: [l] } = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa) VALUES ('nha-khoa','k','[]') RETURNING id`);
    const ins = (n) => d.admin.query(`INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id) VALUES ($1,'x',$1,'u',1,1,'nha-khoa','k',$2) RETURNING id`, [`m${n}`, l.id]);
    const a = (await ins(1)).rows[0].id, b = (await ins(2)).rows[0].id;
    for (const [id, sdt] of [[a, '+84900000071'], [a, '+842800000072'], [b, '+84900000073']]) await themLienHe(d.worker, { coSoId: id, loai: 'sdt', giaTri: sdt, loaiLienHe: 'co_the_ca_nhan', nguon: 'maps', url: 'u', khoaHmac: KHOA });
    const anh = mkdtempSync(join(tmpdir(), 'anh-')); mkdirSync(join(anh, String(a))); writeFileSync(join(anh, String(a), 'x.png'), 'x'); mkdirSync(join(anh, String(b))); writeFileSync(join(anh, String(b), 'x.png'), 'x');
    const kq = await xoaLienHeTheoCoSo(d.worker, a, { khoaHmac: KHOA, thuMucAnh: anh });
    assert.equal(kq.lienHeDaXoa, 2); assert.equal(kq.coSo, 1);
    assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.lien_he WHERE co_so_id = $1', [a])).rows[0].n, 0);
    assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.lien_he WHERE co_so_id = $1', [b])).rows[0].n, 1); // cơ sở khác nguyên vẹn
    assert.equal((await d.admin.query('SELECT co_khong_lien_he FROM scout.co_so WHERE id = $1', [a])).rows[0].co_khong_lien_he, true);
    assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.dau_bam_xoa WHERE dau_bam = $1', [dauBam('+84900000071', KHOA)])).rows[0].n, 1);
    assert.ok(!existsSync(join(anh, String(a)))); assert.ok(existsSync(join(anh, String(b))));
    assert.equal((await d.admin.query('SELECT xong_luc FROM scout.yeu_cau_xoa WHERE id = $1', [kq.yeuCauId])).rows[0].xong_luc, null);
    await danhDauYeuCauXong(d.worker, kq.yeuCauId);
    assert.ok((await d.admin.query('SELECT xong_luc FROM scout.yeu_cau_xoa WHERE id = $1', [kq.yeuCauId])).rows[0].xong_luc);
    await assert.rejects(xoaLienHeTheoCoSo(d.worker, 9999, { khoaHmac: KHOA }), /Không có cơ sở/);
  } finally { await d.bo(); }
});

test('R21: go-lien-he-sai-nguon gỡ liên hệ trích từ tên miền lạ; giữ liên hệ cùng tên miền web, liên hệ từ Maps; không đặt cờ không-liên-hệ', { skip: BO_QUA }, async () => {
  const { goLienHeSaiNguon } = await import('../../src/chung/xoa-don.mjs');
  const d = await taoDbTam();
  try {
    const { rows: [l] } = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa) VALUES ('nha-khoa','k','[]') RETURNING id`);
    const { rows: [c] } = await d.admin.query(`INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, web_url) VALUES ('m1','x','x','u',1,1,'nha-khoa','k',$1,'https://www.nhakhoa-a.com/trang') RETURNING id`, [l.id]);
    const them = (gt, nguon) => themLienHe(d.worker, { coSoId: c.id, loai: 'email', giaTri: gt, loaiLienHe: 'co_so', nguon: 'web', url: nguon, khoaHmac: KHOA });
    await them('info@lạ.info'.replace('ạ', 'a'), 'https://crypto-top10.ru/');
    await them('ok@nhakhoa-a.com', 'https://nhakhoa-a.com/lien-he');
    await them('maps@nhakhoa-a.com', 'https://www.google.com/maps/place/x');
    assert.deepEqual(await goLienHeSaiNguon(d.worker, 'crypto-top10.ru'), { soLienHe: 1, soCoSo: 1 }); // mặc định chỉ đếm
    assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.lien_he')).rows[0].n, 3); // --thu không xoá
    assert.deepEqual(await goLienHeSaiNguon(d.worker, 'crypto-top10.ru', { thu: false }), { soLienHe: 1, soCoSo: 1 });
    assert.deepEqual((await d.admin.query('SELECT gia_tri FROM scout.lien_he ORDER BY gia_tri')).rows.map((r) => r.gia_tri), ['maps@nhakhoa-a.com', 'ok@nhakhoa-a.com']);
    assert.equal((await d.admin.query('SELECT co_khong_lien_he FROM scout.co_so WHERE id = $1', [c.id])).rows[0].co_khong_lien_he, false);
    for (const m of ['nhakhoa-a.com', 'google.com', 'www.facebook.com', 'maps.google.com.vn', 'zalo.me', 'x.blogspot.com']) await assert.rejects(goLienHeSaiNguon(d.worker, m, { thu: false }), /nguồn|không gỡ/, m); // web cơ sở, Maps, mạng xã hội: từ chối cả khi xác nhận
    assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.lien_he')).rows[0].n, 2);
    await assert.rejects(goLienHeSaiNguon(d.worker, 'x;drop'), /không hợp lệ/);
  } finally { await d.bo(); }
});

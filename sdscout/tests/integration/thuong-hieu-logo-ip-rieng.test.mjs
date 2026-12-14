// T-106 (F-003, 37 P-61/P-64): ĐƯỜNG tải logo `taiLogo` với chốt IP THẬT (laIpCongCong, KHÔNG tiêm laIp cho qua).
// Tên miền của logo phân giải (bộ phân giải TIÊM, không gọi DNS thật) về IP riêng → bị chặn: 0 yêu cầu tới máy chủ cục bộ, 0 byte lưu, không dòng scout.logo.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napScout } from '../../src/chung/cau-hinh.mjs';
import { NhipTenMien } from '../../src/chung/nhip-ten-mien.mjs';
import { taiLogo } from '../../src/soi/thu-thuong-hieu.mjs';
import { taoPng } from '../../src/day/png-mau.mjs';

const opt = { skip: BO_QUA };
const cfgGoc = napScout();
const cfgBat = { ...cfgGoc, thuong_hieu: { ...cfgGoc.thuong_hieu, tai_logo: true } };
const CHO_PHEP = async () => ({ ok: true });
let d;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });

function may(xuLy) {
  const log = [];
  const s = http.createServer((q, r) => { log.push(`${q.method} ${q.url}`); xuLy(q, r); });
  return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok({ log, port: s.address().port, dong: () => { s.closeAllConnections?.(); s.close(); } })));
}
const lookupVe = (ip) => async () => [{ address: ip, family: 4 }];
const E = (mang) => ({ pool: d.worker, cfg: cfgBat, nhip: new NhipTenMien({ khoangGiay: [0, 0] }), kiem: CHO_PHEP, mang });
const demLogo = async () => Number((await d.admin.query('SELECT count(*) AS n FROM scout.logo')).rows[0].n);

for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.0.9', '172.16.5.5']) {
  test(`P-64 / AC-262: tên miền của logo trỏ ${ip} → taiLogo bị chặn ở chốt IP thật, 0 yêu cầu tới máy chủ cục bộ, 0 byte lưu`, opt, async () => {
    const s = await may((q, r) => { r.setHeader('content-type', 'image/png'); r.end(taoPng(16, 16)); });
    try {
      // chỉ truyền lookup + bỏ giới hạn cổng (máy chủ giả ở cổng ngẫu nhiên); KHÔNG truyền laIp → chốt thật laIpCongCong chạy
      const mang = { lookup: lookupVe(ip), congChoPhep: null };
      assert.equal(mang.laIp, undefined);
      const web = `http://logo-rieng.test:${s.port}/`;
      const kq = await taiLogo(E(mang), { logoUrl: `${web}logo.png`, web });
      assert.equal(kq.anh, null, 'không có bytes nào');
      assert.equal(kq.lyDo, 'loi_tai');
      assert.deepEqual(s.log, [], `máy chủ cục bộ không nhận yêu cầu nào (kể cả robots.txt): ${s.log}`);
      assert.equal(await demLogo(), 0, 'không dòng scout.logo');
    } finally { s.dong(); }
  });
}

test('P-64: IP literal riêng trong địa chỉ logo (cùng "tên miền" 127.0.0.1) → bị chặn trước khi nối, 0 yêu cầu', opt, async () => {
  const s = await may((q, r) => r.end(taoPng(16, 16)));
  try {
    const web = `http://127.0.0.1:${s.port}/`;
    const kq = await taiLogo(E({ congChoPhep: null }), { logoUrl: `${web}logo.png`, web });
    assert.equal(kq.anh, null); assert.equal(kq.lyDo, 'loi_tai'); assert.deepEqual(s.log, []); assert.equal(await demLogo(), 0);
  } finally { s.dong(); }
});

test('P-61 / AC-262: logo trả 302 về địa chỉ nội bộ → KHÔNG theo chuyển hướng: máy chủ đích nội bộ nhận 0 yêu cầu, 0 byte lưu', opt, async () => {
  const noiBo = await may((q, r) => r.end('bi-mat-noi-bo'));
  const web = await may((q, r) => {
    if (q.url === '/logo.png') { r.statusCode = 302; r.setHeader('location', `http://127.0.0.1:${noiBo.port}/bi-mat`); return r.end(); }
    r.statusCode = 404; r.end();
  });
  try {
    // Bước đầu tới máy chủ giả (127.0.0.1) phải thông để tới được 302, nên ca NÀY tiêm laIp cho 127.0.0.1; thứ cần chứng minh là KHÔNG nối bước hai.
    const kq = await taiLogo(E({ laIp: (ip) => ip === '127.0.0.1', congChoPhep: null }), { logoUrl: `http://127.0.0.1:${web.port}/logo.png`, web: `http://127.0.0.1:${web.port}/` });
    assert.equal(kq.anh, null); assert.equal(kq.lyDo, 'ma_tra_loi'); assert.equal(kq.daTai, true);
    assert.equal(web.log.filter((l) => l === 'GET /logo.png').length, 1, 'đúng MỘT lần tải, không thử lại');
    assert.deepEqual(noiBo.log, [], 'địa chỉ nội bộ của Location không bị nối');
    assert.equal(await demLogo(), 0);
  } finally { web.dong(); noiBo.dong(); }
});

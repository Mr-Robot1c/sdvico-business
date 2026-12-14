// Kiểm tĩnh trên chính repo: cổng DB, bí mật, công cụ lách chặn, nhịp, lệnh xác nhận RED.
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';
import { khoangNgauNhien } from '../../src/chung/trinh-duyet.mjs';
import { napScout } from '../../src/chung/cau-hinh.mjs';

const GOC = fileURLToPath(new URL('../..', import.meta.url));
const doc = (p) => readFileSync(join(GOC, p), 'utf8');
function dsFile(thuMuc, ra = []) {
  for (const t of readdirSync(thuMuc, { withFileTypes: true })) {
    if (['node_modules', '.git', 'data', '.claude', 'fixtures'].includes(t.name)) continue;
    const p = join(thuMuc, t.name);
    if (t.isDirectory()) dsFile(p, ra); else if (statSync(p).size < 2_000_000) ra.push(p);
  }
  return ra;
}
const fileRepo = dsFile(GOC).filter((p) => !/\/docs\//.test(p) || /\/docs\/app-map\/ops\//.test(p));

test('AC-67: compose chỉ bind 127.0.0.1, cổng khác 5432/6543, không mật khẩu viết thẳng', () => {
  const c = doc('ops/docker-compose.yml');
  const ports = [...c.matchAll(/^\s*-\s*"([^"\n]*:5432)"\s*$/gm)].map((m) => m[1]);
  assert.ok(ports.length >= 1);
  for (const p of ports) assert.match(p, /^127\.0\.0\.1:\$\{SCOUT_DB_PORT:-55432\}:5432$/); // chỉ loopback, cổng mặc định 55432 (không phải 5432/6543)
  assert.ok(!/0\.0\.0\.0/.test(c));
  assert.match(c, /POSTGRES_PASSWORD: \$\{SCOUT_DB_ADMIN_PASSWORD:\?/); // chỉ qua biến từ file env ngoài repo
});

test('AC-67: không file nào trong repo chứa chuỗi nối có mật khẩu hoặc khoá bí mật viết thẳng', () => {
  const chuoiNoi = new RegExp(String.raw`(postgres(?:ql)?|mysql|mongodb)://[^\s:/@]+:[^\s@/]+@`, 'i');
  const matKhauThang = /(PASSWORD|HMAC_KEY|SECRET)\s*[:=]\s*["']?(?!\$\{|doi-thanh|process\.env|canBiMat|\s|["'`])[A-Za-z0-9+/_-]{8,}/;
  const loi = [];
  for (const f of fileRepo) {
    if (/\.env\.example$/.test(f)) continue;
    const s = readFileSync(f, 'utf8');
    if (chuoiNoi.test(s)) loi.push(`${relative(GOC, f)}: chuỗi nối có mật khẩu`);
    if (matKhauThang.test(s) && !/\/tests\//.test(f)) loi.push(`${relative(GOC, f)}: mật khẩu/khoá viết thẳng`);
  }
  assert.deepEqual(loi, []);
  const ex = doc('.env.example');
  assert.ok(!/=[A-Za-z0-9]{20,}\s*$/m.test(ex), '.env.example chỉ có giá trị giả');
});

test('AC-84: không phụ thuộc/lời gọi công cụ lách chặn; không khai proxy', () => {
  const pkg = JSON.parse(doc('package.json'));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['pg', 'playwright']);
  assert.ok(!pkg.devDependencies);
  const cam = /(2captcha|anti-?captcha|capsolver|puppeteer-extra|playwright-extra|stealth|proxy-chain|rotating-proxy|luminati|brightdata)/i;
  for (const f of fileRepo.filter((p) => /\/(src|config|ops)\//.test(p) || /package\.json$/.test(p))) {
    assert.ok(!cam.test(readFileSync(f, 'utf8')), `${relative(GOC, f)} nhắc công cụ lách chặn`);
  }
  for (const f of fileRepo.filter((p) => /\/src\//.test(p))) {
    assert.ok(!/\bproxy\s*:\s*[{'"`]/.test(readFileSync(f, 'utf8')), `${relative(GOC, f)} khai proxy`);
  }
});

test('AC-80: khoảng nghỉ chi tiết trong 5–15 giây, ngẫu nhiên (không cố định)', () => {
  const cfg = napScout().maps;
  assert.deepEqual(cfg.nghi_giua_chi_tiet_giay, [5, 15]);
  const mau = Array.from({ length: 500 }, () => khoangNgauNhien(cfg.nghi_giua_chi_tiet_giay));
  assert.ok(Math.min(...mau) >= 5 && Math.max(...mau) <= 15);
  assert.ok(new Set(mau.map((x) => x.toFixed(3))).size > 100);
  assert.equal(khoangNgauNhien([5, 15], () => 0), 5);
  assert.equal(khoangNgauNhien([5, 15], () => 1), 15);
  assert.ok(cfg.nghi_giua_truy_van_giay[0] >= 30 && cfg.tran_truy_van_moi_gio <= 30 && cfg.tran_chi_tiet_moi_ngay <= 400);
});

test('trần nhịp theo ADR 0002 nằm trong config (không viết cứng trong src/)', () => {
  const c = napScout();
  assert.deepEqual([c.gio_chay.tu, c.gio_chay.den], ['08:00', '21:00']);
  assert.equal(c.sao_luu.so_ban_giu, 14);
});

test('tier RED: scout db migrate --lui bị TỪ CHỐI nếu không gõ lại tên DB, kể cả khi gõ sai (không kết nối DB)', () => {
  const env = join(mkdtempSync(join(tmpdir(), 'env-')), '.env');
  writeFileSync(env, 'SCOUT_DB_NAME=db_thu\nSCOUT_DB_ADMIN_PASSWORD=gia\nSCOUT_DB_WORKER_PASSWORD=gia\nSCOUT_DB_PORT=1\n');
  const chay = (...a) => {
    try { execFileSync(process.execPath, [join(GOC, 'src/cli/scout.mjs'), 'db', 'migrate', ...a], { env: { PATH: process.env.PATH, SCOUT_ENV_FILE: env }, stdio: 'pipe' }); return { ma: 0 }; } catch (e) { return { ma: e.status, loi: String(e.stderr) }; }
  };
  for (const a of [['--lui'], ['--lui', '2'], ['--lui', '1', '--xac-nhan', 'sai']]) {
    const r = chay(...a);
    assert.equal(r.ma, 1, a.join(' '));
    assert.match(r.loi, /TỪ CHỐI.*--xac-nhan db_thu/s);
  }
});

test('mật khẩu admin chỉ nạp cho `scout db`; lệnh khác không thấy; Chrome không nhận biến SCOUT_*', async () => {
  const env = join(mkdtempSync(join(tmpdir(), 'env-')), '.env');
  writeFileSync(env, 'SCOUT_DB_ADMIN_PASSWORD=admin-gia\nSCOUT_DB_WORKER_PASSWORD=worker-gia\nSCOUT_HMAC_KEY=khoa-gia\n');
  const doc_ = (cmd) => execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { napEnv, moiTruongSach } from ${JSON.stringify(new URL('../../src/chung/env.mjs', import.meta.url).href)};
    napEnv({ admin: ${cmd} }); console.log(JSON.stringify({ a: !!process.env.SCOUT_DB_ADMIN_PASSWORD, w: !!process.env.SCOUT_DB_WORKER_PASSWORD, chrome: Object.keys(moiTruongSach()).filter((k) => k.startsWith('SCOUT_')) }));`],
  { env: { PATH: process.env.PATH, SCOUT_ENV_FILE: env } }).toString();
  assert.deepEqual(JSON.parse(doc_(false)), { a: false, w: true, chrome: [] });
  assert.deepEqual(JSON.parse(doc_(true)), { a: true, w: true, chrome: [] });
});

test('SCOUT_DATA_DIR mặc định neo vào gốc repo, không theo cwd', () => {
  const kq = execFileSync(process.execPath, ['--input-type=module', '-e', `import { thuMucDuLieu } from ${JSON.stringify(new URL('../../src/chung/env.mjs', import.meta.url).href)}; console.log(thuMucDuLieu())`],
    { cwd: tmpdir(), env: { PATH: process.env.PATH } }).toString().trim();
  assert.equal(kq, join(GOC, 'data'));
});

test('migration SQL: mỗi bản lên có bản lùi; không DELETE co_so cho worker', () => {
  const ds = readdirSync(join(GOC, 'db/migrations'));
  for (const f of ds.filter((x) => x.endsWith('.up.sql'))) assert.ok(ds.includes(f.replace('.up.sql', '.down.sql')), `${f} thiếu bản lùi`);
  const sql = ds.map((f) => doc(`db/migrations/${f}`)).join('\n');
  assert.ok(!/GRANT[^;]*DELETE[^;]*scout\.co_so\b(?!_)/i.test(sql));
  assert.ok(!/SUPERUSER|CREATEROLE|CREATEDB/i.test(sql.replace(/--.*$/gm, '')) , 'role worker không đặc quyền');
});

// `claude` GIẢ cho test: ghi lại môi trường/đối số/cwd/stdin của tiến trình bước AI rồi trả kết quả theo chế độ. Dùng: node claude-gia.mjs <chế độ> <file-ghi> [cờ của claude...]
import { readdirSync, appendFileSync, writeFileSync } from 'node:fs';
const [, , che, ghi, ...argv] = process.argv;
let vao = '';
process.stdin.on('data', (d) => { vao += d; });
process.stdin.on('end', () => {
  appendFileSync(ghi, JSON.stringify({ env: process.env, cwd: process.cwd(), filesLucBatDau: readdirSync(process.cwd()), argv, vao }) + '\n');
  const tra = (result) => console.log(JSON.stringify({ type: 'result', is_error: false, result }));
  if (che === 'ok') tra('{"dau_hieu":[{"loai":"chi_nhanh","gia_tri":5,"url":"https://a.test/","trich":"5 chi nhánh"}]}');
  else if (che === 'rao') tra('```json\n{"dau_hieu":[]}\n```');
  else if (che === 'json-hong') tra('đây không phải json');
  else if (che === 'loi') console.log(JSON.stringify({ type: 'result', is_error: true, api_error: 'rate_limit', result: 'limit' }));
  else if (che === 'tao-file') { writeFileSync('moi.txt', 'x'); tra('{"dau_hieu":[]}'); }
  else if (che === 'treo') setTimeout(() => tra('{"dau_hieu":[]}'), 60_000);
});

// Báo cáo HTML MỘT FILE tự chứa cho lượt scout (T-029): không tải gì từ mạng (CSP default-src 'none'), không script, không thư viện.
// HÀM THUẦN: dungBaoCao(du) -> chuỗi HTML; du = kết quả của layBangScout (src/soi/bang-scout.mjs). Mọi chữ lấy từ web/Maps (tên, URL, trích) là DỮ LIỆU KHÔNG TIN CẬY: luôn qua esc(); href chỉ http/https.
// Bản rút gọn KHÔNG có W9 và liên hệ (AC-181); bản đầy đủ (du.dayDu) có, chỉ ghi ra file quyền 600.
import { TIEU_CHI } from '../soi/bang-scout.mjs';
import { dongThoiGian, dongOLoi, dongChotSom } from './lenh-xem.mjs';
import { dongTinhTrangQuet } from '../soi/tinh-trang-quet.mjs';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
// Chỉ cho http/https; mọi thứ khác (javascript:, data:, vbscript:, file:, chuỗi hỏng) -> null (không tạo liên kết)
export function hrefAnToan(u) {
  try { const x = new URL(String(u ?? '').trim()); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; }
}
const lienKet = (u, chu) => { const h = hrefAnToan(u); return h ? `<a href="${esc(h)}" rel="noopener noreferrer" target="_blank">${esc(chu)}</a>` : esc(chu); };
const dem = (b, h) => b.filter((x) => x.hang === h && !x.choXemLai).length;

export function dungBaoCao(du) {
  const { luot, nhan, tienDo, thoiGian, bang, chuaDuDuLieu, khongNhan, daLoai, dayDu, nhanhDungLoiSuat = [] } = du;
  const cho = bang.filter((b) => b.choXemLai);
  const hangO = (b) => (b.choXemLai ? 'A (chờ xem lại)' : b.hang);
  const hang = bang.map((b) => `<tr>
<td>${esc(hangO(b))}</td><td><b>${esc(b.ten)}</b>${b.ghiChuXacNhan ? `<div class="sm muted">${esc(b.ghiChuXacNhan)}</div>` : ''}</td><td>${esc(b.phanKhuc ?? '')}</td><td class="num"><b>${esc(b.diem)}</b></td>
${TIEU_CHI.map((m) => `<td class="num" title="${esc(b.tieuChi[m].ly_do ?? '')}">${esc(b.tieuChi[m].diem)}${b.tieuChi[m].diem === 0 && b.tieuChi[m].ly_do ? `<div class="sm muted">${esc(b.tieuChi[m].ly_do)}</div>` : ''}</td>`).join('')}
<td class="num">${esc(b.soTrucTiep)}/${esc(b.soSuyLuan)}/${esc(b.soKhongRo)}</td><td class="sm">${esc(b.nguonThieu.join(', '))}</td>
${dayDu ? `<td class="sm">${(b.w9 ?? []).map((x) => `<div>${lienKet(x.link, x.gia_tri ?? x.link ?? '')}</div>`).join('')}</td><td class="sm">${(b.lienHe ?? []).map((x) => `<div>${esc(x.loai)}: ${esc(x.gia_tri)}${x.chiNguoiGoi ? ' <b>[chỉ người gọi]</b>' : ''}</div>`).join('')}</td>` : ''}</tr>`).join('');
  const chotSom = luot.trangThai === 'Chốt sớm' || String(nhan ?? '').startsWith('đang chốt');
  const khoiChot = chotSom ? `<div class="note" role="status">${dongChotSom(du).map((d, i) => (i === 0 ? `<b>${esc(d.replace(/^\*\*\* | \*\*\*$/g, ''))}</b>` : `<div>${esc(d)}</div>`)).join('')}</div>` : '';
  const khoiNhan = chotSom ? khoiChot : nhan ? `<div class="note" role="status"><b>${esc(nhan)}</b>: còn ${tienDo.nhanhConLai} nhánh quét, ${tienDo.soiDo} doanh nghiệp soi dở, ${tienDo.choSoi} chờ soi.
<table class="mini"><thead><tr><th>Phân khúc</th><th class="num">Nhánh quét còn lại</th><th class="num">Soi dở</th><th class="num">Chờ soi</th></tr></thead><tbody>${Object.entries(tienDo.theoPhanKhuc).map(([k, v]) => `<tr><td>${esc(k || '(không phân khúc)')}</td><td class="num">${v.nhanhConLai}</td><td class="num">${v.soiDo}</td><td class="num">${v.choSoi}</td></tr>`).join('')}</tbody></table></div>` : '';
  const ds = (tieuDe, mang, cot) => (mang.length ? `<div class="card"><h2>${esc(tieuDe)} (${mang.length})</h2><ul>${mang.map((x) => `<li><b>${esc(x.ten)}</b> — ${esc(cot(x))}</li>`).join('')}</ul></div>` : '');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>SDScout — lượt ${esc(luot.id)} — ${esc(luot.nganh)} ${esc(luot.khuVuc)}</title>
<style>
:root{--plane:#f9f9f9;--surface:#fff;--ink:#191919;--ink2:#5a5a5a;--grid:#e0e0e0;--warn:#b7791f;--warnbg:#fff6dd;--link:#1d5fb8}
@media (prefers-color-scheme:dark){:root{--plane:#0b0b0b;--surface:#191919;--ink:#efefef;--ink2:#a8a8a8;--grid:#333;--warn:#fbb315;--warnbg:#3a2f0c;--link:#6fb1ff}}
*{box-sizing:border-box}body{margin:0;background:var(--plane);color:var(--ink);font:15px/1.5 -apple-system,"Segoe UI",Roboto,Arial,sans-serif}
main{max-width:1200px;margin:0 auto;padding:28px 20px 60px}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:0 0 8px}.sub,.muted{color:var(--ink2)}.sm{font-size:12.5px}
.card{background:var(--surface);border:1px solid var(--grid);border-radius:12px;padding:16px 20px;margin-bottom:16px}
.tiles{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px}.tile{background:var(--surface);border:1px solid var(--grid);border-radius:12px;padding:12px 16px;min-width:130px}.tile b{display:block;font-size:28px;font-variant-numeric:tabular-nums}.tile span{color:var(--ink2);font-size:13px}
.note{background:var(--warnbg);border-left:4px solid var(--warn);border-radius:8px;padding:12px 16px;margin-bottom:16px}
.tw{overflow-x:auto}.tw:focus-visible{outline:2px solid var(--link);outline-offset:2px}table{border-collapse:collapse;width:100%;font-size:13.5px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--grid);vertical-align:top}th{font-size:12px;color:var(--ink2)}td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.mini{width:auto;margin-top:8px}a{color:var(--link)}a:focus-visible{outline:2px solid var(--link);outline-offset:2px}
</style></head><body><main>
<h1>${esc(luot.nganh)} ${esc(luot.khuVuc)} — bảng xếp hạng scout</h1>
<p class="sub">SDScout · lượt ${esc(luot.id)} · ${esc(luot.trangThai)} · ${dayDu ? 'bản ĐẦY ĐỦ (có W9 và liên hệ; không chuyển tiếp)' : 'bản rút gọn (không W9, không liên hệ)'}</p>
${du.dayTrang ? `<p class="sub">${esc(du.dayTrang)}</p>` : ''}
${khoiNhan}
${cho.length ? `<div class="note" role="status"><b>${cho.length} doanh nghiệp hạng A đang chờ chủ xem lại</b> (chưa vào danh sách A): ${cho.map((b) => esc(`${b.ten} (mã ${b.doanhNghiepId})`)).join('; ')}. Lệnh: <code>scout xac-nhan ${esc(luot.id)} &lt;mã&gt; [--bac --ghi-chu "…"]</code></div>` : ''}
<div class="tiles"><div class="tile"><b>${dem(bang, 'A')}</b><span>hạng A</span></div><div class="tile"><b>${dem(bang, 'B')}</b><span>hạng B</span></div><div class="tile"><b>${dem(bang, 'C')}</b><span>hạng C</span></div>
<div class="tile"><b>${chuaDuDuLieu.length}</b><span>chưa đủ dữ liệu</span></div><div class="tile"><b>${khongNhan.length}</b><span>không nhận</span></div><div class="tile"><b>${daLoai.length}</b><span>đã loại</span></div></div>
${nhanhDungLoiSuat.length ? `<div class="note"><b>Nhánh quét dừng theo lợi suất</b> (đầy đủ không có nghĩa đã quét mọi ô):<ul>${nhanhDungLoiSuat.map((x) => `<li>${esc(x.phanKhuc ?? '-')} / "${esc(x.tuKhoa)}" / tầng ${esc(x.doSau)}: ${esc(x.soO)} ô — ${esc(x.lyDo)}</li>`).join('')}</ul></div>` : ''}
${chotSom ? '' : dongOLoi(tienDo, luot.id).map((d) => `<div class="note" role="status">${esc(d)}</div>`).join('')}
<div class="card"><h2>Thời gian</h2>${dongThoiGian(thoiGian, chotSom).map((d) => `<div>${esc(d)}</div>`).join('')}</div>
<div class="card"><h2>Tình trạng quét</h2>${du.tinhTrangQuet ? dongTinhTrangQuet(du.tinhTrangQuet).map((d) => `<div class="sm">${esc(d)}</div>`).join('') : ''}</div>
<div class="card"><h2>Bảng xếp hạng ${bang.length} doanh nghiệp đã chấm</h2><p class="sm muted" style="margin:0 0 8px">Điểm 0 ghi rõ vì sao: "không rõ" = đã tìm, không thấy; "nguồn chưa mở" = nguồn chưa được code, chưa kiểm được. Trực tiếp / suy luận / không rõ = số kết luận theo mức chứng cứ.</p>
<div class="tw" tabindex="0" role="region" aria-label="Bảng xếp hạng"><table><thead><tr><th>Hạng</th><th>Doanh nghiệp</th><th>Phân khúc</th><th class="num">Điểm</th>${TIEU_CHI.map((m) => `<th class="num">${m}</th>`).join('')}<th class="num">TT/SL/KR</th><th>Nguồn chưa kiểm được</th>${dayDu ? '<th>W9</th><th>Liên hệ</th>' : ''}</tr></thead><tbody>${hang}</tbody></table></div></div>
${ds('Chưa đủ dữ liệu', chuaDuDuLieu, (x) => `thiếu ${x.dieuKienThieu.join(', ') || '?'}`)}
${ds('Không nhận', khongNhan, (x) => `không đạt ${x.dieuKienKhongDat.join(', ') || '?'}`)}
${ds('Đã loại', daLoai, (x) => `lý do ${x.lyDo}`)}
<p class="sm muted">Số liệu do máy thu từ trang công khai, chưa có người kiểm từng dòng. File này thuộc diện xuất dữ liệu: hết hạn lưu theo cấu hình, \`scout don\` dọn.</p>
</main></body></html>`;
}

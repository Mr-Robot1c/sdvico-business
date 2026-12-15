// Giờ Việt Nam (Asia/Ho_Chi_Minh). Mọi so sánh ngày/giờ nghiệp vụ đi qua đây.
const MUI_GIO = 'Asia/Ho_Chi_Minh';

function phan(date, opts) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: MUI_GIO, hourCycle: 'h23', ...opts });
  return Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
}

// 'YYYY-MM-DD' theo giờ VN
export function ngayVn(date = new Date()) {
  const p = phan(date, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${p.year}-${p.month}-${p.day}`;
}

// Số phút từ 00:00 theo giờ VN
export function phutTrongNgayVn(date = new Date()) {
  const p = phan(date, { hour: '2-digit', minute: '2-digit' });
  return Number(p.hour) * 60 + Number(p.minute);
}

function phutTuChuoi(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) throw new Error(`Giờ không đúng dạng HH:MM: ${hhmm}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

// Trong khung [tu, den) theo giờ VN
export function trongKhungGio(khung, date = new Date()) {
  const bay = phutTrongNgayVn(date);
  return bay >= phutTuChuoi(khung.tu) && bay < phutTuChuoi(khung.den);
}

export function dinhDangVn(date = new Date()) {
  const p = phan(date, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

// Chờ của vòng chạy nền (R117). Giờ VN không có giờ mùa hè nên một ngày = 86 400 giây.
function giayTrongNgayVn(date) {
  const p = phan(date, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second);
}

/** Số ms từ `bay` tới ĐẦU khung giờ kế (khung.tu) — hôm nay nếu chưa tới, không thì ngày mai. */
export function msDenKhungGioKe(khung, bay = new Date()) {
  const dich = phutTuChuoi(khung.tu) * 60;
  let d = dich - giayTrongNgayVn(bay);
  if (d <= 0) d += 86400;
  return d * 1000;
}

/** Số ms từ `bay` tới đầu khung giờ của NGÀY HÔM SAU (giờ VN), kể cả khi khung.tu hôm nay còn ở phía trước: dùng khi chạm trần theo ngày. */
export function msDenNgayKe(khung, bay = new Date()) {
  return (86400 - giayTrongNgayVn(bay) + phutTuChuoi(khung.tu) * 60) * 1000;
}

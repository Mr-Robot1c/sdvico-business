// Hình học bản đồ: điểm trong đa giác, chia ô tứ phân, chọn zoom. Toạ độ: vĩ độ (lat), kinh độ (lng).
// Đa giác: mảng [lat, lng], vòng khép ngầm. Ô: { latS, latN, lngW, lngE }.

// Ray casting. Điểm nằm đúng trên cạnh coi như nằm trong (sai số ~1e-9 độ, không đáng kể).
export function diemTrongDaGiac(lat, lng, daGiac) {
  let trong = false;
  for (let i = 0, j = daGiac.length - 1; i < daGiac.length; j = i++) {
    const [latI, lngI] = daGiac[i];
    const [latJ, lngJ] = daGiac[j];
    const cat = (lngI > lng) !== (lngJ > lng) && lat < ((latJ - latI) * (lng - lngI)) / (lngJ - lngI) + latI;
    if (cat) trong = !trong;
  }
  return trong;
}

export function tamO(o) {
  return { lat: (o.latS + o.latN) / 2, lng: (o.lngW + o.lngE) / 2 };
}

// Lưới n x n phủ khung bao. ma = r<hàng>c<cột>
export function luoiBanDau(khungBao, n) {
  const dLat = (khungBao.vi_do_bac - khungBao.vi_do_nam) / n;
  const dLng = (khungBao.kinh_do_dong - khungBao.kinh_do_tay) / n;
  const o = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      o.push({
        ma: `r${r}c${c}`,
        latS: khungBao.vi_do_nam + r * dLat,
        latN: khungBao.vi_do_nam + (r + 1) * dLat,
        lngW: khungBao.kinh_do_tay + c * dLng,
        lngE: khungBao.kinh_do_tay + (c + 1) * dLng
      });
    }
  }
  return o;
}

// Chia 4: 0 = Tây-Nam, 1 = Đông-Nam, 2 = Tây-Bắc, 3 = Đông-Bắc. Mã con = mã cha + '.' + chỉ số.
export function chiaO4(o) {
  const lat = (o.latS + o.latN) / 2;
  const lng = (o.lngW + o.lngE) / 2;
  return [
    { ma: `${o.ma}.0`, latS: o.latS, latN: lat, lngW: o.lngW, lngE: lng },
    { ma: `${o.ma}.1`, latS: o.latS, latN: lat, lngW: lng, lngE: o.lngE },
    { ma: `${o.ma}.2`, latS: lat, latN: o.latN, lngW: o.lngW, lngE: lng },
    { ma: `${o.ma}.3`, latS: lat, latN: o.latN, lngW: lng, lngE: o.lngE }
  ];
}

function cat2Doan(a, b, c, d) {
  const ccw = (p, q, r) => (r[0] - p[0]) * (q[1] - p[1]) - (q[0] - p[0]) * (r[1] - p[1]);
  return ccw(a, c, d) * ccw(b, c, d) < 0 && ccw(a, b, c) * ccw(a, b, d) < 0;
}

// Ô có phần chung với đa giác không (đỉnh đa giác trong ô, góc ô trong đa giác, hoặc hai cạnh cắt nhau).
export function oGiaoDaGiac(o, daGiac) {
  const trongO = (lat, lng) => lat >= o.latS && lat <= o.latN && lng >= o.lngW && lng <= o.lngE;
  if (daGiac.some(([lat, lng]) => trongO(lat, lng))) return true;
  const goc = [[o.latS, o.lngW], [o.latS, o.lngE], [o.latN, o.lngE], [o.latN, o.lngW]];
  if (goc.some(([lat, lng]) => diemTrongDaGiac(lat, lng, daGiac))) return true;
  for (let i = 0; i < 4; i++) {
    for (let j = 0, k = daGiac.length - 1; j < daGiac.length; k = j++) {
      if (cat2Doan(goc[i], goc[(i + 1) % 4], daGiac[k], daGiac[j])) return true;
    }
  }
  return false;
}

// Zoom Google Maps (ô vuông 256px) để khung nhìn rộng `rongPx` phủ được bề rộng ô: lấy floor để khung >= ô.
export function zoomChoO(o, rongPx, { zoomToiThieu, zoomToiDa }) {
  const { lat } = tamO(o);
  const rongM = (o.lngE - o.lngW) * 111320 * Math.cos((lat * Math.PI) / 180);
  const mTrenPx = rongM / rongPx;
  const z = Math.floor(Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180)) / mTrenPx));
  return Math.max(zoomToiThieu, Math.min(zoomToiDa, z));
}

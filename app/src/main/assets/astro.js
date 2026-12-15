// ULUGBEK — astronomi hesapları (internetsiz)
var Astro = (function () {
  var D = Math.PI / 180;
  function n360(x) { x %= 360; return x < 0 ? x + 360 : x; }
  function jdOf(date) { return date.getTime() / 86400000 + 2440587.5; }

  function kepler(M, e) {
    var E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
    for (var i = 0; i < 15; i++) {
      var dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= dE;
      if (Math.abs(dE) < 1e-12) break;
    }
    return E;
  }

  // JPL (Standish) yaklaşık yörünge öğeleri, J2000 ekliptik, 1800–2050
  // a, e, I, L, varpi, Omega, ve yüzyıllık değişimleri
  var EL = {
    mercury: [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593,
      0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    venus: [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255,
      0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
    earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0,
      0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0],
    mars: [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891,
      0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    jupiter: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909,
      -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448,
      -0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
    uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503,
      -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
    neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574,
      0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]
  };

  function helio(name, T) {
    var p = EL[name];
    var a = p[0] + p[6] * T, e = p[1] + p[7] * T, I = (p[2] + p[8] * T) * D;
    var L = p[3] + p[9] * T, vp = p[4] + p[10] * T, Om = p[5] + p[11] * T;
    var w = (vp - Om) * D, O = Om * D;
    var M = n360(L - vp); if (M > 180) M -= 360;
    var E = kepler(M * D, e);
    var xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    var cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
    return [
      (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
      (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
      (sw * sI) * xp + (cw * sI) * yp
    ];
  }

  var EPS0 = 23.43928 * D;
  function eclToEq(v, eps) {
    var c = Math.cos(eps), s = Math.sin(eps);
    return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
  }
  function vecToRaDec(v) {
    var r = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    return { ra: n360(Math.atan2(v[1], v[0]) / D), dec: Math.asin(v[2] / r) / D, r: r };
  }

  // J2000 -> tarih presesyonu (Meeus 21.4), derece
  function precess(ra, dec, T) {
    var as = 1 / 3600;
    var zeta = (2306.2181 * T + 0.30188 * T * T) * as * D;
    var z = (2306.2181 * T + 1.09468 * T * T) * as * D;
    var th = (2004.3109 * T - 0.42665 * T * T) * as * D;
    var a = ra * D, d = dec * D;
    var A = Math.cos(d) * Math.sin(a + zeta);
    var B = Math.cos(th) * Math.cos(d) * Math.cos(a + zeta) - Math.sin(th) * Math.sin(d);
    var C = Math.sin(th) * Math.cos(d) * Math.cos(a + zeta) + Math.cos(th) * Math.sin(d);
    return { ra: n360((Math.atan2(A, B) + z) / D), dec: Math.asin(C) / D };
  }

  function planetGeo(name, jd) {
    var T = (jd - 2451545.0) / 36525;
    var earth = helio("earth", T);
    var p = helio(name, T), g, dist = 0;
    for (var k = 0; k < 2; k++) { // ışık zamanı düzeltmesi
      g = [p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]];
      dist = Math.sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]);
      p = helio(name, T - dist / 173.1446 / 36525);
    }
    g = [p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]];
    var rd = vecToRaDec(eclToEq(g, EPS0));
    var pr = precess(rd.ra, rd.dec, T);
    var hr = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
    return { ra: pr.ra, dec: pr.dec, dist: rd.r, rHelio: hr };
  }

  function sunGeo(jd) {
    var T = (jd - 2451545.0) / 36525;
    var e = helio("earth", T);
    var rd = vecToRaDec(eclToEq([-e[0], -e[1], -e[2]], EPS0));
    var pr = precess(rd.ra, rd.dec, T);
    return { ra: pr.ra, dec: pr.dec, dist: rd.r };
  }

  // Ay (Schlyter yöntemi + ana pertürbasyonlar), tarih ekinoksu, yer merkezli
  function moonGeo(jd) {
    var d = jd - 2451543.5;
    var N = n360(125.1228 - 0.0529538083 * d) * D;
    var i = 5.1454 * D;
    var w = n360(318.0634 + 0.1643573223 * d) * D;
    var a = 60.2666, e = 0.054900;
    var M = n360(115.3654 + 13.0649929509 * d) * D;
    var E = kepler(M, e);
    var xv = a * (Math.cos(E) - e), yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
    var v = Math.atan2(yv, xv), r = Math.sqrt(xv * xv + yv * yv);
    var xh = r * (Math.cos(N) * Math.cos(v + w) - Math.sin(N) * Math.sin(v + w) * Math.cos(i));
    var yh = r * (Math.sin(N) * Math.cos(v + w) + Math.cos(N) * Math.sin(v + w) * Math.cos(i));
    var zh = r * (Math.sin(v + w) * Math.sin(i));
    var lon = Math.atan2(yh, xh) / D, lat = Math.atan2(zh, Math.sqrt(xh * xh + yh * yh)) / D;

    var Ms = n360(356.0470 + 0.9856002585 * d);
    var ws = 282.9404 + 4.70935e-5 * d;
    var Ls = n360(Ms + ws);
    var Mm = M / D, Lm = n360(Mm + w / D + N / D);
    var Dm = n360(Lm - Ls), F = n360(Lm - N / D);
    function s(x) { return Math.sin(x * D); }
    function c(x) { return Math.cos(x * D); }
    lon += -1.274 * s(Mm - 2 * Dm) + 0.658 * s(2 * Dm) - 0.186 * s(Ms) - 0.059 * s(2 * Mm - 2 * Dm)
      - 0.057 * s(Mm - 2 * Dm + Ms) + 0.053 * s(Mm + 2 * Dm) + 0.046 * s(2 * Dm - Ms) + 0.041 * s(Mm - Ms)
      - 0.035 * s(Dm) - 0.031 * s(Mm + Ms) - 0.015 * s(2 * F - 2 * Dm) + 0.011 * s(Mm - 4 * Dm);
    lat += -0.173 * s(F - 2 * Dm) - 0.055 * s(Mm - F - 2 * Dm) - 0.046 * s(Mm + F - 2 * Dm)
      + 0.033 * s(F + 2 * Dm) + 0.017 * s(2 * Mm + F);
    r += -0.58 * c(Mm - 2 * Dm) - 0.46 * c(2 * Dm);

    var eps = (23.4393 - 3.563e-7 * d) * D;
    var L = lon * D, B = lat * D;
    var ecl = [r * Math.cos(B) * Math.cos(L), r * Math.cos(B) * Math.sin(L), r * Math.sin(B)];
    return eclToEq(ecl, eps); // Dünya yarıçapı biriminde vektör (tarih ekvatoru)
  }

  function gmst(jd) {
    var T = (jd - 2451545.0) / 36525;
    return n360(280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T - T * T * T / 38710000);
  }

  // RA/Dec (derece) -> yükseklik/azimut (derece, azimut kuzeyden doğuya)
  function altAz(ra, dec, lat, lst, refr) {
    var H = (lst - ra) * D, d = dec * D, p = lat * D;
    var sa = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H);
    var alt = Math.asin(Math.max(-1, Math.min(1, sa))) / D;
    var az = n360(Math.atan2(-Math.cos(d) * Math.sin(H), Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.sin(p) * Math.cos(H)) / D);
    if (refr !== false && alt > -1.5) {
      var h = Math.max(alt, -1.0);
      alt += 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * D) / 60;
    }
    return { alt: alt, az: az };
  }

  function moonTopo(jd, lat, lst) {
    var g = moonGeo(jd);
    var p = lat * D, t = lst * D;
    var o = [Math.cos(p) * Math.cos(t), Math.cos(p) * Math.sin(t), Math.sin(p)];
    var v = [g[0] - o[0], g[1] - o[1], g[2] - o[2]];
    var rd = vecToRaDec(v);
    return { ra: rd.ra, dec: rd.dec, distKm: rd.r * 6378.14 };
  }

  function sep(ra1, de1, ra2, de2) {
    var a = Math.sin(de1 * D) * Math.sin(de2 * D) + Math.cos(de1 * D) * Math.cos(de2 * D) * Math.cos((ra1 - ra2) * D);
    return Math.acos(Math.max(-1, Math.min(1, a))) / D;
  }

  function parseHMS(s) { var a = s.split(" ").map(Number); return (a[0] + a[1] / 60 + a[2] / 3600) * 15; }
  function parseDMS(s) {
    var sg = s.charAt(0) === "-" ? -1 : 1; var a = s.replace(/^[+-]/, "").split(" ").map(Number);
    return sg * (a[0] + a[1] / 60 + a[2] / 3600);
  }

  return {
    D: D, n360: n360, jdOf: jdOf, planetGeo: planetGeo, sunGeo: sunGeo, moonGeo: moonGeo, moonTopo: moonTopo,
    gmst: gmst, altAz: altAz, precess: precess, sep: sep, parseHMS: parseHMS, parseDMS: parseDMS
  };
})();
if (typeof module !== "undefined") module.exports = Astro;

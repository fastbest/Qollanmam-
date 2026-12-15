// ULUGBEK — kamera üstünde gökyüzü
(function () {
  "use strict";
  var D = Astro.D;

  // ---------- Dil ----------
  var T = {
    tr: {
      find: "Bul", settings: "Ayarlar", lang: "Dil", lines: "Takımyıldız çizgileri", below: "Ufkun altını göster",
      zoom: "Görüş ölçeği", north: "Pusula düzeltmesi", reset: "Sıfırla",
      hint: "Pusula kaymışsa telefonu havada 8 çizerek birkaç kez sallayın. Gök cisimleri kameradaki görüntüyle tam örtüşmüyorsa ölçek ve pusula düzeltmesini ayarlayın.",
      waitLoc: "Konum bekleniyor…", noLoc: "Konum yok — Taşkent varsayıldı", manual: "Sensör yok: parmakla kaydırın",
      alt: "Yükseklik", az: "Yön", dist: "Uzaklık", belowH: "ufkun altında", star: "Yıldız", planet: "Gezegen",
      clear: "✕ Hedefi kaldır", noCam: "Kamera açılamadı — gökyüzü haritası modu", mkm: "milyon km", km: "km",
      target: "Hedef", calib: "Pusulayı düzeltmek için telefonu 8 çizerek sallayın",
      names: { sun: "Güneş", moon: "Ay", mercury: "Merkür", venus: "Venüs", mars: "Mars", jupiter: "Jüpiter", saturn: "Satürn", uranus: "Uranüs", neptune: "Neptün", Polaris: "Kutup Yıldızı" },
      card: ["K", "D", "G", "B"]
    },
    uz: {
      find: "Topish", settings: "Sozlamalar", lang: "Til", lines: "Yulduz turkumi chiziqlari", below: "Ufq ostini ko'rsatish",
      zoom: "Ko'rish o'lchami", north: "Kompas tuzatish", reset: "Asliga qaytarish",
      hint: "Kompas adashsa, telefonni havoda 8 raqami shaklida bir necha marta aylantiring. Osmon jismlari kamera tasviriga to'liq mos kelmasa, o'lcham va kompas tuzatishni sozlang.",
      waitLoc: "Joylashuv kutilmoqda…", noLoc: "Joylashuv yo'q — Toshkent olindi", manual: "Sensor yo'q: barmoq bilan suring",
      alt: "Balandlik", az: "Yo'nalish", dist: "Masofa", belowH: "ufq ostida", star: "Yulduz", planet: "Sayyora",
      clear: "✕ Nishonni olib tashlash", noCam: "Kamera ochilmadi — osmon xaritasi rejimi", mkm: "mln km", km: "km",
      target: "Nishon", calib: "Kompasni tuzatish uchun telefonni 8 shaklida aylantiring",
      names: { sun: "Quyosh", moon: "Oy", mercury: "Merkuriy", venus: "Venera", mars: "Mars", jupiter: "Yupiter", saturn: "Saturn", uranus: "Uran", neptune: "Neptun", Polaris: "Qutb yulduzi" },
      card: ["Sh", "Shq", "J", "G'"]
    }
  };

  // ---------- Ayarlar ----------
  var S = { lang: "tr", lines: true, below: true, zoom: 100, azOff: 0, lat: null, lon: null };
  try { var sv = JSON.parse(localStorage.getItem("ulugbek") || "{}"); for (var k in sv) S[k] = sv[k]; } catch (e) {}
  function save() { try { localStorage.setItem("ulugbek", JSON.stringify(S)); } catch (e) {} }
  function t(k) { return T[S.lang][k]; }
  function nm(o) { var n = T[S.lang].names[o.id]; return n || o.name; }

  // ---------- Durum ----------
  var lat = S.lat != null ? S.lat : 41.31, lon = S.lon != null ? S.lon : 69.28, haveLoc = false, decl = 0;
  var Rm = null, Rs = null, lastRot = 0, manual = false, yaw = 180, pitch = 30;
  var fovNative = null, target = null, picked = null, pickedUntil = 0;

  var cv = document.getElementById("sky"), ctx = cv.getContext("2d"), vid = document.getElementById("cam");
  var W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = window.devicePixelRatio || 1; W = window.innerWidth; H = window.innerHeight;
    cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener("resize", resize); resize();

  // ---------- Yerel köprü (Android) ----------
  window.onRot = function (m) {
    lastRot = Date.now(); manual = false;
    if (!Rs) { Rs = m.slice(); return; }
    var a = 0.18;
    for (var i = 0; i < 9; i++) Rs[i] += (m[i] - Rs[i]) * a;
    ortho(Rs);
  };
  window.onLoc = function (la, lo, al, de) {
    lat = la; lon = lo; decl = de || 0; haveLoc = true;
    S.lat = la; S.lon = lo; save(); recompute();
  };
  function ortho(R) { // sütunları dik birim yap
    var x = [R[0], R[3], R[6]], y = [R[1], R[4], R[7]];
    var n = Math.hypot(x[0], x[1], x[2]); x = x.map(function (v) { return v / n; });
    var dp = x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
    y = [y[0] - dp * x[0], y[1] - dp * x[1], y[2] - dp * x[2]];
    n = Math.hypot(y[0], y[1], y[2]); y = y.map(function (v) { return v / n; });
    var z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    R[0] = x[0]; R[3] = x[1]; R[6] = x[2]; R[1] = y[0]; R[4] = y[1]; R[7] = y[2]; R[2] = z[0]; R[5] = z[1]; R[8] = z[2];
  }
  try { if (window.Android && Android.getFov) { var fj = Android.getFov(); if (fj) fovNative = JSON.parse(fj); } } catch (e) {}

  // Tarayıcıda deneme için yedek sensör/konum
  if (!window.Android) {
    var onOri = function (ev) {
      if (ev.alpha == null) return;
      var a = ev.alpha * D, b = ev.beta * D, g = ev.gamma * D;
      var cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
      window.onRot([cA * cG - sA * sB * sG, -cB * sA, cG * sA * sB + cA * sG,
        cG * sA + cA * sB * sG, cA * cB, sA * sG - cA * cG * sB,
        -cB * sG, sB, cB * cG]);
    };
    window.addEventListener("deviceorientationabsolute", onOri);
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(function (p) {
      window.onLoc(p.coords.latitude, p.coords.longitude, 0, 0);
    }, function () {}, { enableHighAccuracy: true, timeout: 15000 });
  }

  // ---------- Kamera ----------
  function startCam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast(t("noCam")); return; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(function (st) { vid.srcObject = st; vid.play().catch(function () {}); })
      .catch(function () { toast(t("noCam")); });
  }
  startCam();

  // ---------- Gök cisimleri ----------
  var stars = [], starByName = {};
  (function () {
    var Tc = (Astro.jdOf(new Date()) - 2451545) / 36525;
    STAR_DATA.forEach(function (s) {
      var p = Astro.precess(Astro.parseHMS(s[1]), Astro.parseDMS(s[2]), Tc);
      var o = { id: s[0], name: s[0], kind: "star", ra: p.ra, dec: p.dec, mag: s[3], color: s[4] || "#ffffff" };
      stars.push(o); starByName[s[0]] = o;
    });
  })();
  var PL = [
    { id: "mercury", color: "#c9c0b6", r: 8 }, { id: "venus", color: "#fff1c2", r: 12 },
    { id: "mars", color: "#ff6a3d", r: 10 }, { id: "jupiter", color: "#f0d2a8", r: 15 },
    { id: "saturn", color: "#ead18a", r: 12 }, { id: "uranus", color: "#a6ecef", r: 8 }, { id: "neptune", color: "#6d8cff", r: 8 }
  ];
  var sun = { id: "sun", kind: "sun", color: "#ffd23f", r: 26 }, moon = { id: "moon", kind: "moon", color: "#eeeadd", r: 24 };
  PL.forEach(function (p) { p.kind = "planet"; });
  var bodies = [sun, moon].concat(PL);
  var all = bodies.concat(stars);

  function recompute() {
    var jd = Astro.jdOf(new Date());
    var lst = Astro.n360(Astro.gmst(jd) + lon);
    var s = Astro.sunGeo(jd); sun.ra = s.ra; sun.dec = s.dec; sun.dist = s.dist;
    var m = Astro.moonTopo(jd, lat, lst); moon.ra = m.ra; moon.dec = m.dec; moon.distKm = m.distKm;
    moon.elong = Astro.sep(m.ra, m.dec, s.ra, s.dec);
    PL.forEach(function (p) { var g = Astro.planetGeo(p.id, jd); p.ra = g.ra; p.dec = g.dec; p.dist = g.dist; });
    all.forEach(function (o) { var h = Astro.altAz(o.ra, o.dec, lat, lst); o.alt = h.alt; o.az = h.az; });
  }
  recompute(); setInterval(recompute, 1000);

  // ---------- Projeksiyon ----------
  function currentR() {
    if (!Rs || Date.now() - lastRot > 2500) {
      manual = true;
      var y = yaw * D, p = pitch * D;
      var f = [Math.cos(p) * Math.sin(y), Math.cos(p) * Math.cos(y), Math.sin(p)];
      var r = [Math.cos(y), -Math.sin(y), 0];
      var u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      return [r[0], u[0], -f[0], r[1], u[1], -f[1], r[2], u[2], -f[2]];
    }
    return Rs;
  }
  function focal() {
    var z = S.zoom / 100, vw = vid.videoWidth, vh = vid.videoHeight;
    var longF = fovNative && fovNative.long ? fovNative.long : 66;
    if (vw && vh) {
      var vs = Math.min(vw, vh), vl = Math.max(vw, vh);
      var sc = Math.max(W / vs, H / vl);
      return sc * (vl / 2) / Math.tan(longF * D / 2) * z;
    }
    return (H / 2) / Math.tan(longF * D / 2) * z;
  }
  var R, F, magShift;
  function worldVec(alt, az) {
    var a = alt * D, z = (az - magShift) * D;
    return [Math.cos(a) * Math.sin(z), Math.cos(a) * Math.cos(z), Math.sin(a)];
  }
  function toDev(w) {
    return [R[0] * w[0] + R[3] * w[1] + R[6] * w[2], R[1] * w[0] + R[4] * w[1] + R[7] * w[2], R[2] * w[0] + R[5] * w[1] + R[8] * w[2]];
  }
  function proj(alt, az) {
    var d = toDev(worldVec(alt, az));
    if (d[2] > -0.08) return null;
    return { x: W / 2 + F * d[0] / -d[2], y: H / 2 - F * d[1] / -d[2], d: d };
  }

  // ---------- Çizim ----------
  function label(txt, x, y, size, color, bold) {
    ctx.font = (bold ? "700 " : "500 ") + size + "px system-ui,Roboto,sans-serif";
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,.75)"; ctx.fillStyle = color;
    ctx.strokeText(txt, x, y); ctx.fillText(txt, x, y);
  }
  function glowDisc(x, y, r, color, alpha) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
    g.addColorStop(0, color); g.addColorStop(0.35, color); g.addColorStop(0.42, hexA(color, 0.35)); g.addColorStop(1, hexA(color, 0));
    ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  }
  function hexA(h, a) {
    var n = parseInt(h.slice(1), 16);
    return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")";
  }
  function drawPlanet(o, p, a) {
    var r = o.r * Math.max(0.8, Math.min(1.6, S.zoom / 100));
    glowDisc(p.x, p.y, r * 0.55, o.color, 0.55 * a);
    ctx.globalAlpha = a;
    var g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.25, o.color); g.addColorStop(1, hexA(o.color, 0.85));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
    if (o.id === "jupiter") {
      ctx.strokeStyle = "rgba(150,100,60,.55)"; ctx.lineWidth = 1.5;
      [-0.35, 0.2].forEach(function (k) { ctx.beginPath(); ctx.moveTo(p.x - r * 0.92, p.y + k * r); ctx.lineTo(p.x + r * 0.92, p.y + k * r); ctx.stroke(); });
    }
    if (o.id === "saturn") {
      ctx.strokeStyle = "rgba(240,220,160,.9)"; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 2.1, r * 0.6, -0.35, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    o.sr = r;
  }
  function drawSun(p, a) {
    var r = sun.r * Math.max(0.8, Math.min(1.6, S.zoom / 100));
    glowDisc(p.x, p.y, r, "#ffd23f", 0.8 * a);
    ctx.globalAlpha = a; ctx.fillStyle = "#fff6c8"; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.8, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    sun.sr = r;
  }
  function drawMoon(p, a) {
    var r = moon.r * Math.max(0.8, Math.min(1.6, S.zoom / 100));
    moon.sr = r;
    // aydınlık tarafın yönü: Ay'dan Güneş'e doğru küçük bir adım
    var m = worldVec(moon.alt, moon.az), s = worldVec(sun.alt, sun.az);
    var dt = m[0] * s[0] + m[1] * s[1] + m[2] * s[2];
    var q = [s[0] - dt * m[0], s[1] - dt * m[1], s[2] - dt * m[2]], qn = Math.hypot(q[0], q[1], q[2]) || 1;
    var w = [m[0] + 0.03 * q[0] / qn, m[1] + 0.03 * q[1] / qn, m[2] + 0.03 * q[2] / qn];
    var dw = toDev(w), th = 0;
    if (dw[2] < 0) { var px = W / 2 + F * dw[0] / -dw[2], py = H / 2 - F * dw[1] / -dw[2]; th = Math.atan2(py - p.y, px - p.x); }
    var k = (1 - Math.cos(moon.elong * D)) / 2; // aydınlık oran
    glowDisc(p.x, p.y, r * 0.6, "#eeeadd", 0.35 * a * (0.3 + k));
    ctx.save(); ctx.globalAlpha = a; ctx.translate(p.x, p.y); ctx.rotate(th);
    ctx.fillStyle = "rgba(60,60,70,.85)"; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    var at = r * (1 - 2 * k);
    ctx.fillStyle = "#f4f1e6"; ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    ctx.ellipse(0, 0, Math.abs(at), r, 0, Math.PI / 2, -Math.PI / 2, at > 0);
    ctx.fill(); ctx.restore();
  }

  function drawHorizon() {
    ctx.strokeStyle = "rgba(120,255,170,.55)"; ctx.lineWidth = 1.5; ctx.beginPath();
    var pen = false;
    for (var az = 0; az <= 360; az += 2) {
      var p = proj(0, az);
      if (!p || Math.abs(p.x) > 4 * W || Math.abs(p.y) > 4 * H) { pen = false; continue; }
      if (pen) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      pen = true;
    }
    ctx.stroke();
    var c = T[S.lang].card;
    for (var i = 0; i < 4; i++) {
      var q = proj(0, i * 90);
      if (q) { ctx.textAlign = "center"; label(c[i], q.x, q.y - 8, 18, "#7dffb0", true); }
      for (var j = 1; j < 3; j++) {
        var q2 = proj(0, i * 90 + j * 30);
        if (q2) { ctx.fillStyle = "rgba(120,255,170,.6)"; ctx.fillRect(q2.x - 1, q2.y - 6, 2, 12); }
      }
    }
    ctx.textAlign = "left";
  }

  function drawArrow(o) {
    var d = toDev(worldVec(o.alt, o.az));
    var onScreen = false, x, y;
    if (d[2] < -0.08) {
      x = W / 2 + F * d[0] / -d[2]; y = H / 2 - F * d[1] / -d[2];
      onScreen = x > 30 && x < W - 30 && y > 70 && y < H - 120;
    }
    if (onScreen) {
      ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(x, y, (o.sr || 10) + 16 + 3 * Math.sin(Date.now() / 200), 0, 7); ctx.stroke(); ctx.setLineDash([]);
      return;
    }
    var ang = Math.atan2(-d[1], d[0]);
    if (Math.abs(d[0]) < 1e-3 && Math.abs(d[1]) < 1e-3) ang = Math.PI / 2;
    var rx = W / 2 - 46, ry = H / 2 - 120;
    var ax = W / 2 + rx * Math.cos(ang), ay = H / 2 + ry * Math.sin(ang);
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang);
    ctx.fillStyle = "#ffd76a"; ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-10, -14); ctx.lineTo(-4, 0); ctx.lineTo(-10, 14); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.textAlign = "center";
    label(nm(o), ax - Math.cos(ang) * 34, ay - Math.sin(ang) * 34 + 5, 14, "#ffd76a", true);
    ctx.textAlign = "left";
  }

  var screenObjs = [];
  function frame() {
    requestAnimationFrame(frame);
    R = currentR(); F = focal();
    magShift = manual ? 0 : decl + S.azOff;
    ctx.clearRect(0, 0, W, H);
    if (!vid.videoWidth) { ctx.fillStyle = "#05070f"; ctx.fillRect(0, 0, W, H); }
    screenObjs = [];

    // takımyıldız çizgileri
    if (S.lines) {
      ctx.lineWidth = 1; ctx.strokeStyle = "rgba(140,180,255,.38)"; ctx.beginPath();
      CONST_LINES.forEach(function (l) {
        var a = starByName[l[0]], b = starByName[l[1]];
        if (!a || !b) return;
        if (!S.below && (a.alt < 0 || b.alt < 0)) return;
        var pa = proj(a.alt, a.az), pb = proj(b.alt, b.az);
        if (pa && pb) { ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); }
      });
      ctx.stroke();
    }
    drawHorizon();

    // yıldızlar
    var zs = Math.max(0.8, Math.min(1.5, S.zoom / 100));
    stars.forEach(function (o) {
      if (!S.below && o.alt < 0) return;
      var p = proj(o.alt, o.az); if (!p || p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) return;
      var a = o.alt < 0 ? 0.35 : 1;
      var r = Math.max(1.3, 4.4 - 0.85 * o.mag) * zs;
      glowDisc(p.x, p.y, r * 0.7, o.color, 0.6 * a);
      ctx.globalAlpha = a; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.6, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
      o.sr = r;
      if (o.mag <= 2.5 || o === target || o === picked) label(nm(o), p.x + r + 4, p.y + 4, o.mag < 1 ? 13 : 11, a < 1 ? "rgba(220,230,255,.5)" : "rgba(220,230,255,.9)");
      screenObjs.push({ o: o, x: p.x, y: p.y });
    });

    // gezegenler, Güneş, Ay (yıldızlardan büyük)
    PL.slice().sort(function (a, b) { return b.dist - a.dist; }).concat([sun, moon]).forEach(function (o) {
      if (!S.below && o.alt < 0) return;
      var p = proj(o.alt, o.az); if (!p || p.x < -60 || p.x > W + 60 || p.y < -60 || p.y > H + 60) return;
      var a = o.alt < 0 ? 0.4 : 1;
      if (o === sun) drawSun(p, a); else if (o === moon) drawMoon(p, a); else drawPlanet(o, p, a);
      ctx.textAlign = "center";
      label(nm(o), p.x, p.y + o.sr + 18, o.kind === "planet" ? 15 : 16, a < 1 ? "rgba(255,215,106,.55)" : "#ffd76a", true);
      ctx.textAlign = "left";
      screenObjs.push({ o: o, x: p.x, y: p.y });
    });

    // orta nişan
    ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 14, 0, 7);
    ctx.moveTo(W / 2 - 24, H / 2); ctx.lineTo(W / 2 - 16, H / 2); ctx.moveTo(W / 2 + 16, H / 2); ctx.lineTo(W / 2 + 24, H / 2);
    ctx.moveTo(W / 2, H / 2 - 24); ctx.lineTo(W / 2, H / 2 - 16); ctx.moveTo(W / 2, H / 2 + 16); ctx.lineTo(W / 2, H / 2 + 24);
    ctx.stroke();

    if (target) drawArrow(target);
    updateFocus();
  }

  // ---------- Bilgi kartı ----------
  var focusEl = document.getElementById("focus"), lastFocusHtml = "";
  function dirName(az) {
    var tr = ["K", "KD", "D", "GD", "G", "GB", "B", "KB"], uz = ["Sh", "ShShq", "Shq", "JShq", "J", "JG'", "G'", "ShG'"];
    return (S.lang === "uz" ? uz : tr)[Math.round(az / 45) % 8];
  }
  function info(o) {
    var kind = o.kind === "star" ? t("star") : o.kind === "planet" ? t("planet") : "";
    var h = "<b>" + nm(o) + "</b>" + (kind ? " · " + kind : "") + "<br>";
    h += t("alt") + " " + o.alt.toFixed(1) + "° · " + t("az") + " " + o.az.toFixed(0) + "° " + dirName(o.az);
    if (o.alt < 0) h += "<br><span style='opacity:.7'>(" + t("belowH") + ")</span>";
    if (o.kind === "moon") h += "<br>" + t("dist") + " " + Math.round(o.distKm).toLocaleString() + " " + t("km");
    else if (o.dist) h += "<br>" + t("dist") + " " + (o.dist * 149.598).toFixed(o.dist < 2 ? 1 : 0) + " " + t("mkm");
    return h;
  }
  function updateFocus() {
    var o = null;
    if (picked && Date.now() < pickedUntil) o = picked;
    else {
      var best = 60;
      screenObjs.forEach(function (s) { var d = Math.hypot(s.x - W / 2, s.y - H / 2); if (d < best) { best = d; o = s.o; } });
    }
    var html = o ? info(o) : "";
    if (html !== lastFocusHtml) { focusEl.innerHTML = html; focusEl.style.display = o ? "block" : "none"; lastFocusHtml = html; }
  }

  // ---------- Dokunma ----------
  var touch = null, moved = false;
  cv.addEventListener("pointerdown", function (e) { touch = { x: e.clientX, y: e.clientY, yaw: yaw, pitch: pitch }; moved = false; });
  cv.addEventListener("pointermove", function (e) {
    if (!touch) return;
    var dx = e.clientX - touch.x, dy = e.clientY - touch.y;
    if (Math.hypot(dx, dy) > 8) moved = true;
    if (manual && moved) {
      var degPx = 2 * Math.atan((H / 2) / F) / D / H;
      yaw = Astro.n360(touch.yaw - dx * degPx); pitch = Math.max(-89, Math.min(89, touch.pitch + dy * degPx));
    }
  });
  cv.addEventListener("pointerup", function (e) {
    if (!moved) {
      var best = 44, o = null;
      screenObjs.forEach(function (s) { var d = Math.hypot(s.x - e.clientX, s.y - e.clientY); if (d < best) { best = d; o = s.o; } });
      picked = o; pickedUntil = o ? Date.now() + 6000 : 0;
    }
    touch = null;
  });

  // ---------- Paneller ----------
  var pFind = document.getElementById("pFind"), pSet = document.getElementById("pSet");
  function closeAll() { pFind.style.display = "none"; pSet.style.display = "none"; }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.onclick = closeAll; });
  document.getElementById("bFind").onclick = function () { closeAll(); buildFind(); pFind.style.display = "block"; };
  document.getElementById("bSet").onclick = function () { closeAll(); syncSet(); pSet.style.display = "block"; };

  function buildFind() {
    var L = document.getElementById("findList"); L.innerHTML = "";
    function add(o, txt, color) {
      var b = document.createElement("button");
      b.innerHTML = "<span class='dot' style='background:" + color + "'></span>" + txt +
        (o ? "<span class='sub'>" + o.alt.toFixed(0) + "° " + (o.alt < 0 ? "↓" : "↑") + "</span>" : "");
      b.onclick = function () { target = o; closeAll(); if (o) toast(t("target") + ": " + nm(o)); };
      L.appendChild(b);
    }
    if (target) add(null, t("clear"), "transparent");
    bodies.forEach(function (o) { add(o, nm(o), o.color); });
    stars.slice().sort(function (a, b) { return a.mag - b.mag; }).slice(0, 30).forEach(function (o) { add(o, nm(o), "#fff"); });
  }

  var cLines = document.getElementById("cLines"), cBelow = document.getElementById("cBelow"),
    rZoom = document.getElementById("rZoom"), rAz = document.getElementById("rAz");
  function syncSet() {
    cLines.checked = S.lines; cBelow.checked = S.below; rZoom.value = S.zoom; rAz.value = S.azOff;
    document.getElementById("vZoom").textContent = S.zoom + "%";
    document.getElementById("vAz").textContent = (S.azOff > 0 ? "+" : "") + S.azOff + "°";
    document.querySelectorAll("[data-lang]").forEach(function (b) { b.classList.toggle("on", b.dataset.lang === S.lang); });
    document.getElementById("info").textContent = lat.toFixed(3) + "°, " + lon.toFixed(3) + "° · " +
      (manual ? "manual" : "sensor") + (fovNative ? " · FOV " + fovNative.long.toFixed(0) + "°" : "") + " · decl " + decl.toFixed(1) + "°";
  }
  cLines.onchange = function () { S.lines = cLines.checked; save(); };
  cBelow.onchange = function () { S.below = cBelow.checked; save(); };
  rZoom.oninput = function () { S.zoom = +rZoom.value; save(); syncSet(); };
  rAz.oninput = function () { S.azOff = +rAz.value; save(); syncSet(); };
  document.getElementById("bReset").onclick = function () { S.zoom = 100; S.azOff = 0; save(); syncSet(); };
  document.querySelectorAll("[data-lang]").forEach(function (b) {
    b.onclick = function () { S.lang = b.dataset.lang; save(); applyLang(); syncSet(); };
  });
  function applyLang() {
    document.documentElement.lang = S.lang;
    document.querySelectorAll("[data-t]").forEach(function (el) { el.textContent = t(el.dataset.t); });
  }
  applyLang();

  // ---------- Durum satırı ----------
  var toastEl = document.getElementById("toast"), toastT = 0;
  function toast(s) { toastEl.textContent = s; toastEl.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(function () { toastEl.style.display = "none"; }, 3500); }
  var started = Date.now();
  setInterval(function () {
    var d = new Date(), hh = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    var st = haveLoc ? lat.toFixed(2) + "°, " + lon.toFixed(2) + "°" : (Date.now() - started < 8000 && S.lat == null ? t("waitLoc") : (S.lat != null ? lat.toFixed(2) + "°, " + lon.toFixed(2) + "°" : t("noLoc")));
    if (manual) st = t("manual") + " · " + st;
    document.getElementById("status").textContent = st + " · " + hh;
  }, 1000);
  setTimeout(function () { if (!manual) toast(t("calib")); }, 2500);

  window.ULUGBEK = { view: function (y, p) { yaw = y; pitch = p; }, bodies: bodies };
  requestAnimationFrame(frame);
})();

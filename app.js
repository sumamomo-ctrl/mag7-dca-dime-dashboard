/* DCA Magnificent 7 + Dime! fees — client-side simulation (same formula as sanity.py) */
(function () {
  "use strict";
  const COLORS = { GOOG: "#4285F4", AMZN: "#FF9900", AAPL: "#555555", META: "#0866FF", MSFT: "#00A4EF", NVDA: "#76B900", TSLA: "#E82127" };
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const state = { amt: 1000, fee: "nofree", fx: 0, ret: "price", sortK: null, sortDir: -1 };
  let D = null, charts = {}, cmpChart = null;

  const fmt = (x, d = 2) => x.toLocaleString("th-TH", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmt0 = (x) => x.toLocaleString("th-TH", { maximumFractionDigits: 0 });
  const pct = (x) => (x > 0 ? "+" : "") + fmt(x, 2) + "%";
  const cls = (x) => (x >= 0 ? "up" : "down");
  function mLabel(iso) { const [y, m] = iso.split("-").map(Number); return TH_MONTHS[m - 1] + " " + String(y + 543).slice(-2); }
  function dLabel(iso) { const [y, m, d] = iso.split("-").map(Number); return d + " " + TH_MONTHS[m - 1] + " " + (y + 543); }

  // round half up to 2 decimals, robust to float noise (matches Python Decimal ROUND_HALF_UP)
  function r2(x) { return Math.round(Number((x * 100).toPrecision(12)) + 1e-9) / 100; }

  function buyFeeUsd(usd, free) {
    if (free) return 0;
    let cv = r2(usd * 0.0015 * 1.07);
    if (cv < 0.01) cv = 0.01;
    return cv;
  }
  function isFree(mode, k) {
    if (mode === "nofee") return true;
    if (mode === "firstfree") return k === 0; // GOOG assumed first order of the month
    return false;
  }

  function simulate(t) {
    const T = D.meta.tickers, k = T.indexOf(t);
    const field = state.ret === "total" ? "adj_close" : "close";
    const free = isFree(state.fee, k);
    const s = 1 + state.fx / 100;
    let sh = 0, feesThb = 0, netUsdTotal = 0;
    const series = [], principal = [];
    D.dca.forEach((row, i) => {
      const fx = row.usd_thb * s;
      const usd = state.amt / fx;
      const cv = buyFeeUsd(usd, free);
      const p = row.prices[t];
      const cat = (usd - cv) / p.close * 0.000003;
      const net = usd - cv - cat;
      sh += net / p[field];
      netUsdTotal += net;
      feesThb += (cv + cat) * fx;
      series.push(sh * p[field] * fx);
      principal.push(state.amt * (i + 1));
    });
    const v = D.valuation, fxv = v.usd_thb; // valuation at market rate (no sale, no conversion back)
    const value = sh * v.prices[t][field] * fxv;
    series.push(value);
    principal.push(state.amt * D.dca.length);
    const invested = state.amt * D.dca.length;
    return {
      ticker: t, name: D.meta.names[t], invested, fees: feesThb, shares: sh,
      avg: sh > 0 ? netUsdTotal / sh : 0, price: v.prices[t].close,
      value, pl: value - invested, plpct: (value / invested - 1) * 100,
      series, principal
    };
  }

  function renderKpis(res) {
    const inv = res.reduce((a, r) => a + r.invested, 0);
    const val = res.reduce((a, r) => a + Math.round(r.value * 100) / 100, 0);
    const fees = res.reduce((a, r) => a + Math.round(r.fees * 100) / 100, 0);
    const pl = val - inv;
    const best = res.reduce((a, r) => (r.plpct > a.plpct ? r : a));
    const worst = res.reduce((a, r) => (r.plpct < a.plpct ? r : a));
    document.getElementById("kpis").innerHTML = [
      { t: "เงินลงทุนรวม (7 หุ้น)", v: fmt(inv) + " บาท", s: "60 งวด × " + fmt0(state.amt) + " บาท × 7 หุ้น" },
      { t: "มูลค่าพอร์ตรวม", v: fmt(val) + " บาท", s: "ณ ราคาปิด " + dLabel(D.valuation.date) },
      { t: "กำไร/ขาดทุนรวม", v: '<span class="' + cls(pl) + '">' + (pl > 0 ? "+" : "") + fmt(pl) + " บาท</span>", s: '<span class="' + cls(pl) + '">' + pct(pl / inv * 100) + "</span>" },
      { t: "ค่าธรรมเนียม Dime! รวม", v: fmt(fees) + " บาท", s: fmt(fees / inv * 100, 3) + "% ของเงินลงทุน" },
      { t: "ผลตอบแทนดีสุด / แย่สุด", v: '<span class="up">' + best.ticker + "</span> / <span class=\"down\">" + worst.ticker + "</span>", s: pct(best.plpct) + " / " + pct(worst.plpct) }
    ].map(k => '<div class="kpi"><div class="t">' + k.t + '</div><div class="v">' + k.v + '</div><div class="s">' + k.s + "</div></div>").join("");
  }

  function renderTable(res) {
    let rows = res.slice();
    if (state.sortK) {
      const k = state.sortK;
      rows.sort((a, b) => (typeof a[k] === "string" ? a[k].localeCompare(b[k]) : a[k] - b[k]) * state.sortDir);
    }
    document.querySelectorAll("#tbl th").forEach(th => {
      th.classList.toggle("sorted", th.dataset.k === state.sortK);
      th.dataset.arrow = state.sortDir > 0 ? "▲" : "▼";
    });
    document.querySelector("#tbl tbody").innerHTML = rows.map(r =>
      '<tr><td class="tk"><span class="dot" style="background:' + COLORS[r.ticker] + '"></span>' + r.ticker + ' <span style="color:var(--muted);font-weight:400">' + r.name + "</span></td>" +
      '<td class="num">' + fmt(r.invested) + '</td><td class="num">' + fmt(r.fees) + '</td><td class="num">' + fmt(r.shares, 4) + "</td>" +
      '<td class="num">' + fmt(r.avg) + '</td><td class="num">' + fmt(r.price) + '</td><td class="num">' + fmt(r.value) + "</td>" +
      '<td class="num ' + cls(r.pl) + '">' + (r.pl > 0 ? "+" : "") + fmt(r.pl) + '</td><td class="num ' + cls(r.plpct) + '">' + pct(r.plpct) + "</td></tr>").join("");
    const inv = res.reduce((a, r) => a + r.invested, 0), val = res.reduce((a, r) => a + Math.round(r.value * 100) / 100, 0), fees = res.reduce((a, r) => a + Math.round(r.fees * 100) / 100, 0);
    document.querySelector("#tbl tfoot").innerHTML = '<tr><td>รวม 7 หุ้น</td><td class="num">' + fmt(inv) + '</td><td class="num">' + fmt(fees) + '</td><td></td><td></td><td></td><td class="num">' + fmt(val) +
      '</td><td class="num ' + cls(val - inv) + '">' + (val - inv > 0 ? "+" : "") + fmt(val - inv) + '</td><td class="num ' + cls(val - inv) + '">' + pct((val / inv - 1) * 100) + "</td></tr>";
  }

  const labels = () => D.dca.map(r => mLabel(r.date)).concat(["ปิด " + dLabel(D.valuation.date).replace(/^\d+ /, "")]);
  const thbTip = (c) => c.dataset.label + ": " + fmt(c.parsed.y) + " บาท";
  const baseOpts = () => ({
    responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
    plugins: { legend: { position: "bottom", labels: { font: { family: "IBM Plex Sans Thai" }, boxWidth: 14 } }, tooltip: { callbacks: { label: thbTip } } },
    scales: {
      x: { ticks: { maxTicksLimit: 12, font: { family: "IBM Plex Sans Thai" } }, grid: { display: false } },
      y: { ticks: { callback: (v) => fmt0(v), font: { family: "IBM Plex Sans Thai" } }, title: { display: true, text: "บาท" } }
    }
  });

  function renderCmp(res) {
    const ds = res.map(r => ({ label: r.ticker + " " + r.name, data: r.series, borderColor: COLORS[r.ticker], backgroundColor: COLORS[r.ticker], borderWidth: 2, pointRadius: 0, tension: 0.15 }));
    ds.push({ label: "เงินต้นสะสมต่อหุ้น", data: res[0].principal, borderColor: "#8a94a6", borderDash: [6, 4], borderWidth: 2, pointRadius: 0 });
    document.getElementById("cmpHint").textContent = "มูลค่าพอร์ต ณ วันซื้อของแต่ละเดือน (บาท) · " + (state.ret === "total" ? "Total Return รวมปันผล" : "Price Return");
    if (cmpChart) { cmpChart.data.datasets = ds; cmpChart.update(); return; }
    cmpChart = new Chart(document.getElementById("cmpChart"), { type: "line", data: { labels: labels(), datasets: ds }, options: baseOpts() });
  }

  function renderCards(res) {
    const host = document.getElementById("cards");
    if (!host.children.length) {
      host.innerHTML = res.map(r => '<div class="card" id="card-' + r.ticker + '"><div class="card-head"><h3><span class="dot" style="background:' + COLORS[r.ticker] + '"></span>' + r.ticker + "<small>" + r.name + '</small></h3><span class="badge"></span></div><div class="metrics"></div><div class="chart-box"><canvas id="ch-' + r.ticker + '"></canvas></div></div>').join("");
    }
    res.forEach(r => {
      const card = document.getElementById("card-" + r.ticker);
      const b = card.querySelector(".badge");
      b.textContent = pct(r.plpct); b.className = "badge " + cls(r.plpct);
      card.querySelector(".metrics").innerHTML = [
        ["มูลค่าสุดท้าย", fmt(r.value) + " บาท"], ["กำไร/ขาดทุน", '<span class="' + cls(r.pl) + '">' + (r.pl > 0 ? "+" : "") + fmt(r.pl) + " บาท</span>"],
        ["ค่าธรรมเนียม", fmt(r.fees) + " บาท"], ["จำนวนหุ้น", fmt(r.shares, 4)],
        ["ต้นทุนเฉลี่ย", "$" + fmt(r.avg)], ["ราคาล่าสุด", "$" + fmt(r.price)],
        ["เงินลงทุน", fmt(r.invested) + " บาท"], ["ตัวคูณเงินต้น", "×" + fmt(r.value / r.invested, 2)]
      ].map(m => '<div><span class="t">' + m[0] + '</span><span class="v">' + m[1] + "</span></div>").join("");
      const ds = [
        { label: "มูลค่าพอร์ต (บาท)", data: r.series, borderColor: COLORS[r.ticker], backgroundColor: COLORS[r.ticker] + "22", fill: true, borderWidth: 2.5, pointRadius: 0, tension: 0.15 },
        { label: "เงินต้นสะสม (บาท)", data: r.principal, borderColor: "#8a94a6", borderDash: [6, 4], borderWidth: 2, pointRadius: 0 }
      ];
      if (charts[r.ticker]) { charts[r.ticker].data.datasets = ds; charts[r.ticker].update(); }
      else charts[r.ticker] = new Chart(document.getElementById("ch-" + r.ticker), { type: "line", data: { labels: labels(), datasets: ds }, options: baseOpts() });
    });
  }

  function feeNote() {
    const m = { nofree: "ทุกคำสั่งซื้อเสียค่าคอม 0.15% + VAT 7% (ขั้นต่ำ 0.01 USD) + CAT", firstfree: "ไม้แรกของแต่ละเดือน (สมมติ GOOG) ฟรี อีก 6 หุ้นเสียค่าธรรมเนียม", nofee: "ไม่หักค่าธรรมเนียมใดๆ" };
    document.getElementById("feeNote").textContent = m[state.fee];
  }

  function update() {
    const res = D.meta.tickers.map(simulate);
    document.getElementById("heroAmt").textContent = fmt0(state.amt);
    feeNote();
    renderKpis(res); renderTable(res); renderCmp(res); renderCards(res);
    window.__RESULTS__ = res;
  }

  function bind() {
    const amt = document.getElementById("amt");
    document.getElementById("presets").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.amt = Number(b.dataset.amt); amt.value = state.amt; update();
    });
    amt.addEventListener("input", () => {
      const v = Number(amt.value); if (!(v >= 50)) return;
      state.amt = v; update();
    });
    document.querySelectorAll('input[name=fee]').forEach(i => i.addEventListener("change", () => { state.fee = i.value; update(); }));
    document.querySelectorAll('input[name=ret]').forEach(i => i.addEventListener("change", () => { state.ret = i.value; update(); }));
    const fx = document.getElementById("fx");
    fx.addEventListener("input", () => { state.fx = Number(fx.value); document.getElementById("fxVal").textContent = fmt(state.fx, 2) + "%"; update(); });
    document.querySelectorAll("#tbl th").forEach(th => th.addEventListener("click", () => {
      const k = th.dataset.k;
      if (state.sortK === k) state.sortDir = -state.sortDir; else { state.sortK = k; state.sortDir = k === "ticker" ? 1 : -1; }
      renderTable(D.meta.tickers.map(simulate));
    }));
    const syncPresets = () => document.querySelectorAll("#presets button").forEach(b => b.classList.toggle("active", Number(b.dataset.amt) === state.amt));
    const orig = update; update = function () { orig(); syncPresets(); };
  }

  fetch("data.json").then(r => r.json()).then(d => { D = d; bind(); update(); document.body.dataset.ready = "1"; })
    .catch(e => { document.querySelector("main").insertAdjacentHTML("afterbegin", '<p class="panel down">โหลดข้อมูลไม่สำเร็จ: ' + e + "</p>"); });
})();

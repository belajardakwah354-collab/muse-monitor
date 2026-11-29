// Monitor Muse x Colab v2 — realtime engine
// Sumber data: endpoint live (⚙ / ?api=) bila disetel, selain itu data/*.json
// dari repo (diperbarui terjadwal dari VM Muse). Polling 2 detik.
const POLL_MS = 2000;
const qs = new URLSearchParams(location.search);
let liveApi = qs.get("api") || localStorage.getItem("liveApi") || "";
if (qs.get("api")) localStorage.setItem("liveApi", liveApi);

const NODES = [
  { key: "muse", file: "data/muse.json", api: "/api/muse", el: "node-muse", name: 'Muse <span class="cyan">VM</span>', id: "MUSE-NODE" },
  { key: "colab", file: "data/colab.json", api: "/api/colab", el: "node-colab", name: 'Colab <span class="cyan">T4</span>', id: "CLB-NODE" },
];
const hist = { museCpu: [], museNet: [], colabCpu: [], colabNet: [] };
const prevNet = {};
const lastData = {};
let lastOkAt = 0;

const $ = id => document.getElementById(id);
function fmtUptime(s) {
  if (s == null) return "—";
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return (d ? d + "h " : "") + h + "j " + m + "m";
}
function fmtClock(ts) {
  return new Date(ts * 1000).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Jakarta" });
}
function ageOf(ts) { return Math.max(0, Math.floor(Date.now() / 1000) - ts); }
function ageTxt(a) { return a < 90 ? a + " dtk lalu" : a < 5400 ? Math.floor(a / 60) + " mnt lalu" : Math.floor(a / 3600) + " jam lalu"; }
function tier(a) { return a < 10 ? ["live", "LIVE"] : a < 360 ? ["fresh", "SEGAR"] : ["stale", "STALE"]; }
function barClass(p) { return p >= 90 ? "bar crit" : p >= 70 ? "bar hot" : "bar"; }
function donut(pct, usedLabel, sub) {
  const r = 26, c = 2 * Math.PI * r, off = c * (1 - Math.min(pct, 100) / 100);
  return `<div class="donut-wrap"><svg class="donut" width="68" height="68" viewBox="0 0 68 68">
    <circle class="bgc" cx="34" cy="34" r="${r}" fill="none" stroke-width="6"/>
    <circle class="fgc" cx="34" cy="34" r="${r}" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}"/>
    <text x="34" y="38">${pct}%</text></svg>
    <div><div class="big" style="margin-top:0">${usedLabel}</div><div class="small">${sub}</div></div></div>`;
}
function drawSpark(cv, series, color) {
  if (!cv) return;
  const ctx = cv.getContext("2d");
  const w = cv.width = cv.offsetWidth * 2, h = cv.height = 92;
  ctx.clearRect(0, 0, w, h);
  if (series.length < 2) return;
  const max = Math.max(...series, 1) * 1.25;
  ctx.beginPath();
  series.forEach((v, i) => {
    const x = i / (series.length - 1) * w, y = h - (v / max) * (h - 10) - 3;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
  ctx.fillStyle = color + "22"; ctx.fill();
}
function pushHist(arr, v, max = 45) { if (v != null && isFinite(v)) { arr.push(v); if (arr.length > max) arr.shift(); } }

function render(cfg, d) {
  lastData[cfg.key] = d;
  const el = $(cfg.el), a = ageOf(d.ts), [cls, label] = tier(a);
  const gpu = d.gpu, healthy = d.cpu.percent < 90 && d.ram.percent < 95;
  const spec = cfg.key === "colab"
    ? `Tesla T4 15 GB · ${d.cpu.cores} vCPU · ${d.ram.total_gb} GB RAM · CUDA ${d.cuda || "13.0"}`
    : `${d.cpu.model.replace(" 126-Core Processor", "")} · ${d.cpu.cores} vCPU · ${d.ram.total_gb} GB RAM · Tanpa GPU`;
  const gpuTemp = gpu ? `<div class="card"><div class="k">SUHU · GPU</div>
      <div class="big">${gpu.temp_c}°C</div><div class="${barClass(gpu.temp_c)}"><i style="width:${gpu.temp_c}%"></i></div>
      <div class="small">Daya ${gpu.power_w} W · SM ${gpu.sm_clock_mhz} MHz</div></div>`
    : `<div class="card"><div class="k">GPU</div><div class="big">Tidak ada</div>
      <div class="small">Mesin ini CPU-only — render berat dilempar ke Colab T4.</div></div>`;
  const gpuEngine = gpu ? `<div class="card wide"><div class="k">GPU ENGINE <span class="r">${gpu.name} · ${gpu.vram_total_mb} MiB</span></div>
      <div class="big">${gpu.util_percent}<small> % util</small></div>
      <div class="${barClass(gpu.util_percent)}"><i style="width:${gpu.util_percent}%"></i></div>
      <div class="small">VRAM ${(gpu.vram_used_mb / 1024).toFixed(1)} / ${(gpu.vram_total_mb / 1024).toFixed(0)} GB (${(100 * gpu.vram_used_mb / gpu.vram_total_mb).toFixed(0)}%)</div></div>` : "";
  const cores = (d.cpu.per_core || []).map((p, i) =>
    `<div class="core"><span>Core ${i}</span><div class="${barClass(p)}"><i style="width:${p}%"></i></div><span class="cv">${p}%</span></div>`).join("");
  let netNow = d.net && d.net.rx_kbs != null ? d.net.rx_kbs : null;
  if (netNow == null && d.net && d.net.rx_total_mb != null) {
    const p = prevNet[cfg.key];
    if (p && d.ts > p.ts) netNow = Math.max(0, (d.net.rx_total_mb - p.v) / (d.ts - p.ts) * 1024);
    prevNet[cfg.key] = { v: d.net.rx_total_mb, ts: d.ts };
  }
  pushHist(hist[cfg.key + "Cpu"], d.cpu.percent);
  pushHist(hist[cfg.key + "Net"], netNow);
  el.innerHTML = `
    <div class="node-head"><div><span class="node-name">${cfg.name}</span><span class="node-id">${cfg.id}</span></div>
      <div class="badge ${cls}"><span class="dot"></span><span data-age="${d.ts}">${label} · ${ageTxt(a)}</span></div></div>
    <div class="spec">${spec}</div>
    <div class="pills"><span class="pill ${healthy ? "ok" : "warn"}">${healthy ? "✓ Sehat" : "⚠ Beban tinggi"}</span>
      <span class="pill">◉ ${d.label}</span><span class="pill">⟳ <span data-age="${d.ts}">${ageTxt(a)}</span></span></div>
    <div class="grid">
      <div class="card"><div class="k">UPTIME</div><div class="big">${fmtUptime(d.uptime_s)}</div>
        <div class="small">${fmtClock(d.ts)}<br>${d.tz}<br>Load ${d.cpu.load.map(x => x.toFixed(2)).join(" · ")}</div></div>
      <div class="card"><div class="k">STORAGE <span class="r">/ ${d.disk.total_gb} GB</span></div>
        ${donut(d.disk.percent, d.disk.used_gb + " GB", "Sisa " + (d.disk.total_gb - d.disk.used_gb).toFixed(1) + " GB")}</div>
      <div class="card"><div class="k">MEMORI RAM <span class="r">Total ${d.ram.total_gb} GB</span></div>
        <div class="big">${d.ram.used_gb} GB <small>(${d.ram.percent}%)</small></div>
        <div class="${barClass(d.ram.percent)}"><i style="width:${d.ram.percent}%"></i></div>
        <div class="small">Sisa ${(d.ram.total_gb - d.ram.used_gb).toFixed(2)} GB</div></div>
      ${gpuTemp}${gpuEngine}
      <div class="card wide"><div class="k">CPU ENGINE <span class="r">${d.cpu.cores} vCPU · ${d.cpu.model}</span></div>
        <div class="big">${d.cpu.percent}<small> %</small></div>
        <canvas class="spark" id="sparkCpu-${cfg.key}"></canvas>
        <div class="cores">${cores || '<div class="small">Per-core tidak tersedia</div>'}</div></div>
      <div class="card wide"><div class="k">INTERNET &amp; JARINGAN <span class="r">${cls === "stale" ? "—" : "ONLINE"}</span></div>
        <div class="big">${netNow != null ? netNow : "—"}<small> KB/s masuk</small></div>
        <canvas class="spark" id="sparkNet-${cfg.key}"></canvas>
        <div class="small">${d.net && d.net.rx_total_mb != null ? "Total masuk " + d.net.rx_total_mb + " MB · keluar " + d.net.tx_total_mb + " MB" : "Grafik dari riwayat polling sesi ini"}</div></div>
    </div>
    ${d.source ? `<p class="src">${d.source}</p>` : ""}`;
  drawSpark($("sparkCpu-" + cfg.key), hist[cfg.key + "Cpu"], "#22c55e");
  drawSpark($("sparkNet-" + cfg.key), hist[cfg.key + "Net"], "#38bdf8");
  if (cfg.key === "muse") { $("heroMuseCpu").textContent = d.cpu.percent + "%"; $("heroMuseRam").textContent = "RAM " + d.ram.percent + "% · " + d.ram.used_gb + "/" + d.ram.total_gb + " GB"; }
  if (cfg.key === "colab" && gpu) { $("heroColabGpu").textContent = gpu.util_percent + "%"; $("heroColabVram").textContent = "VRAM " + (gpu.vram_used_mb / 1024).toFixed(1) + "/15 GB · " + gpu.temp_c + "°C"; }
}

async function loadOne(cfg) {
  const url = liveApi ? liveApi.replace(/\/$/, "") + cfg.api : cfg.file + "?t=" + Date.now();
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    render(cfg, await r.json());
    lastOkAt = Date.now();
  } catch (e) {
    if (!lastData[cfg.key]) $(cfg.el).innerHTML = `<div class="node-head"><span class="node-name">${cfg.name}</span></div><p class="err">Data belum tersedia (${e.message}).</p>`;
  }
}
function loadAll() { NODES.forEach(loadOne); }
function tick() {
  $("clock").textContent = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Jakarta" });
  document.querySelectorAll("[data-age]").forEach(s => {
    const a = ageOf(+s.dataset.age), [cls, label] = tier(a);
    s.textContent = s.closest(".badge") ? `${label} · ${ageTxt(a)}` : ageTxt(a);
    const b = s.closest(".badge"); if (b) b.className = "badge " + cls;
  });
  const pill = $("connPill"), ok = Date.now() - lastOkAt < POLL_MS * 3;
  pill.textContent = liveApi ? (ok ? "● LIVE API" : "API PUTUS") : (ok ? "● TERHUBUNG" : "MENYAMBUNG…");
  pill.className = "conn" + (ok ? " live" : " stale");
}
$("heroMode").textContent = liveApi ? "Live API" : "GitHub";
$("reloadBtn").addEventListener("click", loadAll);
$("apiBtn").addEventListener("click", () => {
  const v = prompt("Endpoint live (kosongkan untuk mode GitHub):", liveApi);
  if (v === null) return;
  liveApi = v.trim();
  if (liveApi) localStorage.setItem("liveApi", liveApi); else localStorage.removeItem("liveApi");
  $("heroMode").textContent = liveApi ? "Live API" : "GitHub";
  loadAll();
});
loadAll();
setInterval(loadAll, POLL_MS);
setInterval(tick, 1000);
tick();

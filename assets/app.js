const NODES = [
  { key: "muse", file: "data/muse.json", el: "node-muse", name: 'Muse <span class="cyan">VM</span>', id: "MUSE-NODE" },
  { key: "colab", file: "data/colab.json", el: "node-colab", name: 'Colab <span class="cyan">T4</span>', id: "CLB-NODE" },
];
const netHist = { muse: [], colab: [] };
const prevNet = {};

function fmtUptime(s) {
  if (s == null) return "—";
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return (d ? d + "h " : "") + h + "j " + m + "m";
}
function fmtClock(ts) {
  return new Date(ts * 1000).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Jakarta" });
}
function barClass(p) { return p >= 90 ? "bar crit" : p >= 70 ? "bar hot" : "bar"; }
function donut(pct, usedLabel, totalLabel, sub) {
  const r = 26, c = 2 * Math.PI * r, off = c * (1 - Math.min(pct, 100) / 100);
  return `<div class="donut-wrap">
    <svg class="donut" width="68" height="68" viewBox="0 0 68 68">
      <circle class="bgc" cx="34" cy="34" r="${r}" fill="none" stroke-width="6"/>
      <circle class="fgc" cx="34" cy="34" r="${r}" fill="none" stroke-width="6" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${off}"/>
      <text x="34" y="38">${pct}%</text>
    </svg>
    <div><div class="big" style="margin-top:0">${usedLabel}</div><div class="small">${sub}</div></div>
  </div>`;
}
function spark(canvas, hist) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width = canvas.offsetWidth * 2, h = canvas.height = 88;
  ctx.clearRect(0, 0, w, h);
  if (hist.length < 2) return;
  const max = Math.max(...hist, 1) * 1.25;
  ctx.beginPath();
  hist.forEach((v, i) => {
    const x = i / (hist.length - 1) * w, y = h - (v / max) * (h - 8) - 3;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
  ctx.fillStyle = "rgba(56,189,248,.13)"; ctx.fill();
}

function render(cfg, d) {
  const el = document.getElementById(cfg.el);
  const age = Math.floor(Date.now() / 1000) - d.ts;
  const live = age < 45;
  const ageTxt = age < 90 ? age + " dtk lalu" : age < 5400 ? Math.floor(age / 60) + " mnt lalu" : Math.floor(age / 3600) + " jam lalu";
  const gpu = d.gpu;
  const healthy = d.cpu.percent < 90 && d.ram.percent < 95;
  let spec;
  if (cfg.key === "colab") {
    spec = `Tesla T4 15 GB &nbsp;·&nbsp; ${d.cpu.cores} vCPU &nbsp;·&nbsp; ${d.ram.total_gb} GB RAM &nbsp;·&nbsp; CUDA ${d.cuda || "13.0"}`;
  } else {
    spec = `${d.cpu.model.replace(" 126-Core Processor", "")} &nbsp;·&nbsp; ${d.cpu.cores} vCPU &nbsp;·&nbsp; ${d.ram.total_gb} GB RAM &nbsp;·&nbsp; Tanpa GPU`;
  }
  const gpuTemp = gpu ? `
    <div class="card"><div class="k">SUHU · GPU</div>
      <div class="big">${gpu.temp_c}°C</div>
      <div class="${barClass(gpu.temp_c)}"><i style="width:${gpu.temp_c}%"></i></div>
      <div class="small">Daya ${gpu.power_w} W · SM ${gpu.sm_clock_mhz} MHz</div></div>`
  : `
    <div class="card"><div class="k">GPU</div>
      <div class="big">Tidak ada</div>
      <div class="small">Mesin ini CPU-only — render berat dilempar ke Colab T4.</div></div>`;
  const gpuEngine = gpu ? `
      <div class="card wide"><div class="k">GPU ENGINE <span class="r">${gpu.name} · ${gpu.vram_total_mb} MiB</span></div>
        <div class="big">${gpu.util_percent}<small> % util</small></div>
        <div class="${barClass(gpu.util_percent)}"><i style="width:${gpu.util_percent}%"></i></div>
        <div class="small">VRAM ${(gpu.vram_used_mb / 1024).toFixed(1)} / ${(gpu.vram_total_mb / 1024).toFixed(0)} GB (${(100 * gpu.vram_used_mb / gpu.vram_total_mb).toFixed(0)}%)</div></div>` : "";
  const cores = (d.cpu.per_core || []).map((p, i) =>
    `<div class="core"><span>Core ${i}</span><div class="${barClass(p)}"><i style="width:${p}%"></i></div><span>${p}%</span></div>`).join("");
  const netNow = d.net && d.net.rx_kbs != null ? d.net.rx_kbs : null;
  el.innerHTML = `
    <div class="node-head">
      <div><span class="node-name">${cfg.name}</span><span class="node-id">${cfg.id}</span></div>
      <div class="badge ${live ? "live" : "stale"}"><span class="dot"></span>${live ? "LIVE" : "STALE · " + ageTxt}</div>
    </div>
    <div class="spec">${spec}</div>
    <div class="pills">
      <span class="pill ${healthy ? "ok" : "warn"}">${healthy ? "✓ Sehat" : "⚠ Beban tinggi"}</span>
      <span class="pill">◉ ${d.label}</span>
      <span class="pill">⟳ Data ${ageTxt}</span>
    </div>
    <div class="grid">
      <div class="card"><div class="k">UPTIME</div>
        <div class="big">${fmtUptime(d.uptime_s)}</div>
        <div class="small">${fmtClock(d.ts)}<br>${d.tz}<br>Load ${d.cpu.load.map(x => x.toFixed(2)).join(" · ")}</div></div>
      <div class="card"><div class="k">STORAGE <span class="r">/ ${d.disk.total_gb} GB</span></div>
        ${donut(d.disk.percent, d.disk.used_gb + " GB", d.disk.total_gb, "Sisa " + (d.disk.total_gb - d.disk.used_gb).toFixed(1) + " GB")}</div>
      <div class="card"><div class="k">MEMORI RAM <span class="r">Total ${d.ram.total_gb} GB</span></div>
        <div class="big">${d.ram.used_gb} GB <small>(${d.ram.percent}%)</small></div>
        <div class="${barClass(d.ram.percent)}"><i style="width:${d.ram.percent}%"></i></div>
        <div class="small">Sisa ${(d.ram.total_gb - d.ram.used_gb).toFixed(2)} GB</div></div>
      ${gpuTemp}
      ${gpuEngine}
      <div class="card wide"><div class="k">CPU ENGINE <span class="r">${d.cpu.cores} vCPU · ${d.cpu.model}</span></div>
        <div class="big">${d.cpu.percent}<small> %</small></div>
        <div class="cores">${cores || '<div class="small">Per-core tidak tersedia</div>'}</div></div>
      <div class="card wide"><div class="k">INTERNET &amp; JARINGAN <span class="r">${live ? "ONLINE" : "—"}</span></div>
        <div class="big">${netNow != null ? netNow : "—"}<small> KB/s masuk</small></div>
        <canvas class="spark" id="spark-${cfg.key}"></canvas>
        <div class="small">${d.net && d.net.rx_total_mb != null ? "Total masuk " + d.net.rx_total_mb + " MB · keluar " + d.net.tx_total_mb + " MB" : "Grafik dari riwayat polling sesi ini"}</div></div>
    </div>
    ${d.source ? `<p class="src">${d.source}</p>` : ""}`;
  // riwayat jaringan untuk sparkline
  let v = netNow;
  if (v == null && d.net && d.net.rx_total_mb != null) {
    const p = prevNet[cfg.key];
    if (p) v = Math.max(0, (d.net.rx_total_mb - p.v) / Math.max(1, (Date.now() / 1000 - p.t)) * 1024);
    prevNet[cfg.key] = { v: d.net.rx_total_mb, t: Date.now() / 1000 };
  }
  if (v != null) { netHist[cfg.key].push(v); if (netHist[cfg.key].length > 40) netHist[cfg.key].shift(); }
  const cv = document.getElementById("spark-" + cfg.key);
  if (cv) spark(cv, netHist[cfg.key]);
}

async function loadOne(cfg) {
  try {
    const r = await fetch(cfg.file + "?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error(r.status);
    render(cfg, await r.json());
  } catch (e) {
    document.getElementById(cfg.el).innerHTML =
      `<div class="node-head"><span class="node-name">${cfg.name}</span></div><p class="err">Data ${cfg.file} belum tersedia (${e.message}). Jalankan collector-nya dulu.</p>`;
  }
}
function loadAll() { NODES.forEach(loadOne); }
document.getElementById("reloadBtn").addEventListener("click", loadAll);
document.getElementById("footNote").textContent = "Dibuat 29 Nov 2026 · Meniru gaya dashboard rujukan r4y.id, diperluas jadi dua node.";
loadAll();
setInterval(loadAll, 5000);

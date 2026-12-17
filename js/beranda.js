let homeUmkmChartInstance = null;
let homeContentChartInstance = null;

function getDataLabelsPlugin() {
  return typeof ChartDataLabels !== "undefined" ? [ChartDataLabels] : [];
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatRupiah(angka) {
  return "Rp " + (Number(angka) || 0).toLocaleString("id-ID");
}

function formatRupiahSingkat(angka) {
  const num = Number(angka) || 0;
  if (num >= 1_000_000_000) {
    return "Rp " + (num / 1_000_000_000).toFixed(1).replace(".", ",") + " M";
  }
  if (num >= 1_000_000) {
    return "Rp " + (num / 1_000_000).toFixed(1).replace(".", ",") + " jt";
  }
  if (num >= 1_000) {
    return "Rp " + Math.round(num / 1_000).toLocaleString("id-ID") + " rb";
  }
  return "Rp " + num.toLocaleString("id-ID");
}

function toggleHomeChartEmpty(wrapId, emptyId, isEmpty) {
  const wrap = document.getElementById(wrapId);
  const empty = document.getElementById(emptyId);
  if (wrap) wrap.style.display = isEmpty ? "none" : "block";
  if (empty) empty.classList.toggle("visible", isEmpty);
}

function renderHomeCharts(db) {
  // 1. Top 5 UMKM Berdasarkan Penjualan
  if (homeUmkmChartInstance) {
    homeUmkmChartInstance.destroy();
    homeUmkmChartInstance = null;
  }

  const umkmSales = {};
  (db.Performance_Dashboard || []).forEach((r) => {
    const nama = String(r["Nama UMKM"] || "").trim();
    if (!nama) return;
    umkmSales[nama] = (umkmSales[nama] || 0) + (Number(r["Penjualan (Rp)"]) || 0);
  });

  const topEntries = Object.entries(umkmSales)
    .filter(([, total]) => total > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const isUmkmEmpty = topEntries.length === 0;
  toggleHomeChartEmpty("home-umkm-wrap", "home-umkm-empty", isUmkmEmpty);

  if (!isUmkmEmpty && typeof Chart !== "undefined") {
    const labels = topEntries.map(([nama]) => nama);
    const values = topEntries.map(([, total]) => total);
    const ctx = document.getElementById("homeUmkmChart").getContext("2d");

    homeUmkmChartInstance = new Chart(ctx, {
      type: "bar",
      plugins: getDataLabelsPlugin(),
      data: {
        labels,
        datasets: [
          {
            label: "Penjualan (Rp)",
            data: values,
            backgroundColor: ["#1F7A8C", "#2E64A8", "#2D7D5B", "#6B4E9B", "#C87D28"],
            borderRadius: 6,
            maxBarThickness: 32
          }
        ]
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { right: 56 } },
        onHover: (event, elements) => {
          if (event.native && event.native.target) {
            event.native.target.style.cursor = elements.length ? "pointer" : "default";
          }
        },
        onClick: (_event, elements) => {
          if (!elements.length) return;
          const nama = labels[elements[0].index];
          if (nama) {
            window.location.href = `pages/performance.html?umkm=${encodeURIComponent(nama)}`;
          }
        },
        plugins: {
          legend: { display: false },
          datalabels: {
            anchor: "end",
            align: "right",
            offset: 4,
            color: "#1E3A5F",
            font: { size: 11, weight: "700" },
            formatter: (val) => formatRupiahSingkat(val)
          },
          tooltip: {
            callbacks: {
              label: (c) => `Total Penjualan: ${formatRupiah(c.parsed.x)}`
            }
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: {
              callback: (val) => formatRupiahSingkat(val)
            }
          }
        }
      }
    });
  }

  // 2. Distribusi Status Konten
  if (homeContentChartInstance) {
    homeContentChartInstance.destroy();
    homeContentChartInstance = null;
  }

  const contents = db.Content_Planner || [];
  const statusOrder = ["Ide", "Dibuat", "Dijadwalkan", "Terbit"];
  const statusColors = {
    Ide: "#6B4E9B",
    Dibuat: "#C87D28",
    Dijadwalkan: "#2E64A8",
    Terbit: "#2D7D5B"
  };

  const today = new Date().toISOString().slice(0, 10);
  let overdueCount = 0;
  const statusMap = { Ide: 0, Dibuat: 0, Dijadwalkan: 0, Terbit: 0 };

  contents.forEach((c) => {
    const st = String(c["Status"] || "").trim() || "Ide";
    statusMap[st] = (statusMap[st] || 0) + 1;
    const tgl = String(c["Tanggal"] || "").trim();
    if (tgl && tgl < today && st.toLowerCase() !== "terbit") {
      overdueCount++;
    }
  });

  const subEl = document.getElementById("home-content-subtitle");
  if (subEl) {
    subEl.textContent =
      overdueCount > 0
        ? `Perhatian: ${overdueCount} konten melewati jadwal dan belum Terbit`
        : "Sebaran progres Content Planner";
  }

  const activeStatuses = statusOrder.filter((s) => (statusMap[s] || 0) > 0);
  Object.keys(statusMap).forEach((s) => {
    if (!statusOrder.includes(s) && statusMap[s] > 0) activeStatuses.push(s);
  });

  const isContentEmpty = activeStatuses.length === 0;
  toggleHomeChartEmpty("home-content-wrap", "home-content-empty", isContentEmpty);

  if (!isContentEmpty && typeof Chart !== "undefined") {
    const values = activeStatuses.map((s) => statusMap[s]);
    const total = values.reduce((a, b) => a + b, 0);
    const ctx = document.getElementById("homeContentChart").getContext("2d");

    homeContentChartInstance = new Chart(ctx, {
      type: "doughnut",
      plugins: getDataLabelsPlugin(),
      data: {
        labels: activeStatuses,
        datasets: [
          {
            data: values,
            backgroundColor: activeStatuses.map((s) => statusColors[s] || "#1F7A8C"),
            borderColor: "#FFFFFF",
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "58%",
        plugins: {
          legend: {
            position: "right",
            labels: { boxWidth: 12, font: { size: 11 } }
          },
          datalabels: {
            color: "#FFFFFF",
            font: { size: 11, weight: "700" },
            formatter: (val) => (val > 0 ? `${val}` : "")
          },
          tooltip: {
            callbacks: {
              label: (c) => {
                const v = Number(c.parsed) || 0;
                const pct = total > 0 ? ((v / total) * 100).toFixed(1).replace(".", ",") : "0";
                return `${c.label}: ${v} konten (${pct}%)`;
              }
            }
          }
        }
      }
    });
  }
}

function renderBeranda() {
  const db = loadDB();

  const umkmSet = new Set();
  (db.Brand_Product || []).forEach((p) => {
    const nama = String(p["Nama UMKM"] || "").trim();
    if (nama) umkmSet.add(nama);
  });
  (db.Performance_Dashboard || []).forEach((r) => {
    const nama = String(r["Nama UMKM"] || "").trim();
    if (nama) umkmSet.add(nama);
  });

  const totalKonten = (db.Content_Planner || []).length;
  const totalProduk = (db.Brand_Product || []).length;
  const totalAset = (db.Asset_Library || []).length;
  const kampanyeAktif = (db.Campaign_Tracker || []).filter(
    (k) => String(k.Status || "").toLowerCase() === "berjalan"
  ).length;
  const totalPenjualan = (db.Performance_Dashboard || []).reduce(
    (sum, row) => sum + (Number(row["Penjualan (Rp)"]) || 0),
    0
  );

  const kpiUmkm = document.getElementById("kpi-umkm");
  if (kpiUmkm) kpiUmkm.textContent = umkmSet.size;
  document.getElementById("kpi-konten").textContent = totalKonten;
  document.getElementById("kpi-produk").textContent = totalProduk;
  document.getElementById("kpi-aset").textContent = totalAset;
  document.getElementById("kpi-kampanye").textContent = kampanyeAktif;
  document.getElementById("kpi-penjualan").textContent = formatRupiahSingkat(totalPenjualan);

  renderHomeCharts(db);

  // Render Aktivitas Terbaru (termasuk indikator konten lewat jadwal)
  const activityContainer = document.getElementById("activity-list");
  const items = [];
  const today = new Date().toISOString().slice(0, 10);

  (db.Content_Planner || []).slice(0, 2).forEach((c) => {
    const isOverdue =
      c["Tanggal"] &&
      String(c["Tanggal"]) < today &&
      String(c["Status"] || "").toLowerCase() !== "terbit";
    items.push({
      title: `Konten "${c["Tema / Judul Konten"] || "-"}"`,
      meta: `${c["Kanal"] || "-"} • ${c["Tanggal"] || "-"} • PIC: ${c["PIC"] || "-"}`,
      badge: isOverdue ? "Lewat Jadwal" : c["Status"] || "-",
      badgeClass: isOverdue ? "badge-danger" : "badge-blue"
    });
  });

  (db.Performance_Dashboard || []).slice(-1).forEach((r) => {
    items.push({
      title: `Performa ${r["Nama UMKM"] || "UMKM"} (${r["Minggu / Periode"] || "-"})`,
      meta: `${r["Kanal"] || "-"} • Penjualan ${formatRupiah(r["Penjualan (Rp)"])}`,
      badge: "Performa",
      badgeClass: "badge-green"
    });
  });

  (db.Asset_Library || []).slice(0, 1).forEach((a) => {
    items.push({
      title: `Aset "${a["Nama Aset"] || "-"}" tersimpan`,
      meta: `${a["Jenis Aset"] || "-"} • ${a["Produk Terkait"] || "-"}`,
      badge: "Asset Library",
      badgeClass: "badge-purple"
    });
  });

  (db.Campaign_Tracker || []).slice(0, 1).forEach((k) => {
    items.push({
      title: `Kampanye: ${k["Nama Kampanye"] || "-"}`,
      meta: `${k["Tanggal Mulai"] || "-"} s/d ${k["Tanggal Selesai"] || "-"}`,
      badge: k["Status"] || "-",
      badgeClass: "badge-amber"
    });
  });

  if (items.length === 0) {
    activityContainer.innerHTML = `
      <div class="empty-state">
        Belum ada aktivitas tercatat. Silakan isi data di salah satu modul atau klik <strong>Import ▾</strong> (JSON / Excel).
      </div>
    `;
    return;
  }

  activityContainer.innerHTML = items
    .map(
      (item) => `
      <div class="activity-item">
        <div>
          <div class="activity-title">${escapeHtml(item.title)}</div>
          <div class="activity-meta">${escapeHtml(item.meta)}</div>
        </div>
        <span class="badge ${item.badgeClass}">${escapeHtml(item.badge)}</span>
      </div>
    `
    )
    .join("");
}

document.addEventListener("DOMContentLoaded", async () => {
  initDataToolbar(renderBeranda);
  await initDB();
  renderBeranda();
});

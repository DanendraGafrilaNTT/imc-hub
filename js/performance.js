let editIndex = null;
let umkmSalesChartInstance = null;
let salesChartInstance = null;
let channelRevenueChartInstance = null;
let engagementChartInstance = null;
let roasChartInstance = null;

const CHART_PALETTE = [
  "#1F7A8C",
  "#2E64A8",
  "#2D7D5B",
  "#6B4E9B",
  "#C87D28",
  "#1E3A5F",
  "#0F766E",
  "#B45309"
];

const CHANNEL_COLORS = {
  Instagram: "#2E64A8",
  WhatsApp: "#2D7D5B",
  TikTok: "#6B4E9B",
  Marketplace: "#1F7A8C",
  Offline: "#C87D28"
};

function getDataLabelsPlugin() {
  return typeof ChartDataLabels !== "undefined" ? [ChartDataLabels] : [];
}

function formatAngka(num) {
  return (Number(num) || 0).toLocaleString("id-ID");
}

function formatRupiah(num) {
  return "Rp " + (Number(num) || 0).toLocaleString("id-ID");
}

function formatRupiahSingkat(num) {
  const n = Number(num) || 0;
  if (n >= 1_000_000_000) {
    return "Rp " + (n / 1_000_000_000).toFixed(1).replace(".", ",") + " M";
  }
  if (n >= 1_000_000) {
    return "Rp " + (n / 1_000_000).toFixed(1).replace(".", ",") + " jt";
  }
  if (n >= 1_000) {
    return "Rp " + Math.round(n / 1_000).toLocaleString("id-ID") + " rb";
  }
  return "Rp " + n.toLocaleString("id-ID");
}

function formatPersen(val) {
  return (Number(val) || 0).toFixed(1).replace(".", ",") + "%";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sortPeriodeNatural(a, b) {
  return String(a).localeCompare(String(b), "id", { numeric: true, sensitivity: "base" });
}

function toggleChartEmpty(wrapId, emptyId, isEmpty) {
  const wrap = document.getElementById(wrapId);
  const empty = document.getElementById(emptyId);
  if (wrap) wrap.style.display = isEmpty ? "none" : "block";
  if (empty) empty.classList.toggle("visible", isEmpty);
}

function getAllUmkmList(db) {
  const set = new Set();
  (db.Brand_Product || []).forEach((p) => {
    const nama = String(p["Nama UMKM"] || "").trim();
    if (nama) set.add(nama);
  });
  (db.Performance_Dashboard || []).forEach((r) => {
    const nama = String(r["Nama UMKM"] || "").trim();
    if (nama) set.add(nama);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
}

function populateUmkmFilter(db) {
  const umkmList = getAllUmkmList(db);
  const select = document.getElementById("filter-umkm");
  if (!select) return;

  const prev = select.value;
  select.innerHTML =
    `<option value="">Semua UMKM</option>` +
    umkmList
      .map((nama) => `<option value="${escapeHtml(nama)}">${escapeHtml(nama)}</option>`)
      .join("");

  if (umkmList.includes(prev)) {
    select.value = prev;
  }
}

function populateUmkmModalSelect(db, selectedValue = "") {
  const umkmList = getAllUmkmList(db);
  const select = document.getElementById("f-umkm");
  const notice = document.getElementById("umkm-empty-notice");
  const saveBtn = document.getElementById("btn-save-perf");
  if (!select) return;

  const list = [...umkmList];
  if (selectedValue && !list.includes(selectedValue)) {
    list.push(selectedValue);
  }

  select.innerHTML =
    `<option value="">-- Pilih UMKM terlebih dahulu --</option>` +
    list
      .map((nama) => `<option value="${escapeHtml(nama)}">${escapeHtml(nama)}</option>`)
      .join("");

  select.value = selectedValue || "";

  const isEmpty = list.length === 0;
  if (notice) notice.style.display = isEmpty ? "block" : "none";
  if (saveBtn) saveBtn.disabled = isEmpty;
}

function populateKampanyeDatalist() {
  const db = loadDB();
  const dl = document.getElementById("kampanye-options");
  if (!dl) return;
  const list = (db.Campaign_Tracker || [])
    .map((c) => c["Nama Kampanye"])
    .filter(Boolean);
  dl.innerHTML = list
    .map((nama) => `<option value="${escapeHtml(nama)}"></option>`)
    .join("");
}

function computePeriodGrowth(rows, field) {
  const byPeriode = {};
  rows.forEach((r) => {
    const p = String(r["Minggu / Periode"] || "").trim();
    if (!p) return;
    byPeriode[p] = (byPeriode[p] || 0) + (Number(r[field]) || 0);
  });

  const periodes = Object.keys(byPeriode).sort(sortPeriodeNatural);
  if (periodes.length < 2) return null;

  const prevKey = periodes[periodes.length - 2];
  const currKey = periodes[periodes.length - 1];
  const prevVal = byPeriode[prevKey];
  const currVal = byPeriode[currKey];

  if (prevVal === 0) {
    if (currVal === 0) return { pct: 0, prevKey, currKey };
    return { pct: 100, prevKey, currKey };
  }

  return {
    pct: ((currVal - prevVal) / prevVal) * 100,
    prevKey,
    currKey
  };
}

function renderTrendBadgeHtml(growth) {
  if (!growth) return `<span class="trend-pill trend-neutral">Min. 2 periode utk tren</span>`;
  if (growth.pct > 0.05) {
    return `<span class="trend-pill trend-up">▲ +${formatPersen(growth.pct)}</span><span>${escapeHtml(growth.currKey)} vs ${escapeHtml(growth.prevKey)}</span>`;
  }
  if (growth.pct < -0.05) {
    return `<span class="trend-pill trend-down">▼ ${formatPersen(growth.pct)}</span><span>${escapeHtml(growth.currKey)} vs ${escapeHtml(growth.prevKey)}</span>`;
  }
  return `<span class="trend-pill trend-neutral">• 0,0%</span><span>${escapeHtml(growth.currKey)} vs ${escapeHtml(growth.prevKey)}</span>`;
}

function renderPerformance() {
  const db = loadDB();
  populateUmkmFilter(db);

  const allRows = db.Performance_Dashboard || [];
  const umkmFilter = document.getElementById("filter-umkm").value;
  const kanalFilter = document.getElementById("filter-kanal").value;
  const tbody = document.getElementById("perf-tbody");

  const kanalFilteredRows = allRows.filter((item) => {
    if (!kanalFilter) return true;
    return String(item["Kanal"] || "") === kanalFilter;
  });

  const filtered = allRows
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      const matchUmkm = !umkmFilter || String(item["Nama UMKM"] || "").trim() === umkmFilter;
      const matchKanal = !kanalFilter || String(item["Kanal"] || "") === kanalFilter;
      return matchUmkm && matchKanal;
    });

  const sourceForMetrics = filtered.map(({ item }) => item);
  const totalJangkauan = sourceForMetrics.reduce((s, r) => s + (Number(r["Jangkauan"]) || 0), 0);
  const totalInteraksi = sourceForMetrics.reduce((s, r) => s + (Number(r["Interaksi"]) || 0), 0);
  const totalPesan = sourceForMetrics.reduce((s, r) => s + (Number(r["Pesan Masuk"]) || 0), 0);
  const totalPenjualan = sourceForMetrics.reduce((s, r) => s + (Number(r["Penjualan (Rp)"]) || 0), 0);

  document.getElementById("perf-jangkauan").textContent = formatAngka(totalJangkauan);
  document.getElementById("perf-interaksi").textContent = formatAngka(totalInteraksi);
  document.getElementById("perf-pesan").textContent = formatAngka(totalPesan);
  document.getElementById("perf-penjualan").textContent = formatRupiah(totalPenjualan);

  // KPI Sub-metrics & Period Growth
  const reachGrowth = computePeriodGrowth(sourceForMetrics, "Jangkauan");
  const salesGrowth = computePeriodGrowth(sourceForMetrics, "Penjualan (Rp)");
  const er = totalJangkauan > 0 ? (totalInteraksi / totalJangkauan) * 100 : 0;
  const leadRate = totalInteraksi > 0 ? (totalPesan / totalInteraksi) * 100 : 0;

  document.getElementById("perf-jangkauan-sub").innerHTML = renderTrendBadgeHtml(reachGrowth);
  document.getElementById("perf-interaksi-sub").innerHTML =
    `<span class="trend-pill ${er >= 5 ? "trend-up" : "trend-neutral"}">ER ${formatPersen(er)}</span><span>dari total jangkauan</span>`;
  document.getElementById("perf-pesan-sub").innerHTML =
    `<span class="trend-pill ${leadRate >= 5 ? "trend-up" : "trend-neutral"}">Lead ${formatPersen(leadRate)}</span><span>dari total interaksi</span>`;
  document.getElementById("perf-penjualan-sub").innerHTML = renderTrendBadgeHtml(salesGrowth);

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="empty-state">
          Belum ada catatan performa${umkmFilter ? ` untuk UMKM <strong>${escapeHtml(umkmFilter)}</strong>` : ""}. Silakan klik <strong>Import ▾</strong> (JSON / Excel) atau <strong>+ Tambah Performa</strong>.
        </td>
      </tr>
    `;
  } else {
    const rowsHtml = filtered
      .map(
        ({ item, index }) => `
        <tr>
          <td><span class="badge badge-green">${escapeHtml(item["Nama UMKM"] || "Belum dipilih")}</span></td>
          <td style="white-space:nowrap;"><strong>${escapeHtml(item["Minggu / Periode"] || "-")}</strong></td>
          <td><span class="badge badge-blue">${escapeHtml(item["Kanal"] || "-")}</span></td>
          <td>${escapeHtml(item["Kampanye"] || "-")}</td>
          <td style="text-align:right; white-space:nowrap;">${formatAngka(item["Jangkauan"])}</td>
          <td style="text-align:right; white-space:nowrap;">${formatAngka(item["Interaksi"])}</td>
          <td style="text-align:right; white-space:nowrap;">${formatAngka(item["Pesan Masuk"])}</td>
          <td style="text-align:right; white-space:nowrap;">${formatRupiah(item["Penjualan (Rp)"])}</td>
          <td>${escapeHtml(item["Catatan Evaluasi"] || "-")}</td>
          <td style="white-space:nowrap;">
            <button class="btn btn-sm" onclick="openModal(${index})">Edit</button>
            <button class="btn btn-sm btn-danger" onclick="deletePerformance(${index})">Hapus</button>
          </td>
        </tr>
      `
      )
      .join("");

    const totalHtml = `
      <tr class="total-row">
        <td colspan="4">TOTAL</td>
        <td style="text-align:right; white-space:nowrap;">${formatAngka(totalJangkauan)}</td>
        <td style="text-align:right; white-space:nowrap;">${formatAngka(totalInteraksi)}</td>
        <td style="text-align:right; white-space:nowrap;">${formatAngka(totalPesan)}</td>
        <td style="text-align:right; white-space:nowrap;">${formatRupiah(totalPenjualan)}</td>
        <td colspan="2"></td>
      </tr>
    `;

    tbody.innerHTML = rowsHtml + totalHtml;
  }

  renderCharts(db, sourceForMetrics, kanalFilteredRows, umkmFilter, kanalFilter);
}

function renderCharts(db, rows, kanalFilteredRows, umkmFilter, kanalFilter) {
  renderUmkmSalesChart(db, kanalFilteredRows, umkmFilter, kanalFilter);
  renderMultiLineSalesChart(rows, umkmFilter);
  renderChannelRevenueChart(rows);
  renderChannelComboChart(rows);
  renderFunnelWidget(rows);
  renderRoasChart(db, rows, umkmFilter);
}

/* 1. Pendapatan per UMKM + Cross-Filter Klik */
function renderUmkmSalesChart(db, kanalFilteredRows, umkmFilter, kanalFilter) {
  if (umkmSalesChartInstance) {
    umkmSalesChartInstance.destroy();
    umkmSalesChartInstance = null;
  }

  const umkmMap = {};
  getAllUmkmList(db).forEach((nama) => {
    umkmMap[nama] = 0;
  });
  kanalFilteredRows.forEach((r) => {
    const nama = String(r["Nama UMKM"] || "").trim() || "Tanpa UMKM";
    umkmMap[nama] = (umkmMap[nama] || 0) + (Number(r["Penjualan (Rp)"]) || 0);
  });

  const entries = Object.entries(umkmMap).sort((a, b) => b[1] - a[1]);
  const isEmpty = entries.length === 0;
  toggleChartEmpty("umkm-sales-wrap", "umkm-sales-empty", isEmpty);

  const subtitleEl = document.getElementById("umkm-chart-subtitle");
  if (subtitleEl) {
    const parts = [];
    if (kanalFilter) parts.push(`Kanal: ${kanalFilter}`);
    if (umkmFilter) parts.push(`Filter aktif: ${umkmFilter} (klik lagi untuk reset)`);
    else parts.push("Klik batang UMKM untuk filter otomatis");
    subtitleEl.textContent = parts.join(" • ");
  }

  if (isEmpty) return;

  const labels = entries.map(([nama]) => nama);
  const values = entries.map(([, total]) => total);
  const grandTotal = values.reduce((s, v) => s + v, 0);

  const colors = labels.map((nama, idx) => {
    if (umkmFilter) {
      return nama === umkmFilter ? "#1F7A8C" : "rgba(148, 163, 184, 0.35)";
    }
    return CHART_PALETTE[idx % CHART_PALETTE.length];
  });

  const ctx = document.getElementById("umkmSalesChart").getContext("2d");
  umkmSalesChartInstance = new Chart(ctx, {
    type: "bar",
    plugins: getDataLabelsPlugin(),
    data: {
      labels,
      datasets: [
        {
          label: "Pendapatan (Rp)",
          data: values,
          backgroundColor: colors,
          borderRadius: 6,
          maxBarThickness: 56
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 22 } },
      onHover: (event, elements) => {
        if (event.native && event.native.target) {
          event.native.target.style.cursor = elements.length ? "pointer" : "default";
        }
      },
      onClick: (_event, elements) => {
        if (!elements.length) return;
        const clickedUmkm = labels[elements[0].index];
        if (!clickedUmkm || clickedUmkm === "Tanpa UMKM") return;
        const filterEl = document.getElementById("filter-umkm");
        if (!filterEl) return;
        filterEl.value = filterEl.value === clickedUmkm ? "" : clickedUmkm;
        renderPerformance();
      },
      plugins: {
        legend: { display: false },
        datalabels: {
          anchor: "end",
          align: "top",
          offset: 2,
          color: "#1E3A5F",
          font: { size: 11, weight: "700" },
          formatter: (val) => (val > 0 ? formatRupiahSingkat(val) : "Rp 0")
        },
        tooltip: {
          callbacks: {
            label: (c) => {
              const v = Number(c.parsed.y) || 0;
              const share = grandTotal > 0 ? ` (${formatPersen((v / grandTotal) * 100)})` : "";
              return `Pendapatan: ${formatRupiah(v)}${share}`;
            }
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) => formatRupiahSingkat(val)
          }
        }
      }
    }
  });
}

/* 2. Multi-Line Chart: Tren Pertumbuhan Penjualan per UMKM */
function renderMultiLineSalesChart(rows, umkmFilter) {
  if (salesChartInstance) {
    salesChartInstance.destroy();
    salesChartInstance = null;
  }

  const isEmpty = rows.length === 0;
  toggleChartEmpty("sales-chart-wrap", "sales-chart-empty", isEmpty);

  const sub = document.getElementById("sales-trend-subtitle");
  if (sub) {
    sub.textContent = umkmFilter
      ? `Tren penjualan ${umkmFilter} per periode`
      : "Perbandingan pertumbuhan antar-UMKM per periode";
  }

  if (isEmpty) return;

  const periodesSet = new Set();
  const umkmSet = new Set();
  const matrix = {};

  rows.forEach((r, idx) => {
    const p = String(r["Minggu / Periode"] || "").trim() || `Data ${idx + 1}`;
    const u = String(r["Nama UMKM"] || "").trim() || "Tanpa UMKM";
    periodesSet.add(p);
    umkmSet.add(u);
    if (!matrix[u]) matrix[u] = {};
    matrix[u][p] = (matrix[u][p] || 0) + (Number(r["Penjualan (Rp)"]) || 0);
  });

  const periodes = Array.from(periodesSet).sort(sortPeriodeNatural);
  const umkms = Array.from(umkmSet).sort((a, b) => a.localeCompare(b, "id"));
  const singleSeries = umkms.length === 1;

  const datasets = umkms.map((u, idx) => {
    const color = CHART_PALETTE[idx % CHART_PALETTE.length];
    return {
      label: u,
      data: periodes.map((p) => (matrix[u] && matrix[u][p] !== undefined ? matrix[u][p] : 0)),
      borderColor: color,
      backgroundColor: singleSeries ? "rgba(31, 122, 140, 0.14)" : color,
      borderWidth: 2.5,
      pointRadius: 4,
      pointHoverRadius: 6,
      tension: 0.3,
      fill: singleSeries
    };
  });

  const ctx = document.getElementById("salesChart").getContext("2d");
  salesChartInstance = new Chart(ctx, {
    type: "line",
    plugins: singleSeries ? getDataLabelsPlugin() : [],
    data: {
      labels: periodes,
      datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: singleSeries ? 20 : 6 } },
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          display: !singleSeries,
          position: "bottom",
          labels: { boxWidth: 12, font: { size: 11 } }
        },
        datalabels: {
          display: singleSeries,
          align: "top",
          offset: 4,
          color: "#1E3A5F",
          font: { size: 10, weight: "700" },
          formatter: (val) => (val > 0 ? formatRupiahSingkat(val) : "")
        },
        tooltip: {
          callbacks: {
            label: (c) => `${c.dataset.label}: ${formatRupiah(c.parsed.y)}`
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) => formatRupiahSingkat(val)
          }
        }
      }
    }
  });
}

/* 3. Doughnut Chart: Komposisi Pendapatan per Kanal (Online vs Offline) */
function renderChannelRevenueChart(rows) {
  if (channelRevenueChartInstance) {
    channelRevenueChartInstance.destroy();
    channelRevenueChartInstance = null;
  }

  const kanalMap = {};
  let onlineTotal = 0;
  let offlineTotal = 0;

  rows.forEach((r) => {
    const k = String(r["Kanal"] || "").trim() || "Lainnya";
    const sales = Number(r["Penjualan (Rp)"]) || 0;
    kanalMap[k] = (kanalMap[k] || 0) + sales;
    if (k.toLowerCase() === "offline") {
      offlineTotal += sales;
    } else {
      onlineTotal += sales;
    }
  });

  const entries = Object.entries(kanalMap)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);

  const grandTotal = onlineTotal + offlineTotal;
  const stripEl = document.getElementById("online-offline-strip");
  if (stripEl) {
    if (grandTotal > 0) {
      const onlinePct = (onlineTotal / grandTotal) * 100;
      const offlinePct = (offlineTotal / grandTotal) * 100;
      stripEl.innerHTML = `
        <span class="split-pill split-online">Online: ${formatPersen(onlinePct)} (${formatRupiahSingkat(onlineTotal)})</span>
        <span class="split-pill split-offline">Offline: ${formatPersen(offlinePct)} (${formatRupiahSingkat(offlineTotal)})</span>
      `;
    } else {
      stripEl.innerHTML = "";
    }
  }

  const isEmpty = entries.length === 0;
  toggleChartEmpty("channel-rev-wrap", "channel-rev-empty", isEmpty);
  if (isEmpty) return;

  const labels = entries.map(([k]) => k);
  const values = entries.map(([, v]) => v);
  const bgColors = labels.map((k, idx) => CHANNEL_COLORS[k] || CHART_PALETTE[idx % CHART_PALETTE.length]);

  const ctx = document.getElementById("channelRevenueChart").getContext("2d");
  channelRevenueChartInstance = new Chart(ctx, {
    type: "doughnut",
    plugins: getDataLabelsPlugin(),
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: bgColors,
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
          formatter: (val) => {
            const pct = grandTotal > 0 ? (val / grandTotal) * 100 : 0;
            return pct >= 6 ? Math.round(pct) + "%" : "";
          }
        },
        tooltip: {
          callbacks: {
            label: (c) => {
              const v = Number(c.parsed) || 0;
              const pct = grandTotal > 0 ? formatPersen((v / grandTotal) * 100) : "0%";
              return `${c.label}: ${formatRupiah(v)} (${pct})`;
            }
          }
        }
      }
    }
  });
}

/* 4. Combo Chart (Bar + Line): Penjualan (Rp) vs Engagement Rate (%) per Kanal */
function renderChannelComboChart(rows) {
  if (engagementChartInstance) {
    engagementChartInstance.destroy();
    engagementChartInstance = null;
  }

  const kanalStats = {};
  rows.forEach((r) => {
    const k = String(r["Kanal"] || "").trim() || "Lainnya";
    if (!kanalStats[k]) {
      kanalStats[k] = { sales: 0, reach: 0, interactions: 0 };
    }
    kanalStats[k].sales += Number(r["Penjualan (Rp)"]) || 0;
    kanalStats[k].reach += Number(r["Jangkauan"]) || 0;
    kanalStats[k].interactions += Number(r["Interaksi"]) || 0;
  });

  const labels = Object.keys(kanalStats);
  const isEmpty = labels.length === 0;
  toggleChartEmpty("engagement-chart-wrap", "engagement-chart-empty", isEmpty);
  if (isEmpty) return;

  const salesVals = labels.map((k) => kanalStats[k].sales);
  const erVals = labels.map((k) => {
    const s = kanalStats[k];
    return s.reach > 0 ? Number(((s.interactions / s.reach) * 100).toFixed(1)) : 0;
  });
  const barColors = labels.map(
    (k, idx) => (CHANNEL_COLORS[k] || CHART_PALETTE[idx % CHART_PALETTE.length]) + "CC"
  );

  const ctx = document.getElementById("engagementChart").getContext("2d");
  engagementChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          type: "bar",
          label: "Penjualan (Rp)",
          data: salesVals,
          backgroundColor: barColors,
          borderRadius: 6,
          maxBarThickness: 44,
          yAxisID: "ySales",
          order: 2
        },
        {
          type: "line",
          label: "Engagement Rate (%)",
          data: erVals,
          borderColor: "#1E3A5F",
          backgroundColor: "#1E3A5F",
          borderWidth: 2.5,
          pointRadius: 4,
          tension: 0.25,
          yAxisID: "yER",
          order: 1
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "bottom",
          labels: { boxWidth: 12, font: { size: 11 } }
        },
        tooltip: {
          callbacks: {
            label: (c) => {
              if (c.dataset.yAxisID === "ySales") {
                return `Penjualan: ${formatRupiah(c.parsed.y)}`;
              }
              const k = labels[c.dataIndex];
              const inter = kanalStats[k] ? kanalStats[k].interactions : 0;
              return `ER: ${formatPersen(c.parsed.y)} (${formatAngka(inter)} interaksi)`;
            }
          }
        }
      },
      scales: {
        ySales: {
          type: "linear",
          position: "left",
          beginAtZero: true,
          ticks: {
            callback: (val) => formatRupiahSingkat(val)
          }
        },
        yER: {
          type: "linear",
          position: "right",
          beginAtZero: true,
          grid: { drawOnChartArea: false },
          ticks: {
            callback: (val) => val + "%"
          }
        }
      }
    }
  });
}

/* 5. Marketing Funnel Konversi (Jangkauan -> Interaksi -> Pesan Masuk -> Penjualan) */
function renderFunnelWidget(rows) {
  const container = document.getElementById("funnel-container");
  if (!container) return;

  if (rows.length === 0) {
    container.innerHTML = `<div class="chart-empty visible">Belum ada data untuk menampilkan corong konversi.</div>`;
    return;
  }

  const reach = rows.reduce((s, r) => s + (Number(r["Jangkauan"]) || 0), 0);
  const interactions = rows.reduce((s, r) => s + (Number(r["Interaksi"]) || 0), 0);
  const leads = rows.reduce((s, r) => s + (Number(r["Pesan Masuk"]) || 0), 0);
  const sales = rows.reduce((s, r) => s + (Number(r["Penjualan (Rp)"]) || 0), 0);

  const er = reach > 0 ? (interactions / reach) * 100 : 0;
  const leadFromInter = interactions > 0 ? (leads / interactions) * 100 : 0;
  const leadFromReach = reach > 0 ? (leads / reach) * 100 : 0;
  const revPerLead = leads > 0 ? sales / leads : 0;

  const maxCount = Math.max(reach, interactions, leads, 1);
  const reachW = reach > 0 ? Math.max(16, (reach / maxCount) * 100) : 0;
  const interW = interactions > 0 ? Math.max(16, (interactions / maxCount) * 100) : 0;
  const leadsW = leads > 0 ? Math.max(16, (leads / maxCount) * 100) : 0;

  container.innerHTML = `
    <div class="funnel-list">
      <div class="funnel-stage">
        <div class="funnel-stage-head">
          <span class="funnel-stage-name">1. Jangkauan (Awareness)</span>
          <span class="funnel-stage-val">${formatAngka(reach)}</span>
        </div>
        <div class="funnel-track">
          <div class="funnel-bar" style="width:${reachW}%; background:#2E64A8;">100%</div>
        </div>
      </div>

      <div class="funnel-connector">
        <span>↓ Konversi ke Interaksi:</span>
        <span class="funnel-rate-badge">ER ${formatPersen(er)}</span>
      </div>

      <div class="funnel-stage">
        <div class="funnel-stage-head">
          <span class="funnel-stage-name">2. Interaksi (Engagement)</span>
          <span class="funnel-stage-val">${formatAngka(interactions)}</span>
        </div>
        <div class="funnel-track">
          <div class="funnel-bar" style="width:${interW}%; background:#6B4E9B;">${formatPersen(er)}</div>
        </div>
      </div>

      <div class="funnel-connector">
        <span>↓ Konversi ke Pesan Masuk:</span>
        <span class="funnel-rate-badge">Lead Rate ${formatPersen(leadFromInter)}</span>
      </div>

      <div class="funnel-stage">
        <div class="funnel-stage-head">
          <span class="funnel-stage-name">3. Pesan Masuk (Leads)</span>
          <span class="funnel-stage-val">${formatAngka(leads)}</span>
        </div>
        <div class="funnel-track">
          <div class="funnel-bar" style="width:${leadsW}%; background:#1F7A8C;">${formatPersen(leadFromReach)} dari jangkauan</div>
        </div>
      </div>

      <div class="funnel-summary-row">
        <div>Total Penjualan: <strong>${formatRupiah(sales)}</strong></div>
        <div>Nilai / Pesan Masuk: <strong>${leads > 0 ? formatRupiah(Math.round(revPerLead)) : "-"}</strong></div>
      </div>
    </div>
  `;
}

/* 6. Grouped Bar: Anggaran vs Penjualan Kampanye (ROAS) */
function renderRoasChart(db, rows, umkmFilter) {
  if (roasChartInstance) {
    roasChartInstance.destroy();
    roasChartInstance = null;
  }

  const budgetMap = {};
  (db.Campaign_Tracker || []).forEach((c) => {
    const nama = String(c["Nama Kampanye"] || "").trim();
    if (!nama) return;
    budgetMap[nama] = (budgetMap[nama] || 0) + (Number(c["Anggaran (Rp)"]) || 0);
  });

  const salesByCampaign = {};
  rows.forEach((r) => {
    const nama = String(r["Kampanye"] || "").trim();
    if (!nama) return;
    salesByCampaign[nama] = (salesByCampaign[nama] || 0) + (Number(r["Penjualan (Rp)"]) || 0);
  });

  // Gabungkan kampanye yang tampil: jika filter UMKM aktif, fokus ke kampanye yang muncul di performa UMKM tsb
  const campaignNames = umkmFilter
    ? Object.keys(salesByCampaign)
    : Array.from(new Set([...Object.keys(budgetMap), ...Object.keys(salesByCampaign)]));

  const validCampaigns = campaignNames
    .map((nama) => ({
      nama,
      anggaran: budgetMap[nama] || 0,
      penjualan: salesByCampaign[nama] || 0
    }))
    .filter((c) => c.anggaran > 0 || c.penjualan > 0)
    .sort((a, b) => b.penjualan - a.penjualan);

  const chipsEl = document.getElementById("roas-chips");
  const isEmpty = validCampaigns.length === 0;
  toggleChartEmpty("roas-chart-wrap", "roas-chart-empty", isEmpty);

  if (chipsEl) {
    if (isEmpty) {
      chipsEl.innerHTML = "";
    } else {
      const totalBudget = validCampaigns.reduce((s, c) => s + c.anggaran, 0);
      const totalRev = validCampaigns.reduce((s, c) => s + c.penjualan, 0);
      const overallRoas = totalBudget > 0 ? totalRev / totalBudget : null;

      chipsEl.innerHTML = `
        <span class="roas-chip">Total Anggaran: <strong>${formatRupiah(totalBudget)}</strong></span>
        <span class="roas-chip">Penjualan Kampanye: <strong>${formatRupiah(totalRev)}</strong></span>
        ${
          overallRoas !== null
            ? `<span class="roas-chip ${overallRoas >= 1 ? "roas-good" : "roas-low"}">Rata-rata ROAS: <strong>${overallRoas.toFixed(2).replace(".", ",")}x</strong></span>`
            : ""
        }
      `;
    }
  }

  if (isEmpty) return;

  const labels = validCampaigns.map((c) => c.nama);
  const budgets = validCampaigns.map((c) => c.anggaran);
  const revenues = validCampaigns.map((c) => c.penjualan);

  const ctx = document.getElementById("roasChart").getContext("2d");
  roasChartInstance = new Chart(ctx, {
    type: "bar",
    plugins: getDataLabelsPlugin(),
    data: {
      labels,
      datasets: [
        {
          label: "Anggaran (Rp)",
          data: budgets,
          backgroundColor: "#C87D28",
          borderRadius: 6,
          maxBarThickness: 38
        },
        {
          label: "Penjualan (Rp)",
          data: revenues,
          backgroundColor: "#2D7D5B",
          borderRadius: 6,
          maxBarThickness: 38
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 20 } },
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "bottom",
          labels: { boxWidth: 12, font: { size: 11 } }
        },
        datalabels: {
          anchor: "end",
          align: "top",
          offset: 2,
          color: "#1E3A5F",
          font: { size: 10, weight: "700" },
          formatter: (val) => (val > 0 ? formatRupiahSingkat(val) : "")
        },
        tooltip: {
          callbacks: {
            label: (c) => `${c.dataset.label}: ${formatRupiah(c.parsed.y)}`,
            afterBody: (items) => {
              if (!items.length) return "";
              const idx = items[0].dataIndex;
              const row = validCampaigns[idx];
              if (row.anggaran > 0) {
                const roas = (row.penjualan / row.anggaran).toFixed(2).replace(".", ",");
                return `ROAS: ${roas}x`;
              }
              return "ROAS: (Anggaran belum diisi di Campaign Tracker)";
            }
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) => formatRupiahSingkat(val)
          }
        }
      }
    }
  });
}

function openModal(index = null) {
  editIndex = index;
  const db = loadDB();
  populateKampanyeDatalist();

  const modal = document.getElementById("perf-modal");
  const title = document.getElementById("modal-title");
  const form = document.getElementById("perf-form");

  if (index === null) {
    title.textContent = "Tambah Catatan Performa";
    form.reset();
    const selectedFilterUmkm = document.getElementById("filter-umkm").value;
    populateUmkmModalSelect(db, selectedFilterUmkm);

    const nextIdx = (db.Performance_Dashboard || []).length + 1;
    document.getElementById("f-periode").value = `Mgg ${nextIdx}`;
    document.getElementById("f-kanal").value = "Instagram";
    document.getElementById("f-jangkauan").value = 0;
    document.getElementById("f-interaksi").value = 0;
    document.getElementById("f-pesan").value = 0;
    document.getElementById("f-penjualan").value = 0;
  } else {
    title.textContent = "Edit Catatan Performa";
    const item = db.Performance_Dashboard[index];
    populateUmkmModalSelect(db, String(item["Nama UMKM"] || "").trim());

    document.getElementById("f-periode").value = item["Minggu / Periode"] || "";
    document.getElementById("f-kanal").value = item["Kanal"] || "Instagram";
    document.getElementById("f-kampanye").value = item["Kampanye"] || "";
    document.getElementById("f-jangkauan").value = item["Jangkauan"] || 0;
    document.getElementById("f-interaksi").value = item["Interaksi"] || 0;
    document.getElementById("f-pesan").value = item["Pesan Masuk"] || 0;
    document.getElementById("f-penjualan").value = item["Penjualan (Rp)"] || 0;
    document.getElementById("f-catatan").value = item["Catatan Evaluasi"] || "";
  }

  modal.classList.add("open");
}

function closeModal() {
  document.getElementById("perf-modal").classList.remove("open");
  editIndex = null;
}

function savePerformance(e) {
  e.preventDefault();
  const umkm = document.getElementById("f-umkm").value.trim();
  if (!umkm) {
    if (typeof showToast === "function") {
      showToast("Silakan pilih UMKM terlebih dahulu.", "warning");
    }
    return;
  }

  const db = loadDB();
  if (!db.Performance_Dashboard) db.Performance_Dashboard = [];

  const record = {
    "Nama UMKM": umkm,
    "Minggu / Periode": document.getElementById("f-periode").value.trim(),
    "Kanal": document.getElementById("f-kanal").value,
    "Kampanye": document.getElementById("f-kampanye").value.trim(),
    "Jangkauan": Number(document.getElementById("f-jangkauan").value) || 0,
    "Interaksi": Number(document.getElementById("f-interaksi").value) || 0,
    "Pesan Masuk": Number(document.getElementById("f-pesan").value) || 0,
    "Penjualan (Rp)": Number(document.getElementById("f-penjualan").value) || 0,
    "Catatan Evaluasi": document.getElementById("f-catatan").value.trim()
  };

  if (editIndex === null) {
    db.Performance_Dashboard.push(record);
  } else {
    db.Performance_Dashboard[editIndex] = record;
  }

  saveDB(db);
  closeModal();
  renderPerformance();
}

function deletePerformance(index) {
  const db = loadDB();
  const item = db.Performance_Dashboard[index];
  const label = item["Nama UMKM"]
    ? `${item["Nama UMKM"]} - ${item["Minggu / Periode"]} (${item["Kanal"]})`
    : `${item["Minggu / Periode"]} - ${item["Kanal"]}`;
  if (!confirm(`Hapus data performa "${label}"?`)) return;

  db.Performance_Dashboard.splice(index, 1);
  saveDB(db);
  renderPerformance();
}

document.addEventListener("DOMContentLoaded", async () => {
  initDataToolbar(renderPerformance);

  document.getElementById("filter-umkm").addEventListener("change", renderPerformance);
  document.getElementById("filter-kanal").addEventListener("change", renderPerformance);
  document.getElementById("btn-add").addEventListener("click", () => openModal(null));
  document.getElementById("btn-close-modal").addEventListener("click", closeModal);
  document.getElementById("btn-cancel").addEventListener("click", closeModal);
  document.getElementById("perf-form").addEventListener("submit", savePerformance);

  await initDB();

  // Dukung deep-link dari Beranda (?umkm=Nama%20UMKM)
  const params = new URLSearchParams(window.location.search);
  const initialUmkm = params.get("umkm");
  if (initialUmkm) {
    populateUmkmFilter(loadDB());
    const sel = document.getElementById("filter-umkm");
    if (sel) sel.value = initialUmkm;
  }

  renderPerformance();
});

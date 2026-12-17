let editIndex = null;
let umkmSalesChartInstance = null;
let salesChartInstance = null;
let engagementChartInstance = null;

function formatAngka(num) {
  return (Number(num) || 0).toLocaleString("id-ID");
}

function formatRupiah(num) {
  return "Rp " + (Number(num) || 0).toLocaleString("id-ID");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

function renderPerformance() {
  const db = loadDB();
  populateUmkmFilter(db);

  const allRows = db.Performance_Dashboard || [];
  const umkmFilter = document.getElementById("filter-umkm").value;
  const kanalFilter = document.getElementById("filter-kanal").value;
  const tbody = document.getElementById("perf-tbody");

  // Baris yang difilter berdasarkan Kanal (untuk perbandingan pendapatan antar-UMKM)
  const kanalFilteredRows = allRows.filter((item) => {
    if (!kanalFilter) return true;
    return String(item["Kanal"] || "") === kanalFilter;
  });

  // Baris yang difilter berdasarkan UMKM + Kanal (untuk KPI, Tren, Interaksi, & Tabel)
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
  const umkmSalesCtx = document.getElementById("umkmSalesChart").getContext("2d");
  const salesCtx = document.getElementById("salesChart").getContext("2d");
  const engCtx = document.getElementById("engagementChart").getContext("2d");

  if (umkmSalesChartInstance) umkmSalesChartInstance.destroy();
  if (salesChartInstance) salesChartInstance.destroy();
  if (engagementChartInstance) engagementChartInstance.destroy();

  // 1. Bar Chart: Pendapatan (Penjualan) per UMKM
  const umkmMap = {};
  getAllUmkmList(db).forEach((nama) => {
    umkmMap[nama] = 0;
  });
  kanalFilteredRows.forEach((r) => {
    const nama = String(r["Nama UMKM"] || "").trim() || "Tanpa UMKM";
    umkmMap[nama] = (umkmMap[nama] || 0) + (Number(r["Penjualan (Rp)"]) || 0);
  });

  const umkmEntries = Object.entries(umkmMap).sort((a, b) => b[1] - a[1]);
  const umkmLabels = umkmEntries.map(([nama]) => nama);
  const umkmValues = umkmEntries.map(([, total]) => total);

  const palette = ["#1F7A8C", "#2E64A8", "#2D7D5B", "#6B4E9B", "#C87D28", "#1E3A5F"];
  const umkmColors = umkmLabels.map((nama, idx) => {
    if (umkmFilter) {
      return nama === umkmFilter ? "#1F7A8C" : "rgba(148, 163, 184, 0.35)";
    }
    return palette[idx % palette.length];
  });

  const subtitleEl = document.getElementById("umkm-chart-subtitle");
  if (subtitleEl) {
    const parts = [];
    if (kanalFilter) parts.push(`Kanal: ${kanalFilter}`);
    if (umkmFilter) parts.push(`Sorotan: ${umkmFilter}`);
    subtitleEl.textContent =
      parts.length > 0
        ? `Akumulasi penjualan (Rp) per UMKM • ${parts.join(" • ")}`
        : "Akumulasi total penjualan (Rp) masing-masing UMKM";
  }

  umkmSalesChartInstance = new Chart(umkmSalesCtx, {
    type: "bar",
    data: {
      labels: umkmLabels,
      datasets: [
        {
          label: "Pendapatan (Rp)",
          data: umkmValues,
          backgroundColor: umkmColors,
          borderRadius: 6,
          maxBarThickness: 56
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => "Pendapatan: " + formatRupiah(ctx.parsed.y)
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) => "Rp " + Number(val).toLocaleString("id-ID")
          }
        }
      }
    }
  });

  // 2. Line Chart: Tren Penjualan per baris/periode
  const labelsPeriode = rows.map((r, idx) => {
    const periode = r["Minggu / Periode"] || `Data ${idx + 1}`;
    const umkm = String(r["Nama UMKM"] || "").trim();
    return !umkmFilter && umkm ? `${periode} (${umkm})` : periode;
  });
  const valuesPenjualan = rows.map((r) => Number(r["Penjualan (Rp)"]) || 0);

  salesChartInstance = new Chart(salesCtx, {
    type: "line",
    data: {
      labels: labelsPeriode,
      datasets: [
        {
          label: "Penjualan (Rp)",
          data: valuesPenjualan,
          borderColor: "#1F7A8C",
          backgroundColor: "rgba(31, 122, 140, 0.12)",
          borderWidth: 2.5,
          tension: 0.3,
          fill: true
        }
      ]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => "Penjualan: " + formatRupiah(ctx.parsed.y)
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) => "Rp " + Number(val).toLocaleString("id-ID")
          }
        }
      }
    }
  });

  // 3. Bar Chart: Akumulasi Interaksi per Kanal
  const kanalMap = {};
  rows.forEach((r) => {
    const k = r["Kanal"] || "Lainnya";
    kanalMap[k] = (kanalMap[k] || 0) + (Number(r["Interaksi"]) || 0);
  });

  const kanalLabels = Object.keys(kanalMap);
  const kanalValues = Object.values(kanalMap);

  engagementChartInstance = new Chart(engCtx, {
    type: "bar",
    data: {
      labels: kanalLabels,
      datasets: [
        {
          label: "Interaksi",
          data: kanalValues,
          backgroundColor: ["#2E64A8", "#2D7D5B", "#6B4E9B", "#C87D28", "#1F7A8C"],
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: {
          beginAtZero: true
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
  renderPerformance();
});

let editIndex = null;
let salesChartInstance = null;
let engagementChartInstance = null;

function formatAngka(num) {
  return (Number(num) || 0).toLocaleString("id-ID");
}

function formatRupiah(num) {
  return "Rp " + (Number(num) || 0).toLocaleString("id-ID");
}

function populateKampanyeDatalist() {
  const db = loadDB();
  const dl = document.getElementById("kampanye-options");
  if (!dl) return;
  const list = (db.Campaign_Tracker || [])
    .map((c) => c["Nama Kampanye"])
    .filter(Boolean);
  dl.innerHTML = list.map((nama) => `<option value="${nama}"></option>`).join("");
}

function renderPerformance() {
  const db = loadDB();
  const allRows = db.Performance_Dashboard || [];
  const kanalFilter = document.getElementById("filter-kanal").value;
  const tbody = document.getElementById("perf-tbody");

  const filtered = allRows
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      if (!kanalFilter) return true;
      return String(item["Kanal"] || "") === kanalFilter;
    });

  // Hitung KPI & Total berdasarkan data yang tampil (atau seluruh data jika tanpa filter)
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
        <td colspan="9" class="empty-state">
          Belum ada catatan performa. Silakan klik <strong>Import Excel (.xlsx)</strong> atau <strong>+ Tambah Performa</strong>.
        </td>
      </tr>
    `;
  } else {
    const rowsHtml = filtered
      .map(
        ({ item, index }) => `
        <tr>
          <td style="white-space:nowrap;"><strong>${item["Minggu / Periode"] || "-"}</strong></td>
          <td><span class="badge badge-blue">${item["Kanal"] || "-"}</span></td>
          <td>${item["Kampanye"] || "-"}</td>
          <td style="text-align:right; white-space:nowrap;">${formatAngka(item["Jangkauan"])}</td>
          <td style="text-align:right; white-space:nowrap;">${formatAngka(item["Interaksi"])}</td>
          <td style="text-align:right; white-space:nowrap;">${formatAngka(item["Pesan Masuk"])}</td>
          <td style="text-align:right; white-space:nowrap;">${formatRupiah(item["Penjualan (Rp)"])}</td>
          <td>${item["Catatan Evaluasi"] || "-"}</td>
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
        <td colspan="3">TOTAL</td>
        <td style="text-align:right; white-space:nowrap;">${formatAngka(totalJangkauan)}</td>
        <td style="text-align:right; white-space:nowrap;">${formatAngka(totalInteraksi)}</td>
        <td style="text-align:right; white-space:nowrap;">${formatAngka(totalPesan)}</td>
        <td style="text-align:right; white-space:nowrap;">${formatRupiah(totalPenjualan)}</td>
        <td colspan="2"></td>
      </tr>
    `;

    tbody.innerHTML = rowsHtml + totalHtml;
  }

  renderCharts(sourceForMetrics);
}

function renderCharts(rows) {
  const salesCtx = document.getElementById("salesChart").getContext("2d");
  const engCtx = document.getElementById("engagementChart").getContext("2d");

  if (salesChartInstance) salesChartInstance.destroy();
  if (engagementChartInstance) engagementChartInstance.destroy();

  // Line Chart: Tren Penjualan per baris/periode
  const labelsPeriode = rows.map((r, idx) => r["Minggu / Periode"] || `Data ${idx + 1}`);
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
        legend: { display: false }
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

  // Bar Chart: Akumulasi Interaksi per Kanal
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
  populateKampanyeDatalist();

  const modal = document.getElementById("perf-modal");
  const title = document.getElementById("modal-title");
  const form = document.getElementById("perf-form");

  if (index === null) {
    title.textContent = "Tambah Catatan Performa";
    form.reset();
    const db = loadDB();
    const nextIdx = (db.Performance_Dashboard || []).length + 1;
    document.getElementById("f-periode").value = `Mgg ${nextIdx}`;
    document.getElementById("f-kanal").value = "Instagram";
    document.getElementById("f-jangkauan").value = 0;
    document.getElementById("f-interaksi").value = 0;
    document.getElementById("f-pesan").value = 0;
    document.getElementById("f-penjualan").value = 0;
  } else {
    title.textContent = "Edit Catatan Performa";
    const item = loadDB().Performance_Dashboard[index];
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
  const db = loadDB();
  if (!db.Performance_Dashboard) db.Performance_Dashboard = [];

  const record = {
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
  if (!confirm(`Hapus data performa "${item["Minggu / Periode"]} - ${item["Kanal"]}"?`)) return;

  db.Performance_Dashboard.splice(index, 1);
  saveDB(db);
  renderPerformance();
}

document.addEventListener("DOMContentLoaded", () => {
  renderPerformance();

  document.getElementById("filter-kanal").addEventListener("change", renderPerformance);
  document.getElementById("btn-add").addEventListener("click", () => openModal(null));
  document.getElementById("btn-close-modal").addEventListener("click", closeModal);
  document.getElementById("btn-cancel").addEventListener("click", closeModal);
  document.getElementById("perf-form").addEventListener("submit", savePerformance);

  document.getElementById("input-excel").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    importExcelFile(file, () => {
      renderPerformance();
      alert("File Excel berhasil dimuat ke IMC HUB!");
    });
  });

  document.getElementById("btn-export").addEventListener("click", exportExcelFile);
});
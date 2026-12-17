function formatRupiahSingkat(angka) {
  const num = Number(angka) || 0;
  if (num >= 1_000_000) {
    return "Rp " + (num / 1_000_000).toFixed(1).replace(".", ",") + " jt";
  }
  return "Rp " + num.toLocaleString("id-ID");
}

function renderBeranda() {
  const db = loadDB();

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

  document.getElementById("kpi-konten").textContent = totalKonten;
  document.getElementById("kpi-produk").textContent = totalProduk;
  document.getElementById("kpi-aset").textContent = totalAset;
  document.getElementById("kpi-kampanye").textContent = kampanyeAktif;
  document.getElementById("kpi-penjualan").textContent = formatRupiahSingkat(totalPenjualan);

  // Render Aktivitas Terbaru
  const activityContainer = document.getElementById("activity-list");
  const items = [];

  (db.Content_Planner || []).slice(0, 2).forEach((c) => {
    items.push({
      title: `Konten "${c["Tema / Judul Konten"]}"`,
      meta: `${c["Kanal"]} • ${c["Tanggal"]} • PIC: ${c["PIC"]}`,
      badge: c["Status"],
      badgeClass: "badge-blue"
    });
  });

  (db.Asset_Library || []).slice(0, 1).forEach((a) => {
    items.push({
      title: `Aset "${a["Nama Aset"]}" tersimpan`,
      meta: `${a["Jenis Aset"]} • ${a["Produk Terkait"]}`,
      badge: "Asset Library",
      badgeClass: "badge-purple"
    });
  });

  (db.Campaign_Tracker || []).slice(0, 1).forEach((k) => {
    items.push({
      title: `Kampanye: ${k["Nama Kampanye"]}`,
      meta: `${k["Tanggal Mulai"]} s/d ${k["Tanggal Selesai"]}`,
      badge: k["Status"],
      badgeClass: "badge-amber"
    });
  });

  activityContainer.innerHTML = items
    .map(
      (item) => `
      <div class="activity-item">
        <div>
          <div class="activity-title">${item.title}</div>
          <div class="activity-meta">${item.meta}</div>
        </div>
        <span class="badge ${item.badgeClass}">${item.badge}</span>
      </div>
    `
    )
    .join("");
}

document.addEventListener("DOMContentLoaded", () => {
  renderBeranda();

  document.getElementById("input-excel").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    importExcelFile(file, () => {
      renderBeranda();
      alert("File Excel berhasil dimuat ke IMC HUB!");
    });
  });

  document.getElementById("btn-export").addEventListener("click", () => {
    exportExcelFile();
  });
});
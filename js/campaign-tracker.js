let editIndex = null;
const campaignPaginator = createTablePaginator("campaign_tracker", 10);

function formatRupiah(num) {
  return "Rp " + (Number(num) || 0).toLocaleString("id-ID");
}

function getCampaignBadgeClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "selesai") return "badge-green";
  if (s === "berjalan") return "badge-amber";
  return "badge-blue";
}

function renderCampaigns() {
  const db = loadDB();
  const list = db.Campaign_Tracker || [];
  const keyword = document.getElementById("search-campaign").value.trim().toLowerCase();
  const statusFilter = document.getElementById("filter-status").value;
  const tbody = document.getElementById("campaign-tbody");

  const filtered = list
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      const matchStatus = !statusFilter || String(item["Status"] || "") === statusFilter;
      if (!matchStatus) return false;
      if (!keyword) return true;
      return (
        String(item["ID Kampanye"] || "").toLowerCase().includes(keyword) ||
        String(item["Nama Kampanye"] || "").toLowerCase().includes(keyword) ||
        String(item["Tujuan"] || "").toLowerCase().includes(keyword) ||
        String(item["Hasil Sementara"] || "").toLowerCase().includes(keyword)
      );
    });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="empty-state">
          Belum ada data kampanye. Silakan klik <strong>Import ▾</strong> (JSON / Excel) atau <strong>+ Tambah Kampanye</strong>.
        </td>
      </tr>
    `;
    const emptyMeta = campaignPaginator.slice([]);
    campaignPaginator.renderControls("campaign-pagination", emptyMeta, renderCampaigns);
    return;
  }

  const pageMeta = campaignPaginator.slice(filtered);

  tbody.innerHTML = pageMeta.pageItems
    .map(
      ({ item, index }) => `
      <tr>
        <td><strong>${item["ID Kampanye"] || "-"}</strong></td>
        <td>${item["Nama Kampanye"] || "-"}</td>
        <td>${item["Tujuan"] || "-"}</td>
        <td style="white-space:nowrap;">${item["Tanggal Mulai"] || "-"}</td>
        <td style="white-space:nowrap;">${item["Tanggal Selesai"] || "-"}</td>
        <td style="white-space:nowrap;">${formatRupiah(item["Anggaran (Rp)"])}</td>
        <td><span class="badge ${getCampaignBadgeClass(item["Status"])}">${item["Status"] || "-"}</span></td>
        <td>${item["Hasil Sementara"] || "-"}</td>
        <td style="white-space:nowrap;">
          <button class="btn btn-sm" onclick="openModal(${index})">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="deleteCampaign(${index})">Hapus</button>
        </td>
      </tr>
    `
    )
    .join("");

  campaignPaginator.renderControls("campaign-pagination", pageMeta, renderCampaigns);
}

function openModal(index = null) {
  editIndex = index;
  const modal = document.getElementById("campaign-modal");
  const title = document.getElementById("modal-title");
  const form = document.getElementById("campaign-form");

  if (index === null) {
    title.textContent = "Tambah Kampanye Baru";
    form.reset();
    const db = loadDB();
    const nextNum = String((db.Campaign_Tracker || []).length + 1).padStart(3, "0");
    document.getElementById("f-id").value = `CMP-${nextNum}`;
    document.getElementById("f-status").value = "Rencana";
  } else {
    title.textContent = "Edit Kampanye";
    const item = loadDB().Campaign_Tracker[index];
    document.getElementById("f-id").value = item["ID Kampanye"] || "";
    document.getElementById("f-nama").value = item["Nama Kampanye"] || "";
    document.getElementById("f-tujuan").value = item["Tujuan"] || "";
    document.getElementById("f-mulai").value = item["Tanggal Mulai"] || "";
    document.getElementById("f-selesai").value = item["Tanggal Selesai"] || "";
    document.getElementById("f-anggaran").value = item["Anggaran (Rp)"] || 0;
    document.getElementById("f-status").value = item["Status"] || "Rencana";
    document.getElementById("f-hasil").value = item["Hasil Sementara"] || "";
  }

  modal.classList.add("open");
}

function closeModal() {
  document.getElementById("campaign-modal").classList.remove("open");
  editIndex = null;
}

function saveCampaign(e) {
  e.preventDefault();
  const db = loadDB();
  if (!db.Campaign_Tracker) db.Campaign_Tracker = [];

  const record = {
    "ID Kampanye": document.getElementById("f-id").value.trim(),
    "Nama Kampanye": document.getElementById("f-nama").value.trim(),
    "Tujuan": document.getElementById("f-tujuan").value.trim(),
    "Tanggal Mulai": document.getElementById("f-mulai").value,
    "Tanggal Selesai": document.getElementById("f-selesai").value,
    "Anggaran (Rp)": Number(document.getElementById("f-anggaran").value) || 0,
    "Status": document.getElementById("f-status").value,
    "Hasil Sementara": document.getElementById("f-hasil").value.trim()
  };

  if (editIndex === null) {
    db.Campaign_Tracker.push(record);
  } else {
    db.Campaign_Tracker[editIndex] = record;
  }

  saveDB(db);
  closeModal();
  renderCampaigns();
}

function deleteCampaign(index) {
  const db = loadDB();
  const item = db.Campaign_Tracker[index];
  if (!confirm(`Hapus kampanye "${item["Nama Kampanye"]}"?`)) return;

  db.Campaign_Tracker.splice(index, 1);
  saveDB(db);
  renderCampaigns();
}

document.addEventListener("DOMContentLoaded", async () => {
  initDataToolbar(renderCampaigns);

  document.getElementById("search-campaign").addEventListener("input", () => {
    campaignPaginator.resetPage();
    renderCampaigns();
  });
  document.getElementById("filter-status").addEventListener("change", () => {
    campaignPaginator.resetPage();
    renderCampaigns();
  });
  document.getElementById("btn-add").addEventListener("click", () => openModal(null));
  document.getElementById("btn-close-modal").addEventListener("click", closeModal);
  document.getElementById("btn-cancel").addEventListener("click", closeModal);
  document.getElementById("campaign-form").addEventListener("submit", saveCampaign);

  await initDB();
  renderCampaigns();
});
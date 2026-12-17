let editIndex = null;
const assetPaginator = createTablePaginator("asset_library", 10);

function getAssetBadgeClass(jenis) {
  const j = String(jenis || "").toLowerCase();
  if (j === "foto") return "badge-green";
  if (j === "desain") return "badge-purple";
  if (j === "video") return "badge-blue";
  if (j === "caption") return "badge-amber";
  return "badge-blue";
}

function populateProdukSelect(selectedValue = "") {
  populateProductLookupSelect("f-produk", selectedValue);
}

function renderAssets() {
  const db = loadDB();
  const list = db.Asset_Library || [];
  const keyword = document.getElementById("search-asset").value.trim().toLowerCase();
  const jenisFilter = document.getElementById("filter-jenis").value;
  const tbody = document.getElementById("asset-tbody");

  const filtered = list
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      const matchJenis = !jenisFilter || String(item["Jenis Aset"] || "") === jenisFilter;
      if (!matchJenis) return false;
      if (!keyword) return true;
      return (
        String(item["ID Aset"] || "").toLowerCase().includes(keyword) ||
        String(item["Nama Aset"] || "").toLowerCase().includes(keyword) ||
        String(item["Produk Terkait"] || "").toLowerCase().includes(keyword) ||
        String(item["Caption / Catatan"] || "").toLowerCase().includes(keyword)
      );
    });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="empty-state">
          Belum ada aset promosi. Silakan klik <strong>Import ▾</strong> (JSON / Excel) atau <strong>+ Tambah Aset</strong>.
        </td>
      </tr>
    `;
    const emptyMeta = assetPaginator.slice([]);
    assetPaginator.renderControls("asset-pagination", emptyMeta, renderAssets);
    return;
  }

  const pageMeta = assetPaginator.slice(filtered);

  tbody.innerHTML = pageMeta.pageItems
    .map(({ item, index }) => {
      const rawLink = String(item["Link File / Drive"] || "").trim();
      const safeLink =
        rawLink && (rawLink.startsWith("http://") || rawLink.startsWith("https://"))
          ? `<a href="${rawLink}" target="_blank" rel="noopener noreferrer">Buka Link</a>`
          : rawLink || "-";

      return `
        <tr>
          <td><strong>${item["ID Aset"] || "-"}</strong></td>
          <td>${item["Nama Aset"] || "-"}</td>
          <td><span class="badge ${getAssetBadgeClass(item["Jenis Aset"])}">${item["Jenis Aset"] || "-"}</span></td>
          <td>${item["Produk Terkait"] || "-"}</td>
          <td style="white-space:nowrap;">${safeLink}</td>
          <td>${item["Caption / Catatan"] || "-"}</td>
          <td style="white-space:nowrap;">${item["Tanggal Upload"] || "-"}</td>
          <td style="white-space:nowrap;">
            <button class="btn btn-sm" onclick="openModal(${index})">Edit</button>
            <button class="btn btn-sm btn-danger" onclick="deleteAsset(${index})">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join("");

  assetPaginator.renderControls("asset-pagination", pageMeta, renderAssets);
}

function openModal(index = null) {
  editIndex = index;

  const modal = document.getElementById("asset-modal");
  const title = document.getElementById("modal-title");
  const form = document.getElementById("asset-form");

  if (index === null) {
    title.textContent = "Tambah Aset Promosi";
    form.reset();
    populateProdukSelect("");
    const db = loadDB();
    const nextNum = String((db.Asset_Library || []).length + 1).padStart(3, "0");
    document.getElementById("f-id").value = `AST-${nextNum}`;
    document.getElementById("f-jenis").value = "Foto";
    document.getElementById("f-tanggal").value = new Date().toISOString().slice(0, 10);
  } else {
    title.textContent = "Edit Aset Promosi";
    const item = loadDB().Asset_Library[index];
    populateProdukSelect(item["Produk Terkait"] || "");
    document.getElementById("f-id").value = item["ID Aset"] || "";
    document.getElementById("f-nama").value = item["Nama Aset"] || "";
    document.getElementById("f-jenis").value = item["Jenis Aset"] || "Foto";
    document.getElementById("f-link").value = item["Link File / Drive"] || "";
    document.getElementById("f-caption").value = item["Caption / Catatan"] || "";
    document.getElementById("f-tanggal").value = item["Tanggal Upload"] || "";
  }

  modal.classList.add("open");
}

function closeModal() {
  document.getElementById("asset-modal").classList.remove("open");
  editIndex = null;
}

function saveAsset(e) {
  e.preventDefault();
  const db = loadDB();
  if (!db.Asset_Library) db.Asset_Library = [];

  const record = {
    "ID Aset": document.getElementById("f-id").value.trim(),
    "Nama Aset": document.getElementById("f-nama").value.trim(),
    "Jenis Aset": document.getElementById("f-jenis").value,
    "Produk Terkait": document.getElementById("f-produk").value.trim(),
    "Link File / Drive": document.getElementById("f-link").value.trim(),
    "Caption / Catatan": document.getElementById("f-caption").value.trim(),
    "Tanggal Upload": document.getElementById("f-tanggal").value
  };

  if (editIndex === null) {
    db.Asset_Library.push(record);
  } else {
    db.Asset_Library[editIndex] = record;
  }

  saveDB(db);
  closeModal();
  renderAssets();
}

function deleteAsset(index) {
  const db = loadDB();
  const item = db.Asset_Library[index];
  if (!confirm(`Hapus aset "${item["Nama Aset"]}"?`)) return;

  db.Asset_Library.splice(index, 1);
  saveDB(db);
  renderAssets();
}

document.addEventListener("DOMContentLoaded", async () => {
  initDataToolbar(renderAssets);

  document.getElementById("search-asset").addEventListener("input", () => {
    assetPaginator.resetPage();
    renderAssets();
  });
  document.getElementById("filter-jenis").addEventListener("change", () => {
    assetPaginator.resetPage();
    renderAssets();
  });
  document.getElementById("btn-add").addEventListener("click", () => openModal(null));
  document.getElementById("btn-close-modal").addEventListener("click", closeModal);
  document.getElementById("btn-cancel").addEventListener("click", closeModal);
  document.getElementById("asset-form").addEventListener("submit", saveAsset);

  await initDB();
  renderAssets();
});
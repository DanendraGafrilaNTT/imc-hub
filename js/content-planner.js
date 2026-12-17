let editIndex = null;

function getStatusBadgeClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "terbit") return "badge-green";
  if (s === "dijadwalkan") return "badge-blue";
  if (s === "dibuat") return "badge-amber";
  return "badge-purple";
}

function populateProdukDatalist() {
  const db = loadDB();
  const dl = document.getElementById("produk-options");
  if (!dl) return;
  const produkList = (db.Brand_Product || [])
    .map((p) => p["Nama Produk"])
    .filter(Boolean);
  dl.innerHTML = produkList.map((nama) => `<option value="${nama}"></option>`).join("");
}

function renderContentPlanner() {
  const db = loadDB();
  const list = db.Content_Planner || [];
  const keyword = document.getElementById("search-content").value.trim().toLowerCase();
  const statusFilter = document.getElementById("filter-status").value;
  const tbody = document.getElementById("content-tbody");

  const filtered = list
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      const matchStatus = !statusFilter || String(item["Status"] || "") === statusFilter;
      if (!matchStatus) return false;
      if (!keyword) return true;
      return (
        String(item["ID Konten"] || "").toLowerCase().includes(keyword) ||
        String(item["Tema / Judul Konten"] || "").toLowerCase().includes(keyword) ||
        String(item["Kanal"] || "").toLowerCase().includes(keyword) ||
        String(item["Produk Terkait"] || "").toLowerCase().includes(keyword) ||
        String(item["PIC"] || "").toLowerCase().includes(keyword)
      );
    });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="empty-state">
          Belum ada rencana konten. Silakan klik <strong>Import Excel (.xlsx)</strong> atau <strong>+ Tambah Konten</strong>.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map(
      ({ item, index }) => `
      <tr>
        <td><strong>${item["ID Konten"] || "-"}</strong></td>
        <td style="white-space:nowrap;">${item["Tanggal"] || "-"}</td>
        <td>${item["Kanal"] || "-"}</td>
        <td>${item["Format"] || "-"}</td>
        <td>${item["Tema / Judul Konten"] || "-"}</td>
        <td>${item["Produk Terkait"] || "-"}</td>
        <td><span class="badge ${getStatusBadgeClass(item["Status"])}">${item["Status"] || "-"}</span></td>
        <td>${item["PIC"] || "-"}</td>
        <td style="white-space:nowrap;">
          <button class="btn btn-sm" onclick="openModal(${index})">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="deleteContent(${index})">Hapus</button>
        </td>
      </tr>
    `
    )
    .join("");
}

function openModal(index = null) {
  editIndex = index;
  populateProdukDatalist();

  const modal = document.getElementById("content-modal");
  const title = document.getElementById("modal-title");
  const form = document.getElementById("content-form");

  if (index === null) {
    title.textContent = "Tambah Rencana Konten";
    form.reset();
    const db = loadDB();
    const nextNum = String((db.Content_Planner || []).length + 1).padStart(3, "0");
    document.getElementById("f-id").value = `CNT-${nextNum}`;
    document.getElementById("f-status").value = "Ide";
  } else {
    title.textContent = "Edit Rencana Konten";
    const item = loadDB().Content_Planner[index];
    document.getElementById("f-id").value = item["ID Konten"] || "";
    document.getElementById("f-tanggal").value = item["Tanggal"] || "";
    document.getElementById("f-kanal").value = item["Kanal"] || "Instagram";
    document.getElementById("f-format").value = item["Format"] || "";
    document.getElementById("f-tema").value = item["Tema / Judul Konten"] || "";
    document.getElementById("f-produk").value = item["Produk Terkait"] || "";
    document.getElementById("f-status").value = item["Status"] || "Ide";
    document.getElementById("f-pic").value = item["PIC"] || "";
  }

  modal.classList.add("open");
}

function closeModal() {
  document.getElementById("content-modal").classList.remove("open");
  editIndex = null;
}

function saveContent(e) {
  e.preventDefault();
  const db = loadDB();
  if (!db.Content_Planner) db.Content_Planner = [];

  const record = {
    "ID Konten": document.getElementById("f-id").value.trim(),
    "Tanggal": document.getElementById("f-tanggal").value,
    "Kanal": document.getElementById("f-kanal").value,
    "Format": document.getElementById("f-format").value.trim(),
    "Tema / Judul Konten": document.getElementById("f-tema").value.trim(),
    "Produk Terkait": document.getElementById("f-produk").value.trim(),
    "Status": document.getElementById("f-status").value,
    "PIC": document.getElementById("f-pic").value.trim()
  };

  if (editIndex === null) {
    db.Content_Planner.push(record);
  } else {
    db.Content_Planner[editIndex] = record;
  }

  saveDB(db);
  closeModal();
  renderContentPlanner();
}

function deleteContent(index) {
  const db = loadDB();
  const item = db.Content_Planner[index];
  if (!confirm(`Hapus konten "${item["Tema / Judul Konten"]}"?`)) return;

  db.Content_Planner.splice(index, 1);
  saveDB(db);
  renderContentPlanner();
}

document.addEventListener("DOMContentLoaded", () => {
  renderContentPlanner();

  document.getElementById("search-content").addEventListener("input", renderContentPlanner);
  document.getElementById("filter-status").addEventListener("change", renderContentPlanner);
  document.getElementById("btn-add").addEventListener("click", () => openModal(null));
  document.getElementById("btn-close-modal").addEventListener("click", closeModal);
  document.getElementById("btn-cancel").addEventListener("click", closeModal);
  document.getElementById("content-form").addEventListener("submit", saveContent);

  document.getElementById("input-excel").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    importExcelFile(file, () => {
      renderContentPlanner();
      alert("File Excel berhasil dimuat ke IMC HUB!");
    });
  });

  document.getElementById("btn-export").addEventListener("click", exportExcelFile);
});
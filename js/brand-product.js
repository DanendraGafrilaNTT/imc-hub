let editIndex = null;
const productPaginator = createTablePaginator("brand_product", 10);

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

function getUniqueUmkmList(db) {
  const set = new Set();
  (db.Brand_Product || []).forEach((p) => {
    const nama = String(p["Nama UMKM"] || "").trim();
    if (nama) set.add(nama);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
}

function populateUmkmControls(db) {
  const umkmList = getUniqueUmkmList(db);

  // Filter dropdown
  const filterSelect = document.getElementById("filter-umkm");
  if (filterSelect) {
    const prevValue = filterSelect.value;
    filterSelect.innerHTML =
      `<option value="">Semua UMKM</option>` +
      umkmList
        .map((nama) => `<option value="${escapeHtml(nama)}">${escapeHtml(nama)}</option>`)
        .join("");
    if (umkmList.includes(prevValue)) {
      filterSelect.value = prevValue;
    }
  }

  // Datalist autocomplete di modal
  const datalist = document.getElementById("umkm-options");
  if (datalist) {
    datalist.innerHTML = umkmList
      .map((nama) => `<option value="${escapeHtml(nama)}"></option>`)
      .join("");
  }
}

function renderProducts() {
  const db = loadDB();
  populateUmkmControls(db);

  const list = db.Brand_Product || [];
  const keyword = document.getElementById("search-product").value.trim().toLowerCase();
  const umkmFilter = document.getElementById("filter-umkm").value;
  const tbody = document.getElementById("product-tbody");

  const filtered = list
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      const matchUmkm = !umkmFilter || String(item["Nama UMKM"] || "").trim() === umkmFilter;
      if (!matchUmkm) return false;
      if (!keyword) return true;
      return (
        String(item["Kode Produk"] || "").toLowerCase().includes(keyword) ||
        String(item["Nama UMKM"] || "").toLowerCase().includes(keyword) ||
        String(item["Nama Produk"] || "").toLowerCase().includes(keyword) ||
        String(item["Kategori"] || "").toLowerCase().includes(keyword)
      );
    });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="empty-state">
          Belum ada data produk. Silakan klik <strong>Import ▾</strong> (JSON / Excel) atau <strong>+ Tambah Produk</strong>.
        </td>
      </tr>
    `;
    const emptyMeta = productPaginator.slice([]);
    productPaginator.renderControls("product-pagination", emptyMeta, renderProducts);
    return;
  }

  const pageMeta = productPaginator.slice(filtered);

  tbody.innerHTML = pageMeta.pageItems
    .map(
      ({ item, index }) => `
      <tr>
        <td><strong>${escapeHtml(item["Kode Produk"] || "-")}</strong></td>
        <td><span class="badge badge-blue">${escapeHtml(item["Nama UMKM"] || "-")}</span></td>
        <td>${escapeHtml(item["Nama Produk"] || "-")}</td>
        <td><span class="badge badge-green">${escapeHtml(item["Kategori"] || "-")}</span></td>
        <td style="white-space:nowrap;">${formatRupiah(item["Harga (Rp)"])}</td>
        <td>${escapeHtml(item["Target Pasar"] || "-")}</td>
        <td>${escapeHtml(item["Keunggulan"] || "-")}</td>
        <td>${escapeHtml(item["Pesan Kunci"] || "-")}</td>
        <td>${escapeHtml(item["Gaya Bahasa"] || "-")}</td>
        <td style="white-space:nowrap;">
          <button class="btn btn-sm" onclick="openModal(${index})">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="deleteProduct(${index})">Hapus</button>
        </td>
      </tr>
    `
    )
    .join("");

  productPaginator.renderControls("product-pagination", pageMeta, renderProducts);
}

function openModal(index = null) {
  editIndex = index;
  const db = loadDB();
  populateUmkmControls(db);

  const modal = document.getElementById("product-modal");
  const title = document.getElementById("modal-title");
  const form = document.getElementById("product-form");

  if (index === null) {
    title.textContent = "Tambah Produk Baru";
    form.reset();
    const nextNum = String((db.Brand_Product || []).length + 1).padStart(3, "0");
    document.getElementById("f-kode").value = `PRD-${nextNum}`;
    const selectedUmkm = document.getElementById("filter-umkm").value;
    if (selectedUmkm) {
      document.getElementById("f-umkm").value = selectedUmkm;
    }
  } else {
    title.textContent = "Edit Produk";
    const item = db.Brand_Product[index];
    document.getElementById("f-kode").value = item["Kode Produk"] || "";
    document.getElementById("f-umkm").value = item["Nama UMKM"] || "";
    document.getElementById("f-nama").value = item["Nama Produk"] || "";
    document.getElementById("f-kategori").value = item["Kategori"] || "";
    document.getElementById("f-harga").value = item["Harga (Rp)"] || 0;
    document.getElementById("f-target").value = item["Target Pasar"] || "";
    document.getElementById("f-keunggulan").value = item["Keunggulan"] || "";
    document.getElementById("f-pesan").value = item["Pesan Kunci"] || "";
    document.getElementById("f-gaya").value = item["Gaya Bahasa"] || "";
  }

  modal.classList.add("open");
}

function closeModal() {
  document.getElementById("product-modal").classList.remove("open");
  editIndex = null;
}

function saveProduct(e) {
  e.preventDefault();
  const db = loadDB();
  if (!db.Brand_Product) db.Brand_Product = [];

  const record = {
    "Kode Produk": document.getElementById("f-kode").value.trim(),
    "Nama UMKM": document.getElementById("f-umkm").value.trim(),
    "Nama Produk": document.getElementById("f-nama").value.trim(),
    "Kategori": document.getElementById("f-kategori").value.trim(),
    "Harga (Rp)": Number(document.getElementById("f-harga").value) || 0,
    "Target Pasar": document.getElementById("f-target").value.trim(),
    "Keunggulan": document.getElementById("f-keunggulan").value.trim(),
    "Pesan Kunci": document.getElementById("f-pesan").value.trim(),
    "Gaya Bahasa": document.getElementById("f-gaya").value.trim()
  };

  if (editIndex === null) {
    db.Brand_Product.push(record);
  } else {
    db.Brand_Product[editIndex] = record;
  }

  saveDB(db);
  closeModal();
  renderProducts();
}

function deleteProduct(index) {
  const db = loadDB();
  const item = db.Brand_Product[index];
  if (!confirm(`Hapus produk "${item["Nama Produk"]}"?`)) return;

  db.Brand_Product.splice(index, 1);
  saveDB(db);
  renderProducts();
}

document.addEventListener("DOMContentLoaded", async () => {
  initDataToolbar(renderProducts);

  document.getElementById("search-product").addEventListener("input", () => {
    productPaginator.resetPage();
    renderProducts();
  });
  document.getElementById("filter-umkm").addEventListener("change", () => {
    productPaginator.resetPage();
    renderProducts();
  });
  document.getElementById("btn-add").addEventListener("click", () => openModal(null));
  document.getElementById("btn-close-modal").addEventListener("click", closeModal);
  document.getElementById("btn-cancel").addEventListener("click", closeModal);
  document.getElementById("product-form").addEventListener("submit", saveProduct);

  await initDB();
  renderProducts();
});

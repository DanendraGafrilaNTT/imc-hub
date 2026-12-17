let editIndex = null;

function formatRupiah(num) {
  return "Rp " + (Number(num) || 0).toLocaleString("id-ID");
}

function renderProducts() {
  const db = loadDB();
  const list = db.Brand_Product || [];
  const keyword = document.getElementById("search-product").value.trim().toLowerCase();
  const tbody = document.getElementById("product-tbody");

  const filtered = list
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      if (!keyword) return true;
      return (
        String(item["Kode Produk"] || "").toLowerCase().includes(keyword) ||
        String(item["Nama Produk"] || "").toLowerCase().includes(keyword) ||
        String(item["Kategori"] || "").toLowerCase().includes(keyword)
      );
    });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="empty-state">
          Belum ada data produk. Silakan klik <strong>Import Excel (.xlsx)</strong> atau <strong>+ Tambah Produk</strong>.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map(
      ({ item, index }) => `
      <tr>
        <td><strong>${item["Kode Produk"] || "-"}</strong></td>
        <td>${item["Nama Produk"] || "-"}</td>
        <td><span class="badge badge-green">${item["Kategori"] || "-"}</span></td>
        <td style="white-space:nowrap;">${formatRupiah(item["Harga (Rp)"])}</td>
        <td>${item["Target Pasar"] || "-"}</td>
        <td>${item["Keunggulan"] || "-"}</td>
        <td>${item["Pesan Kunci"] || "-"}</td>
        <td>${item["Gaya Bahasa"] || "-"}</td>
        <td style="white-space:nowrap;">
          <button class="btn btn-sm" onclick="openModal(${index})">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="deleteProduct(${index})">Hapus</button>
        </td>
      </tr>
    `
    )
    .join("");
}

function openModal(index = null) {
  editIndex = index;
  const modal = document.getElementById("product-modal");
  const title = document.getElementById("modal-title");
  const form = document.getElementById("product-form");

  if (index === null) {
    title.textContent = "Tambah Produk Baru";
    form.reset();
    const db = loadDB();
    const nextNum = String((db.Brand_Product || []).length + 1).padStart(3, "0");
    document.getElementById("f-kode").value = `PRD-${nextNum}`;
  } else {
    title.textContent = "Edit Produk";
    const item = loadDB().Brand_Product[index];
    document.getElementById("f-kode").value = item["Kode Produk"] || "";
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

document.addEventListener("DOMContentLoaded", () => {
  renderProducts();

  document.getElementById("search-product").addEventListener("input", renderProducts);
  document.getElementById("btn-add").addEventListener("click", () => openModal(null));
  document.getElementById("btn-close-modal").addEventListener("click", closeModal);
  document.getElementById("btn-cancel").addEventListener("click", closeModal);
  document.getElementById("product-form").addEventListener("submit", saveProduct);

  document.getElementById("input-excel").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    importExcelFile(file, () => {
      renderProducts();
      alert("File Excel berhasil dimuat ke IMC HUB!");
    });
  });

  document.getElementById("btn-export").addEventListener("click", exportExcelFile);
});
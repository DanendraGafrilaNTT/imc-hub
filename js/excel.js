function importExcelFile(file, onSuccess) {
  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: "array" });
      const db = loadDB();

      const targetSheets =
        typeof DB_SHEETS !== "undefined"
          ? DB_SHEETS
          : [
              "Brand_Product",
              "Content_Planner",
              "Asset_Library",
              "Campaign_Tracker",
              "Performance_Dashboard"
            ];

      let importedSheets = 0;

      targetSheets.forEach((sheetName) => {
        const ws = workbook.Sheets[sheetName];
        if (!ws) return;

        // Baca sebagai array 2D untuk mendeteksi baris header secara otomatis
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
        const headerRowIdx = rows.findIndex(
          (r) => r.filter((cell) => String(cell).trim() !== "").length >= 4
        );
        if (headerRowIdx === -1) return;

        const headers = rows[headerRowIdx].map((h) => String(h).trim());
        const records = [];

        for (let i = headerRowIdx + 1; i < rows.length; i++) {
          const row = rows[i];
          const firstCell = String(row[0] || "").trim();
          if (!firstCell || firstCell.toUpperCase() === "TOTAL") continue;

          const obj = {};
          headers.forEach((h, idx) => {
            if (h) obj[h] = row[idx];
          });
          records.push(obj);
        }

        db[sheetName] = records;
        importedSheets++;
      });

      if (importedSheets === 0) {
        if (typeof showToast === "function") {
          showToast(
            "Sheet IMC HUB tidak ditemukan pada file Excel yang dipilih.",
            "warning"
          );
        }
        return;
      }

      saveDB(db, { markDirty: true });
      if (onSuccess) onSuccess(db);
    } catch (err) {
      console.error("Gagal mengimpor file Excel:", err);
      if (typeof showToast === "function") {
        showToast("Gagal membaca file Excel. Pastikan format .xlsx/.xls valid.", "error");
      }
    }
  };
  reader.onerror = function () {
    if (typeof showToast === "function") {
      showToast("Gagal membaca file Excel.", "error");
    }
  };
  reader.readAsArrayBuffer(file);
}

function exportExcelFile() {
  const db = loadDB();
  const wb = XLSX.utils.book_new();
  const sheets =
    typeof DB_SHEETS !== "undefined" ? DB_SHEETS : Object.keys(db);

  sheets.forEach((sheetName) => {
    const rows = Array.isArray(db[sheetName]) ? db[sheetName] : [];
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  });

  XLSX.writeFile(wb, "IMC_HUB_Database_Updated.xlsx");

  if (typeof showToast === "function") {
    showToast("File Excel berhasil diekspor (IMC_HUB_Database_Updated.xlsx).", "success");
  }
}

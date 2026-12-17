function importExcelFile(file, onSuccess) {
  const reader = new FileReader();
  reader.onload = function (e) {
    const data = new Uint8Array(e.target.result);
    const workbook = XLSX.read(data, { type: "array" });
    const db = loadDB();

    const targetSheets = [
      "Brand_Product",
      "Content_Planner",
      "Asset_Library",
      "Campaign_Tracker",
      "Performance_Dashboard"
    ];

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
    });

    saveDB(db);
    if (onSuccess) onSuccess(db);
  };
  reader.readAsArrayBuffer(file);
}

function exportExcelFile() {
  const db = loadDB();
  const wb = XLSX.utils.book_new();

  Object.keys(db).forEach((sheetName) => {
    const ws = XLSX.utils.json_to_sheet(db[sheetName]);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  });

  XLSX.writeFile(wb, "IMC_HUB_Database_Updated.xlsx");
}
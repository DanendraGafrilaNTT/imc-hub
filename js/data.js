const STORAGE_KEY = "imc_hub_db_v1";
const DIRTY_KEY = "imc_hub_dirty_v1";
const SERVER_SNAPSHOT_KEY = "imc_hub_server_snapshot_v1";

const DB_SHEETS = [
  "Brand_Product",
  "Content_Planner",
  "Asset_Library",
  "Campaign_Tracker",
  "Performance_Dashboard"
];

const DEFAULT_DATA = {
  Brand_Product: [],
  Content_Planner: [],
  Asset_Library: [],
  Campaign_Tracker: [],
  Performance_Dashboard: []
};

const DATA_JSON_URL = (() => {
  try {
    if (document.currentScript && document.currentScript.src) {
      return new URL("../data/data.json", document.currentScript.src).href;
    }
  } catch (e) {
    // Fallback ke path relatif di bawah
  }
  return window.location.pathname.includes("/pages/")
    ? "../data/data.json"
    : "data/data.json";
})();

let dbSyncState = "loading"; // "synced" | "dirty" | "update-available" | "offline" | "loading"

function normalizeDB(raw) {
  const normalized = {};
  DB_SHEETS.forEach((sheet) => {
    normalized[sheet] =
      raw && Array.isArray(raw[sheet]) ? structuredClone(raw[sheet]) : [];
  });
  return normalized;
}

function loadDB() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      return normalizeDB(JSON.parse(saved));
    } catch (e) {
      console.warn("Gagal membaca localStorage, menggunakan database kosong.", e);
    }
  }
  return structuredClone(DEFAULT_DATA);
}

function hasUnsavedLocalChanges() {
  return localStorage.getItem(DIRTY_KEY) === "true";
}

function hasAnyRecords(db) {
  return DB_SHEETS.some((sheet) => Array.isArray(db[sheet]) && db[sheet].length > 0);
}

function saveDB(db, options = {}) {
  const { markDirty = true } = options;
  const normalized = normalizeDB(db);
  const serialized = JSON.stringify(normalized);
  localStorage.setItem(STORAGE_KEY, serialized);

  const serverSnapshot = localStorage.getItem(SERVER_SNAPSHOT_KEY);
  if (markDirty) {
    if (serverSnapshot && serialized === serverSnapshot) {
      localStorage.setItem(DIRTY_KEY, "false");
      dbSyncState = "synced";
    } else {
      localStorage.setItem(DIRTY_KEY, "true");
      if (dbSyncState !== "update-available") {
        dbSyncState = "dirty";
      }
    }
  } else {
    localStorage.setItem(DIRTY_KEY, "false");
    dbSyncState = "synced";
  }

  updateSyncStatusUI();
}

async function fetchServerJSON() {
  try {
    const separator = DATA_JSON_URL.includes("?") ? "&" : "?";
    const res = await fetch(`${DATA_JSON_URL}${separator}t=${Date.now()}`, {
      cache: "no-store"
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const parsed = await res.json();
    const normalized = normalizeDB(parsed);
    return {
      ok: true,
      data: normalized,
      raw: JSON.stringify(normalized)
    };
  } catch (error) {
    return { ok: false, error };
  }
}

async function initDB() {
  const fetched = await fetchServerJSON();

  if (fetched.ok) {
    const hasLocal = Boolean(localStorage.getItem(STORAGE_KEY));
    const dirty = hasUnsavedLocalChanges();
    const currentLocal = hasLocal ? loadDB() : null;
    const currentLocalRaw = currentLocal ? JSON.stringify(currentLocal) : null;
    const prevServerSnapshot = localStorage.getItem(SERVER_SNAPSHOT_KEY);

    if (
      !prevServerSnapshot &&
      currentLocal &&
      hasAnyRecords(currentLocal) &&
      !hasAnyRecords(fetched.data)
    ) {
      // Migrasi: pertahankan data localStorage lama jika data/data.json masih kosong
      localStorage.setItem(SERVER_SNAPSHOT_KEY, fetched.raw);
      localStorage.setItem(DIRTY_KEY, "true");
      dbSyncState = "dirty";
      showToast(
        "Data lama di browser dipertahankan. Klik Export JSON (data.json) lalu simpan ke folder data/ di GitHub.",
        "warning"
      );
    } else if (!dirty || !hasLocal || currentLocalRaw === fetched.raw) {
      // Tidak ada perubahan lokal, atau perubahan lokal sudah ter-push ke data.json
      localStorage.setItem(SERVER_SNAPSHOT_KEY, fetched.raw);
      saveDB(fetched.data, { markDirty: false });
      dbSyncState = "synced";
    } else if (prevServerSnapshot && prevServerSnapshot !== fetched.raw) {
      // Ada draft lokal sekaligus update baru di data/data.json
      dbSyncState = "update-available";
    } else {
      dbSyncState = "dirty";
    }
  } else {
    console.info(
      "Tidak dapat memuat data/data.json (mungkin dibuka via file:// atau offline). Menggunakan cache lokal.",
      fetched.error
    );
    dbSyncState = hasUnsavedLocalChanges() ? "dirty" : "offline";
  }

  updateSyncStatusUI();
  return loadDB();
}

async function syncFromServerJSON(onAfterSync) {
  if (hasUnsavedLocalChanges()) {
    const proceed = confirm(
      "Ada perubahan lokal yang belum Anda ekspor ke data/data.json.\n\nMuat ulang dari data/data.json dan timpa perubahan lokal?"
    );
    if (!proceed) return false;
  }

  const fetched = await fetchServerJSON();
  if (!fetched.ok) {
    showToast(
      "Gagal memuat data/data.json. Pastikan web dijalankan via GitHub Pages atau server lokal (bukan file://).",
      "warning"
    );
    return false;
  }

  localStorage.setItem(SERVER_SNAPSHOT_KEY, fetched.raw);
  saveDB(fetched.data, { markDirty: false });
  dbSyncState = "synced";
  updateSyncStatusUI();

  if (typeof onAfterSync === "function") {
    onAfterSync(fetched.data);
  }
  showToast("Data berhasil disinkronkan dari data/data.json.", "success");
  return true;
}

function exportJSONFile() {
  const db = loadDB();
  const content = JSON.stringify(db, null, 2) + "\n";
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = "data.json";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showToast(
    "data.json berhasil diunduh! Ganti file data/data.json di GitHub lalu push agar seluruh tim mendapat data terbaru.",
    "success"
  );
}

function importJSONFile(file, onSuccess) {
  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const parsed = JSON.parse(String(e.target.result || ""));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Struktur root JSON harus berupa object.");
      }

      const hasKnownSheet = DB_SHEETS.some((sheet) =>
        Array.isArray(parsed[sheet])
      );
      if (!hasKnownSheet) {
        throw new Error(
          "File JSON tidak memiliki kunci data IMC HUB yang valid."
        );
      }

      const normalized = normalizeDB(parsed);
      saveDB(normalized, { markDirty: true });

      if (typeof onSuccess === "function") {
        onSuccess(normalized);
      }
      showToast(
        "File JSON berhasil dimuat! Jangan lupa Export data.json untuk memperbarui repository GitHub.",
        "success"
      );
    } catch (err) {
      console.error("Gagal mengimpor file JSON:", err);
      showToast(`Gagal mengimpor JSON: ${err.message}`, "error");
    }
  };
  reader.onerror = function () {
    showToast("Gagal membaca file JSON.", "error");
  };
  reader.readAsText(file, "UTF-8");
}

function updateSyncStatusUI() {
  const badge = document.getElementById("db-status-badge");
  if (!badge) return;

  badge.className = "sync-badge";
  if (dbSyncState === "synced") {
    badge.classList.add("sync-ok");
    badge.textContent = "Sinkron: data.json";
    badge.title = "Data sesuai dengan file data/data.json di server.";
  } else if (dbSyncState === "dirty") {
    badge.classList.add("sync-dirty");
    badge.textContent = "Draft Lokal";
    badge.title =
      "Ada perubahan lokal yang belum diekspor ke data/data.json. Klik Export data.json lalu commit ke GitHub.";
  } else if (dbSyncState === "update-available") {
    badge.classList.add("sync-update");
    badge.textContent = "Update data.json Tersedia";
    badge.title =
      "File data/data.json di server diperbarui sementara Anda punya draft lokal. Klik Sync untuk memuat versi terbaru.";
  } else if (dbSyncState === "offline") {
    badge.classList.add("sync-offline");
    badge.textContent = "Mode Lokal";
    badge.title =
      "Tidak dapat mengambil data/data.json secara otomatis (offline / file://). Menggunakan penyimpanan browser.";
  } else {
    badge.classList.add("sync-offline");
    badge.textContent = "Memuat data...";
    badge.title = "Sedang mengambil data/data.json...";
  }
}

function showToast(message, type = "info") {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  toast.addEventListener("click", () => toast.remove());
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("toast-hide");
    setTimeout(() => toast.remove(), 250);
  }, 4500);
}

function initDataToolbar(onDataUpdated) {
  const renderCallback = () => {
    if (typeof onDataUpdated === "function") {
      onDataUpdated();
    }
  };

  // Dropdown toggle (Import & Export)
  const dropdowns = document.querySelectorAll(".dropdown");
  dropdowns.forEach((dd) => {
    const toggle = dd.querySelector(".dropdown-toggle");
    const menu = dd.querySelector(".dropdown-menu");
    if (!toggle) return;
    toggle.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = dd.classList.contains("open");
      dropdowns.forEach((other) => other.classList.remove("open"));
      if (!isOpen) dd.classList.add("open");
    });
    if (menu) {
      menu.addEventListener("click", (e) => {
        e.stopPropagation();
        setTimeout(() => dd.classList.remove("open"), 0);
      });
    }
  });

  document.addEventListener("click", () => {
    dropdowns.forEach((dd) => dd.classList.remove("open"));
  });

  // Sync dari data/data.json
  const btnSync = document.getElementById("btn-sync-json");
  if (btnSync) {
    btnSync.addEventListener("click", () => syncFromServerJSON(renderCallback));
  }

  // Import JSON
  const inputJson = document.getElementById("input-json");
  if (inputJson) {
    inputJson.addEventListener("change", (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      dropdowns.forEach((dd) => dd.classList.remove("open"));
      if (!file) return;
      importJSONFile(file, renderCallback);
    });
  }

  // Import Excel
  const inputExcel = document.getElementById("input-excel");
  if (inputExcel) {
    inputExcel.addEventListener("change", (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      dropdowns.forEach((dd) => dd.classList.remove("open"));
      if (!file) return;
      if (typeof importExcelFile === "function") {
        importExcelFile(file, () => {
          renderCallback();
          showToast(
            "File Excel berhasil dimuat! Jangan lupa Export data.json untuk memperbarui repository GitHub.",
            "success"
          );
        });
      }
    });
  }

  // Export JSON (data.json)
  const btnExportJson = document.getElementById("btn-export-json");
  if (btnExportJson) {
    btnExportJson.addEventListener("click", () => {
      dropdowns.forEach((dd) => dd.classList.remove("open"));
      exportJSONFile();
    });
  }

  // Export Excel (.xlsx)
  const btnExportExcel = document.getElementById("btn-export-excel");
  if (btnExportExcel) {
    btnExportExcel.addEventListener("click", () => {
      dropdowns.forEach((dd) => dd.classList.remove("open"));
      if (typeof exportExcelFile === "function") {
        exportExcelFile();
      }
    });
  }

  updateSyncStatusUI();
}

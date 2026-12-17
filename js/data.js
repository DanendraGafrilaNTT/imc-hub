const STORAGE_KEY = "imc_hub_db_v1";
const DIRTY_KEY = "imc_hub_dirty_v1";
const SERVER_SNAPSHOT_KEY = "imc_hub_server_snapshot_v1";
const GH_CONFIG_KEY = "imc_hub_github_config_v1";
const GH_HINT_SHOWN_KEY = "imc_hub_gh_hint_shown_v1";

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

const DEFAULT_GITHUB_CONFIG = (() => {
  let owner = "DanendraGafrilaNTT";
  let repo = "imc-hub";

  // Deteksi otomatis jika di-deploy di GitHub Pages milik akun/repo lain
  try {
    const host = window.location.hostname || "";
    if (host.endsWith(".github.io")) {
      const detectedOwner = host.replace(".github.io", "");
      const segs = window.location.pathname.split("/").filter(Boolean);
      if (detectedOwner) owner = detectedOwner;
      if (segs.length > 0 && segs[0] !== "pages" && !segs[0].endsWith(".html")) {
        repo = segs[0];
      }
    }
  } catch (e) {
    // Gunakan default
  }

  return {
    owner,
    repo,
    branch: "main",
    path: "data/data.json",
    token: "",
    autoSave: true
  };
})();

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

// "synced" | "saving" | "dirty" | "update-available" | "error" | "offline" | "loading"
let dbSyncState = "loading";
let lastSyncError = "";
let cachedGitHubSha = null;
let isPushingToGitHub = false;
let hasPendingGitHubPush = false;
let toolbarRenderCallback = null;

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const binary = atob(String(b64 || "").replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function getGitHubConfig() {
  const saved = localStorage.getItem(GH_CONFIG_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      return {
        ...DEFAULT_GITHUB_CONFIG,
        ...parsed,
        autoSave: parsed.autoSave !== false
      };
    } catch (e) {
      // Abaikan jika rusak
    }
  }
  return { ...DEFAULT_GITHUB_CONFIG };
}

function saveGitHubConfig(cfg) {
  const merged = {
    owner: String(cfg.owner || DEFAULT_GITHUB_CONFIG.owner).trim(),
    repo: String(cfg.repo || DEFAULT_GITHUB_CONFIG.repo).trim(),
    branch: String(cfg.branch || "main").trim(),
    path: String(cfg.path || "data/data.json").trim().replace(/^\/+/, ""),
    token: String(cfg.token || "").trim(),
    autoSave: cfg.autoSave !== false
  };
  localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(merged));
  updateSyncStatusUI();
  return merged;
}

function isGitHubConnected() {
  const cfg = getGitHubConfig();
  return Boolean(cfg.owner && cfg.repo && cfg.branch && cfg.path && cfg.token);
}

function isRunningOnGitHubPages() {
  return (window.location.hostname || "").endsWith(".github.io");
}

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
  const { markDirty = true, autoPush = true } = options;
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

  if (markDirty && autoPush) {
    const cfg = getGitHubConfig();
    if (isGitHubConnected() && cfg.autoSave) {
      queuePushToGitHub();
    } else if (!sessionStorage.getItem(GH_HINT_SHOWN_KEY)) {
      sessionStorage.setItem(GH_HINT_SHOWN_KEY, "1");
      showToast(
        "Perubahan disimpan di browser. Klik tombol GitHub untuk mengaktifkan simpan otomatis langsung ke data/data.json.",
        "info"
      );
    }
  }
}

function buildGitHubContentsUrl(cfg) {
  const encodedPath = cfg.path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}`;
}

async function fetchFromGitHubAPI(cfg = getGitHubConfig()) {
  try {
    const baseUrl = buildGitHubContentsUrl(cfg);
    const url = `${baseUrl}?ref=${encodeURIComponent(cfg.branch)}&t=${Date.now()}`;
    const headers = {
      Accept: "application/vnd.github+json"
    };
    if (cfg.token) {
      headers.Authorization = `Bearer ${cfg.token}`;
    }

    const res = await fetch(url, {
      headers,
      cache: "no-store"
    });

    if (res.status === 404) {
      return { ok: false, notFound: true, status: 404 };
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.message || `HTTP ${res.status}`);
    }

    const payload = await res.json();
    const decoded = base64ToUtf8(payload.content || "");
    const parsed = JSON.parse(decoded);
    const normalized = normalizeDB(parsed);
    cachedGitHubSha = payload.sha || null;

    return {
      ok: true,
      source: "github-api",
      sha: payload.sha || null,
      data: normalized,
      raw: JSON.stringify(normalized)
    };
  } catch (error) {
    return { ok: false, error };
  }
}

async function fetchFromStaticJSON() {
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
      source: "static-json",
      data: normalized,
      raw: JSON.stringify(normalized)
    };
  } catch (error) {
    return { ok: false, error };
  }
}

async function fetchServerJSON() {
  const cfg = getGitHubConfig();
  // Prioritaskan GitHub API jika token aktif atau sedang berjalan di GitHub Pages
  // supaya data terbaru langsung terbaca tanpa menunggu rebuild GitHub Pages (~60 dtk)
  if (isGitHubConnected() || isRunningOnGitHubPages()) {
    const apiResult = await fetchFromGitHubAPI(cfg);
    if (apiResult.ok) return apiResult;
  }

  return fetchFromStaticJSON();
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
        "Data lama di browser dipertahankan. Hubungkan GitHub atau Export JSON untuk menyimpannya ke data/data.json.",
        "warning"
      );
    } else if (!dirty || !hasLocal || currentLocalRaw === fetched.raw) {
      localStorage.setItem(SERVER_SNAPSHOT_KEY, fetched.raw);
      saveDB(fetched.data, { markDirty: false, autoPush: false });
      dbSyncState = "synced";
    } else if (prevServerSnapshot && prevServerSnapshot !== fetched.raw) {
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

function queuePushToGitHub() {
  if (isPushingToGitHub) {
    hasPendingGitHubPush = true;
    return;
  }
  pushDBToGitHub();
}

async function pushDBToGitHub(options = {}) {
  const { silentSuccess = false, retryOnConflict = true } = options;
  const cfg = getGitHubConfig();

  if (!isGitHubConnected()) {
    showToast("Hubungkan GitHub Token terlebih dahulu melalui tombol GitHub.", "warning");
    return false;
  }

  isPushingToGitHub = true;
  hasPendingGitHubPush = false;
  lastSyncError = "";
  dbSyncState = "saving";
  updateSyncStatusUI();

  try {
    const db = loadDB();
    const rawCompact = JSON.stringify(db);
    const prettyContent = JSON.stringify(db, null, 2) + "\n";

    // Ambil SHA terbaru sebelum PUT agar tidak bentrok dengan commit lain
    let sha = cachedGitHubSha;
    const latestMeta = await fetchFromGitHubAPI(cfg);
    if (latestMeta.ok) {
      sha = latestMeta.sha;
    } else if (latestMeta.notFound) {
      sha = null;
    }

    const body = {
      message: `Update ${cfg.path} via IMC HUB`,
      content: utf8ToBase64(prettyContent),
      branch: cfg.branch
    };
    if (sha) {
      body.sha = sha;
    }

    const res = await fetch(buildGitHubContentsUrl(cfg), {
      method: "PUT",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });

    if (res.status === 409 && retryOnConflict) {
      cachedGitHubSha = null;
      isPushingToGitHub = false;
      return pushDBToGitHub({ silentSuccess, retryOnConflict: false });
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.message || `HTTP ${res.status}`);
    }

    const result = await res.json();
    cachedGitHubSha = result.content && result.content.sha ? result.content.sha : null;
    localStorage.setItem(SERVER_SNAPSHOT_KEY, rawCompact);

    // Jika tidak ada perubahan baru yang terjadi selama proses upload berlangsung
    if (!hasPendingGitHubPush && JSON.stringify(loadDB()) === rawCompact) {
      localStorage.setItem(DIRTY_KEY, "false");
      dbSyncState = "synced";
    } else {
      dbSyncState = "dirty";
    }

    updateSyncStatusUI();
    if (!silentSuccess) {
      showToast("Tersimpan otomatis ke data/data.json di GitHub!", "success");
    }
    return true;
  } catch (err) {
    console.error("Gagal menyimpan ke GitHub:", err);
    lastSyncError = err.message || "Gagal terhubung ke GitHub";
    dbSyncState = "error";
    localStorage.setItem(DIRTY_KEY, "true");
    updateSyncStatusUI();
    showToast(`Gagal simpan ke GitHub: ${lastSyncError}`, "error");
    return false;
  } finally {
    isPushingToGitHub = false;
    if (hasPendingGitHubPush) {
      hasPendingGitHubPush = false;
      pushDBToGitHub({ silentSuccess: true });
    }
  }
}

async function syncFromServerJSON(onAfterSync) {
  if (hasUnsavedLocalChanges()) {
    const proceed = confirm(
      "Ada perubahan lokal yang belum tersimpan ke data/data.json.\n\nMuat ulang dari data/data.json dan timpa perubahan lokal?"
    );
    if (!proceed) return false;
  }

  dbSyncState = "loading";
  updateSyncStatusUI();

  const fetched = await fetchServerJSON();
  if (!fetched.ok) {
    dbSyncState = hasUnsavedLocalChanges() ? "dirty" : "offline";
    updateSyncStatusUI();
    showToast(
      "Gagal memuat data/data.json. Pastikan web dijalankan via GitHub Pages atau server lokal (bukan file://).",
      "warning"
    );
    return false;
  }

  localStorage.setItem(SERVER_SNAPSHOT_KEY, fetched.raw);
  saveDB(fetched.data, { markDirty: false, autoPush: false });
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

  showToast("File data.json berhasil diunduh.", "success");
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
      saveDB(normalized, { markDirty: true, autoPush: true });

      if (typeof onSuccess === "function") {
        onSuccess(normalized);
      }

      if (!isGitHubConnected()) {
        showToast(
          "File JSON berhasil dimuat! Hubungkan GitHub atau Export data.json untuk memperbarui repository.",
          "success"
        );
      }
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
  const btnGh = document.getElementById("btn-github-config");

  if (btnGh) {
    if (isGitHubConnected()) {
      btnGh.classList.add("btn-gh-connected");
      btnGh.textContent = "GitHub ●";
      btnGh.title = "Terhubung ke GitHub (auto-save ke data/data.json aktif). Klik untuk pengaturan.";
    } else {
      btnGh.classList.remove("btn-gh-connected");
      btnGh.textContent = "GitHub";
      btnGh.title = "Hubungkan GitHub agar setiap perubahan langsung tersimpan ke data/data.json.";
    }
  }

  if (!badge) return;

  badge.className = "sync-badge";
  if (dbSyncState === "synced") {
    badge.classList.add("sync-ok");
    badge.textContent = "Sinkron: data.json";
    badge.title = "Data sesuai dengan file data/data.json terbaru.";
  } else if (dbSyncState === "saving") {
    badge.classList.add("sync-update");
    badge.textContent = "Menyimpan ke data.json...";
    badge.title = "Sedang mengirim perubahan ke data/data.json di GitHub...";
  } else if (dbSyncState === "dirty") {
    badge.classList.add("sync-dirty");
    badge.textContent = "Draft Lokal";
    badge.title =
      "Ada perubahan lokal yang belum tersimpan ke data/data.json. Hubungkan GitHub atau Export data.json.";
  } else if (dbSyncState === "update-available") {
    badge.classList.add("sync-update");
    badge.textContent = "Update data.json Tersedia";
    badge.title =
      "File data/data.json di GitHub diperbarui sementara Anda punya draft lokal. Klik Sync untuk memuat versi terbaru.";
  } else if (dbSyncState === "error") {
    badge.classList.add("sync-error");
    badge.textContent = "Gagal Simpan GitHub";
    badge.title = lastSyncError || "Terjadi kesalahan saat menyimpan ke GitHub. Klik tombol GitHub untuk cek token.";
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

function ensureGitHubModal() {
  if (document.getElementById("github-config-modal")) return;

  const wrapper = document.createElement("div");
  wrapper.className = "modal-backdrop";
  wrapper.id = "github-config-modal";
  wrapper.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h2>Pengaturan Simpan Otomatis GitHub</h2>
        <button class="btn btn-sm" id="btn-close-gh-modal" type="button">✕</button>
      </div>
      <form id="github-config-form">
        <div class="modal-body">
          <div class="form-group full">
            <p class="gh-helper-text">
              Hubungkan <strong>GitHub Fine-grained Personal Access Token</strong> agar setiap tambah, edit, hapus, atau import data langsung masuk ke <code>data/data.json</code> di repository Anda. Token hanya disimpan di browser ini (<code>localStorage</code>) dan tidak masuk ke kode.
            </p>
          </div>
          <div class="form-group">
            <label for="gh-owner">Owner / Username GitHub</label>
            <input type="text" id="gh-owner" required />
          </div>
          <div class="form-group">
            <label for="gh-repo">Nama Repository</label>
            <input type="text" id="gh-repo" required />
          </div>
          <div class="form-group">
            <label for="gh-branch">Branch</label>
            <input type="text" id="gh-branch" required />
          </div>
          <div class="form-group">
            <label for="gh-path">Path File JSON</label>
            <input type="text" id="gh-path" required />
          </div>
          <div class="form-group full">
            <label for="gh-token">GitHub Personal Access Token (PAT)</label>
            <input type="password" id="gh-token" placeholder="github_pat_... atau ghp_..." autocomplete="off" required />
          </div>
          <div class="form-group full">
            <label class="checkbox-row">
              <input type="checkbox" id="gh-autosave" checked />
              <span>Simpan otomatis ke <code>data/data.json</code> setiap ada perubahan data</span>
            </label>
          </div>
          <div class="form-group full">
            <details class="gh-guide">
              <summary>Cara membuat GitHub Token (1 menit)</summary>
              <ol>
                <li>Buka <strong>GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong>.</li>
                <li>Klik <strong>Generate new token</strong>, pilih <strong>Only select repositories</strong> → pilih repo <strong>imc-hub</strong>.</li>
                <li>Pada <strong>Repository permissions</strong>, ubah <strong>Contents</strong> menjadi <strong>Read and write</strong>.</li>
                <li>Klik <strong>Generate token</strong>, lalu salin dan tempel token di kolom atas.</li>
              </ol>
            </details>
          </div>
        </div>
        <div class="modal-footer" style="justify-content: space-between; flex-wrap: wrap;">
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-danger" id="btn-gh-disconnect" style="display:none;">Putuskan</button>
            <button type="button" class="btn" id="btn-gh-push-now" style="display:none;">Simpan ke data.json Sekarang</button>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn" id="btn-gh-cancel">Batal</button>
            <button type="submit" class="btn btn-primary" id="btn-gh-save">Hubungkan &amp; Uji</button>
          </div>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(wrapper);

  const closeModal = () => wrapper.classList.remove("open");
  document.getElementById("btn-close-gh-modal").addEventListener("click", closeModal);
  document.getElementById("btn-gh-cancel").addEventListener("click", closeModal);
  wrapper.addEventListener("click", (e) => {
    if (e.target === wrapper) closeModal();
  });

  document.getElementById("btn-gh-disconnect").addEventListener("click", () => {
    const cfg = getGitHubConfig();
    saveGitHubConfig({ ...cfg, token: "" });
    cachedGitHubSha = null;
    showToast("Koneksi GitHub diputuskan dari browser ini.", "info");
    closeModal();
  });

  document.getElementById("btn-gh-push-now").addEventListener("click", async () => {
    await pushDBToGitHub();
    closeModal();
  });

  document.getElementById("github-config-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("btn-gh-save");
    const prevText = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = "Menguji koneksi...";

    const candidate = {
      owner: document.getElementById("gh-owner").value.trim(),
      repo: document.getElementById("gh-repo").value.trim(),
      branch: document.getElementById("gh-branch").value.trim() || "main",
      path: document.getElementById("gh-path").value.trim() || "data/data.json",
      token: document.getElementById("gh-token").value.trim(),
      autoSave: document.getElementById("gh-autosave").checked
    };

    try {
      const testRes = await fetchFromGitHubAPI(candidate);
      if (!testRes.ok && !testRes.notFound) {
        throw new Error(
          (testRes.error && testRes.error.message) ||
            "Token tidak valid atau tidak memiliki akses ke repository."
        );
      }

      saveGitHubConfig(candidate);
      showToast("Berhasil terhubung ke GitHub! Simpan otomatis ke data/data.json aktif.", "success");
      closeModal();

      if (hasUnsavedLocalChanges()) {
        const pushNow = confirm(
          "Koneksi GitHub berhasil!\n\nAnda memiliki Draft Lokal di browser. Kirim perubahan lokal sekarang ke data/data.json di GitHub?"
        );
        if (pushNow) {
          await pushDBToGitHub();
        }
      } else if (testRes.ok) {
        localStorage.setItem(SERVER_SNAPSHOT_KEY, testRes.raw);
        saveDB(testRes.data, { markDirty: false, autoPush: false });
        if (typeof toolbarRenderCallback === "function") {
          toolbarRenderCallback();
        }
      }
    } catch (err) {
      showToast(`Gagal terhubung ke GitHub: ${err.message}`, "error");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = prevText;
    }
  });
}

function openGitHubConfigModal() {
  ensureGitHubModal();
  const cfg = getGitHubConfig();

  document.getElementById("gh-owner").value = cfg.owner;
  document.getElementById("gh-repo").value = cfg.repo;
  document.getElementById("gh-branch").value = cfg.branch;
  document.getElementById("gh-path").value = cfg.path;
  document.getElementById("gh-token").value = cfg.token;
  document.getElementById("gh-autosave").checked = cfg.autoSave !== false;

  const connected = isGitHubConnected();
  document.getElementById("btn-gh-disconnect").style.display = connected ? "inline-block" : "none";
  document.getElementById("btn-gh-push-now").style.display =
    connected && hasUnsavedLocalChanges() ? "inline-block" : "none";

  document.getElementById("github-config-modal").classList.add("open");
}

function initDataToolbar(onDataUpdated) {
  toolbarRenderCallback = () => {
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

  // Pengaturan GitHub (auto-save)
  const btnGh = document.getElementById("btn-github-config");
  if (btnGh) {
    btnGh.addEventListener("click", openGitHubConfigModal);
  }

  // Sync dari data/data.json
  const btnSync = document.getElementById("btn-sync-json");
  if (btnSync) {
    btnSync.addEventListener("click", () => syncFromServerJSON(toolbarRenderCallback));
  }

  // Import JSON
  const inputJson = document.getElementById("input-json");
  if (inputJson) {
    inputJson.addEventListener("change", (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      dropdowns.forEach((dd) => dd.classList.remove("open"));
      if (!file) return;
      importJSONFile(file, toolbarRenderCallback);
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
          toolbarRenderCallback();
          if (!isGitHubConnected()) {
            showToast(
              "File Excel berhasil dimuat! Hubungkan GitHub atau Export data.json untuk memperbarui repository.",
              "success"
            );
          }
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

/* Shared Pagination Helper (Product, Content, Asset, Campaign) */
function createTablePaginator(key, defaultSize = 10) {
  const sizeStorageKey = `imc_hub_pagesize_${key}`;
  const savedSize = localStorage.getItem(sizeStorageKey);
  let pageSize = savedSize === "all" ? "all" : Number(savedSize) || defaultSize;
  let currentPage = 1;

  function setPage(page) {
    currentPage = Math.max(1, Number(page) || 1);
  }

  function resetPage() {
    currentPage = 1;
  }

  function setPageSize(newSize) {
    pageSize = newSize === "all" ? "all" : Math.max(1, Number(newSize) || defaultSize);
    localStorage.setItem(sizeStorageKey, String(pageSize));
    currentPage = 1;
  }

  function slice(items) {
    const total = items.length;
    if (total === 0) {
      currentPage = 1;
      return { pageItems: [], total: 0, start: 0, end: 0, currentPage: 1, totalPages: 1, pageSize };
    }

    if (pageSize === "all") {
      currentPage = 1;
      return { pageItems: items, total, start: 1, end: total, currentPage: 1, totalPages: 1, pageSize };
    }

    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;
    const startIdx = (currentPage - 1) * pageSize;
    const endIdx = Math.min(startIdx + pageSize, total);

    return {
      pageItems: items.slice(startIdx, endIdx),
      total,
      start: startIdx + 1,
      end: endIdx,
      currentPage,
      totalPages,
      pageSize
    };
  }

  function renderControls(containerId, meta, onChange) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const sizeOptions = [
      { value: "5", label: "5" },
      { value: "10", label: "10" },
      { value: "25", label: "25" },
      { value: "50", label: "50" },
      { value: "all", label: "Semua" }
    ];

    const infoText =
      meta.total === 0
        ? "Menampilkan 0 data"
        : `Menampilkan ${meta.start}–${meta.end} dari ${meta.total} data`;

    // Bangun nomor halaman ringkas dengan elipsis jika halaman banyak
    const pageButtons = [];
    if (meta.totalPages > 1) {
      const pages = new Set([1, meta.totalPages]);
      for (let p = meta.currentPage - 1; p <= meta.currentPage + 1; p++) {
        if (p >= 1 && p <= meta.totalPages) pages.add(p);
      }
      const sortedPages = Array.from(pages).sort((a, b) => a - b);

      let prevPage = 0;
      sortedPages.forEach((p) => {
        if (prevPage && p - prevPage > 1) {
          pageButtons.push(`<span class="page-ellipsis">…</span>`);
        }
        pageButtons.push(
          `<button type="button" class="btn btn-sm page-btn ${p === meta.currentPage ? "active" : ""}" data-page="${p}">${p}</button>`
        );
        prevPage = p;
      });
    }

    container.innerHTML = `
      <div class="pagination-info">
        <span>${infoText}</span>
        <label class="page-size-wrap">
          <span>Tampilkan</span>
          <select class="page-size-select" aria-label="Jumlah data per halaman">
            ${sizeOptions
              .map(
                (opt) =>
                  `<option value="${opt.value}" ${String(meta.pageSize) === opt.value ? "selected" : ""}>${opt.label}</option>`
              )
              .join("")}
          </select>
          <span>/ halaman</span>
        </label>
      </div>
      <div class="pagination-nav">
        <button type="button" class="btn btn-sm page-prev" ${meta.currentPage <= 1 ? "disabled" : ""}>‹ Prev</button>
        ${pageButtons.join("")}
        <button type="button" class="btn btn-sm page-next" ${meta.currentPage >= meta.totalPages ? "disabled" : ""}>Next ›</button>
      </div>
    `;

    const sizeSel = container.querySelector(".page-size-select");
    if (sizeSel) {
      sizeSel.addEventListener("change", (e) => {
        setPageSize(e.target.value);
        if (typeof onChange === "function") onChange();
      });
    }

    const prevBtn = container.querySelector(".page-prev");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (meta.currentPage > 1) {
          setPage(meta.currentPage - 1);
          if (typeof onChange === "function") onChange();
        }
      });
    }

    const nextBtn = container.querySelector(".page-next");
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        if (meta.currentPage < meta.totalPages) {
          setPage(meta.currentPage + 1);
          if (typeof onChange === "function") onChange();
        }
      });
    }

    container.querySelectorAll(".page-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setPage(Number(btn.dataset.page));
        if (typeof onChange === "function") onChange();
      });
    });
  }

  return { slice, renderControls, setPage, resetPage, setPageSize };
}

/* Shared Product & Campaign Lookup Dropdown Helpers */
function escapeLookupHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function populateProductLookupSelect(selectId, selectedValue = "") {
  const select = document.getElementById(selectId);
  if (!select) return;

  const db = loadDB();
  const products = db.Brand_Product || [];
  const seen = new Set();
  const options = [];

  products.forEach((p) => {
    const nama = String(p["Nama Produk"] || "").trim();
    if (!nama || seen.has(nama)) return;
    seen.add(nama);
    const umkm = String(p["Nama UMKM"] || "").trim();
    const kode = String(p["Kode Produk"] || "").trim();
    const labelParts = [nama];
    if (umkm) labelParts.push(`(${umkm})`);
    else if (kode) labelParts.push(`(${kode})`);
    options.push({ value: nama, label: labelParts.join(" ") });
  });

  options.sort((a, b) => a.label.localeCompare(b.label, "id"));

  const trimmedSelected = String(selectedValue || "").trim();
  if (trimmedSelected && !seen.has(trimmedSelected)) {
    options.push({
      value: trimmedSelected,
      label: `${trimmedSelected} (data lama)`
    });
  }

  const placeholder =
    products.length === 0
      ? "-- Belum ada produk di Brand & Produk --"
      : "-- Pilih Produk Terkait (Opsional) --";

  select.innerHTML =
    `<option value="">${placeholder}</option>` +
    options
      .map((o) => `<option value="${escapeLookupHtml(o.value)}">${escapeLookupHtml(o.label)}</option>`)
      .join("");

  select.value = trimmedSelected;
}

function populateCampaignLookupSelect(selectId, selectedValue = "") {
  const select = document.getElementById(selectId);
  if (!select) return;

  const db = loadDB();
  const campaigns = db.Campaign_Tracker || [];
  const seen = new Set();
  const options = [];

  campaigns.forEach((c) => {
    const nama = String(c["Nama Kampanye"] || "").trim();
    if (!nama || seen.has(nama)) return;
    seen.add(nama);
    const status = String(c["Status"] || "").trim();
    const id = String(c["ID Kampanye"] || "").trim();
    const meta = [id, status].filter(Boolean).join(" • ");
    options.push({
      value: nama,
      label: meta ? `${nama} (${meta})` : nama
    });
  });

  options.sort((a, b) => a.label.localeCompare(b.label, "id"));

  const trimmedSelected = String(selectedValue || "").trim();
  if (trimmedSelected && !seen.has(trimmedSelected)) {
    options.push({
      value: trimmedSelected,
      label: `${trimmedSelected} (data lama)`
    });
  }

  const placeholder =
    campaigns.length === 0
      ? "-- Belum ada kampanye di Campaign Tracker --"
      : "-- Pilih Kampanye (Opsional) --";

  select.innerHTML =
    `<option value="">${placeholder}</option>` +
    options
      .map((o) => `<option value="${escapeLookupHtml(o.value)}">${escapeLookupHtml(o.label)}</option>`)
      .join("");

  select.value = trimmedSelected;
}

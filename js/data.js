const STORAGE_KEY = "imc_hub_db_v1";

const DEFAULT_DATA = {
  Brand_Product: [],
  Content_Planner: [],
  Asset_Library: [],
  Campaign_Tracker: [],
  Performance_Dashboard: []
};

function loadDB() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {
      console.warn("Gagal membaca localStorage, menggunakan database kosong.", e);
    }
  }
  return structuredClone(DEFAULT_DATA);
}

function saveDB(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}
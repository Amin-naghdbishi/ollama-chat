/**
 * Persistent Background Image Store (IndexedDB for large image data + localStorage for blur/dim settings).
 * Falls back cleanly to in-memory storage when IndexedDB is unavailable.
 */

export interface BackgroundSettings {
  hasImage: boolean;
  blurPercent: number; // 0..100
  dimPercent: number; // 0..100
}

const DB_NAME = "ollama_chat_bg_db";
const DB_VERSION = 1;
const STORE_NAME = "backgrounds";
const IMAGE_KEY = "active_bg_image";
const SETTINGS_KEY = "ollama_chat_bg_settings";

export const DEFAULT_BACKGROUND_SETTINGS: BackgroundSettings = {
  hasImage: false,
  blurPercent: 18,
  dimPercent: 28,
};

let memoryImage: string | null = null;
let memorySettings: BackgroundSettings = { ...DEFAULT_BACKGROUND_SETTINGS };

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export const BackgroundStore = {
  getSettings(): BackgroundSettings {
    if (typeof localStorage !== "undefined") {
      try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            hasImage: Boolean(parsed.hasImage),
            blurPercent:
              typeof parsed.blurPercent === "number"
                ? Math.max(0, Math.min(100, parsed.blurPercent))
                : DEFAULT_BACKGROUND_SETTINGS.blurPercent,
            dimPercent:
              typeof parsed.dimPercent === "number"
                ? Math.max(0, Math.min(100, parsed.dimPercent))
                : DEFAULT_BACKGROUND_SETTINGS.dimPercent,
          };
        }
      } catch {
        // ignore storage errors
      }
    }
    return { ...memorySettings };
  },

  saveSettings(settings: BackgroundSettings): void {
    const clean: BackgroundSettings = {
      hasImage: Boolean(settings.hasImage),
      blurPercent: Math.max(0, Math.min(100, Math.round(settings.blurPercent))),
      dimPercent: Math.max(0, Math.min(100, Math.round(settings.dimPercent))),
    };
    memorySettings = clean;
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
      } catch {
        // ignore quota errors
      }
    }
  },

  async saveImage(dataUrl: string): Promise<void> {
    memoryImage = dataUrl;
    const db = await openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put(dataUrl, IMAGE_KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    } else if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem("ollama_chat_bg_fallback", dataUrl);
      } catch {
        // image too large for localStorage fallback
      }
    }
    const prev = this.getSettings();
    this.saveSettings({ ...prev, hasImage: true });
  },

  async loadImage(): Promise<string | null> {
    if (memoryImage) return memoryImage;
    const db = await openDb();
    if (db) {
      const result = await new Promise<string | null>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, "readonly");
          const req = tx.objectStore(STORE_NAME).get(IMAGE_KEY);
          req.onsuccess = () =>
            resolve(typeof req.result === "string" ? req.result : null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      if (result) {
        memoryImage = result;
        return result;
      }
    }
    if (typeof localStorage !== "undefined") {
      const fallback = localStorage.getItem("ollama_chat_bg_fallback");
      if (fallback) {
        memoryImage = fallback;
        return fallback;
      }
    }
    return null;
  },

  async removeImage(): Promise<void> {
    memoryImage = null;
    const db = await openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).delete(IMAGE_KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.removeItem("ollama_chat_bg_fallback");
      } catch {
        // ignore
      }
    }
    const prev = this.getSettings();
    this.saveSettings({ ...prev, hasImage: false });
  },
};

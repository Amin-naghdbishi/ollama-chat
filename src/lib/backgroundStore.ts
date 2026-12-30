/**
 * Persistent Background Image Store (IndexedDB for large image data + localStorage for blur/dim settings).
 * Falls back cleanly to in-memory storage when IndexedDB is unavailable.
 */

export interface BackgroundSettings {
  hasImage: boolean;
  blurPercent: number; // 0..100
  dimPercent: number; // 0..100
}

export const DEFAULT_BACKGROUND_IMAGE_URL =
  "/assets/aistudio/photo-1486520299386-6d106b22014b_ecec2bba.jpg";

const DB_NAME = "ollama_chat_bg_db";
const DB_VERSION = 1;
const STORE_NAME = "backgrounds";
const IMAGE_KEY = "active_bg_image";
const SETTINGS_KEY = "ollama_chat_bg_settings";
const DEFAULT_BG_REMOVED_KEY = "ollama_chat_bg_default_removed";

export const DEFAULT_BACKGROUND_SETTINGS: BackgroundSettings = {
  hasImage: true,
  blurPercent: 0,
  dimPercent: 18,
};

let memoryImage: string | null = null;
let memoryRemovedDefault = false;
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
            hasImage:
              typeof parsed.hasImage === "boolean"
                ? parsed.hasImage
                : DEFAULT_BACKGROUND_SETTINGS.hasImage,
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

  /**
   * Synchronous initial image lookup used on frame 1 so the default mountain wallpaper
   * renders immediately with zero flash/flicker while IndexedDB resolves custom uploads.
   */
  getInitialImageSync(): string | null {
    this.getSettings();
    if (memoryImage) return memoryImage;
    if (typeof localStorage !== "undefined") {
      try {
        const fallback = localStorage.getItem("ollama_chat_bg_fallback");
        if (fallback) {
          memoryImage = fallback;
          return fallback;
        }
        if (localStorage.getItem(DEFAULT_BG_REMOVED_KEY) === "1") {
          return null;
        }
      } catch {
        // ignore
      }
    } else if (memoryRemovedDefault) {
      return null;
    }
    return DEFAULT_BACKGROUND_IMAGE_URL;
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
    memoryRemovedDefault = false;
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.removeItem(DEFAULT_BG_REMOVED_KEY);
      } catch {
        // ignore
      }
    }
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
    this.getSettings();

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
      if (localStorage.getItem(DEFAULT_BG_REMOVED_KEY) === "1") {
        return null;
      }
    } else if (memoryRemovedDefault) {
      return null;
    }

    return DEFAULT_BACKGROUND_IMAGE_URL;
  },

  async removeImage(): Promise<void> {
    memoryImage = null;
    memoryRemovedDefault = true;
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
        localStorage.setItem(DEFAULT_BG_REMOVED_KEY, "1");
      } catch {
        // ignore
      }
    }
    const prev = this.getSettings();
    this.saveSettings({ ...prev, hasImage: false });
  },
};

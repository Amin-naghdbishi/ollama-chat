import {
  CompactionMarker,
  ContextStoreExport,
  ContextSummaryData,
  ConversationContextOverrides,
  MigratedLegacyMemory,
  ModelTokenCalibration,
  VectorEmbeddingRecord,
} from "./types";
import { setCachedCalibration } from "./tokens";

export const CONTEXT_DB_NAME = "ollama_chat_context_db";
export const CONTEXT_DB_VERSION = 2;
export const LEGACY_MEMORIES_STORAGE_KEY = "ollama_chat_memories";
const MIGRATION_META_KEY = "legacy_memories_migrated_v1";

type StoreName = "summaries" | "calibrations" | "overrides" | "legacyMemories" | "meta" | "embeddings";

interface MetaRecord {
  key: string;
  value: any;
  updatedAt: number;
}

interface StorageBackend {
  kind: "indexeddb" | "memory";
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  put<T>(store: StoreName, value: T): Promise<void>;
  delete(store: StoreName, key: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
}

function createMemoryBackend(): StorageBackend {
  const stores: Record<StoreName, Map<string, any>> = {
    summaries: new Map(),
    calibrations: new Map(),
    overrides: new Map(),
    legacyMemories: new Map(),
    meta: new Map(),
    embeddings: new Map(),
  };

  const getKey = (store: StoreName, value: any): string => {
    switch (store) {
      case "summaries":
      case "legacyMemories":
      case "embeddings":
        return String(value.id);
      case "calibrations":
        return String(value.modelId);
      case "overrides":
        return String(value.conversationId);
      case "meta":
        return String(value.key);
    }
  };

  return {
    kind: "memory",
    async get<T>(store: StoreName, key: string): Promise<T | undefined> {
      const val = stores[store].get(key);
      return val === undefined ? undefined : structuredClone(val);
    },
    async getAll<T>(store: StoreName): Promise<T[]> {
      return Array.from(stores[store].values()).map((v) => structuredClone(v));
    },
    async put<T>(store: StoreName, value: T): Promise<void> {
      stores[store].set(getKey(store, value), structuredClone(value));
    },
    async delete(store: StoreName, key: string): Promise<void> {
      stores[store].delete(key);
    },
    async clear(store: StoreName): Promise<void> {
      stores[store].clear();
    },
  };
}

function openIndexedDbBackend(dbName: string, version: number): Promise<StorageBackend> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment."));
      return;
    }

    let settled = false;
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(dbName, version);
    } catch (err) {
      reject(err);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("summaries")) {
        const s = db.createObjectStore("summaries", { keyPath: "id" });
        s.createIndex("conversationId", "conversationId", { unique: false });
      }
      if (!db.objectStoreNames.contains("calibrations")) {
        db.createObjectStore("calibrations", { keyPath: "modelId" });
      }
      if (!db.objectStoreNames.contains("overrides")) {
        db.createObjectStore("overrides", { keyPath: "conversationId" });
      }
      if (!db.objectStoreNames.contains("legacyMemories")) {
        db.createObjectStore("legacyMemories", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("embeddings")) {
        const emb = db.createObjectStore("embeddings", { keyPath: "id" });
        emb.createIndex("conversationId", "conversationId", { unique: false });
      }
    };

    request.onerror = () => {
      if (!settled) {
        settled = true;
        reject(request.error || new Error("Failed to open IndexedDB."));
      }
    };

    request.onblocked = () => {
      if (!settled) {
        settled = true;
        reject(new Error("IndexedDB open request was blocked."));
      }
    };

    request.onsuccess = () => {
      if (settled) return;
      settled = true;
      const db = request.result;

      const runTx = <R>(
        store: StoreName,
        mode: IDBTransactionMode,
        fn: (objectStore: IDBObjectStore) => IDBRequest<R>
      ): Promise<R> =>
        new Promise((res, rej) => {
          const tx = db.transaction(store, mode);
          const os = tx.objectStore(store);
          const req = fn(os);
          req.onsuccess = () => res(req.result);
          req.onerror = () => rej(req.error || new Error(`IndexedDB ${mode} error on ${store}`));
        });

      resolve({
        kind: "indexeddb",
        async get<T>(store: StoreName, key: string): Promise<T | undefined> {
          const result = await runTx<T | undefined>(store, "readonly", (os) => os.get(key));
          return result;
        },
        async getAll<T>(store: StoreName): Promise<T[]> {
          const result = await runTx<T[]>(store, "readonly", (os) => os.getAll());
          return result || [];
        },
        async put<T>(store: StoreName, value: T): Promise<void> {
          await runTx(store, "readwrite", (os) => os.put(value));
        },
        async delete(store: StoreName, key: string): Promise<void> {
          await runTx(store, "readwrite", (os) => os.delete(key));
        },
        async clear(store: StoreName): Promise<void> {
          await runTx(store, "readwrite", (os) => os.clear());
        },
      });
    };
  });
}

function defaultOverrides(conversationId: string): ConversationContextOverrides {
  return {
    conversationId,
    pinnedMessageIds: [],
    excludedMessageIds: [],
    pinnedNotes: [],
    markers: [],
    updatedAt: 0,
  };
}

export class ContextStore {
  private backendPromise: Promise<StorageBackend> | null = null;
  private resolvedKind: "indexeddb" | "memory" | null = null;
  private forceMemory: boolean;
  private dbName: string;

  constructor(options?: { dbName?: string; forceMemory?: boolean }) {
    this.dbName = options?.dbName || CONTEXT_DB_NAME;
    this.forceMemory = Boolean(options?.forceMemory);
  }

  private async getBackend(): Promise<StorageBackend> {
    if (!this.backendPromise) {
      this.backendPromise = (async () => {
        if (this.forceMemory) {
          this.resolvedKind = "memory";
          return createMemoryBackend();
        }
        try {
          const idb = await openIndexedDbBackend(this.dbName, CONTEXT_DB_VERSION);
          this.resolvedKind = "indexeddb";
          return idb;
        } catch {
          this.resolvedKind = "memory";
          return createMemoryBackend();
        }
      })();
    }
    return this.backendPromise;
  }

  async init(): Promise<"indexeddb" | "memory"> {
    const backend = await this.getBackend();
    return backend.kind;
  }

  isUsingMemoryFallback(): boolean {
    return this.resolvedKind === "memory";
  }

  // -------------------------------------------------------------------------
  // Summaries (versioned per conversation; preserves history for undo)
  // -------------------------------------------------------------------------

  async saveSummary(summary: ContextSummaryData): Promise<void> {
    const backend = await this.getBackend();
    await backend.put("summaries", summary);
  }

  async getSummaryHistory(conversationId: string): Promise<ContextSummaryData[]> {
    const backend = await this.getBackend();
    const all = await backend.getAll<ContextSummaryData>("summaries");
    return all
      .filter((s) => s.conversationId === conversationId)
      .sort((a, b) => b.version - a.version || b.updatedAt - a.updatedAt);
  }

  async getActiveSummary(conversationId: string): Promise<ContextSummaryData | null> {
    const history = await this.getSummaryHistory(conversationId);
    return history.find((s) => !s.invalidated) || null;
  }

  /**
   * Invalidates every summary version that covers a modified/deleted/regenerated message ID.
   * Returns the list of invalidated IDs and the latest remaining valid summary (if any).
   * Note: user-edited summaries are marked invalidated rather than deleted so user edits are never lost.
   */
  async invalidateSummariesCovering(
    conversationId: string,
    messageIds: string[],
    reason = "Covered message was edited, deleted, or regenerated"
  ): Promise<{ invalidatedIds: string[]; activeSummary: ContextSummaryData | null }> {
    const targetSet = new Set(messageIds.filter(Boolean));
    if (targetSet.size === 0) {
      return { invalidatedIds: [], activeSummary: await this.getActiveSummary(conversationId) };
    }

    const history = await this.getSummaryHistory(conversationId);
    const invalidatedIds: string[] = [];
    const now = Date.now();

    for (const s of history) {
      if (s.invalidated) continue;
      const touchesTarget = s.coveredMessageIds.some((id) => targetSet.has(id));
      if (touchesTarget) {
        s.invalidated = true;
        s.invalidatedReason = reason;
        s.updatedAt = now;
        await this.saveSummary(s);
        invalidatedIds.push(s.id);
      }
    }

    const activeSummary = history.find((s) => !s.invalidated) || null;
    return { invalidatedIds, activeSummary };
  }

  // -------------------------------------------------------------------------
  // Per-model token calibrations
  // -------------------------------------------------------------------------

  async saveCalibration(calibration: ModelTokenCalibration): Promise<void> {
    const backend = await this.getBackend();
    await backend.put("calibrations", calibration);
    setCachedCalibration(calibration);
  }

  async getCalibration(modelId: string): Promise<ModelTokenCalibration | null> {
    const backend = await this.getBackend();
    return (await backend.get<ModelTokenCalibration>("calibrations", modelId)) || null;
  }

  async getAllCalibrations(): Promise<ModelTokenCalibration[]> {
    const backend = await this.getBackend();
    return backend.getAll<ModelTokenCalibration>("calibrations");
  }

  async hydrateCalibrationCache(): Promise<number> {
    const all = await this.getAllCalibrations();
    for (const cal of all) {
      setCachedCalibration(cal);
    }
    return all.length;
  }

  // -------------------------------------------------------------------------
  // Per-conversation overrides (pins, exclusions, notes, markers)
  // -------------------------------------------------------------------------

  async getOverrides(conversationId: string): Promise<ConversationContextOverrides> {
    const backend = await this.getBackend();
    return (await backend.get<ConversationContextOverrides>("overrides", conversationId)) || defaultOverrides(conversationId);
  }

  async saveOverrides(overrides: ConversationContextOverrides): Promise<void> {
    const backend = await this.getBackend();
    await backend.put("overrides", {
      ...overrides,
      updatedAt: Date.now(),
    });
  }

  async addCompactionMarker(conversationId: string, marker: CompactionMarker): Promise<void> {
    const current = await this.getOverrides(conversationId);
    const markers = [...current.markers.filter((m) => m.id !== marker.id), marker].slice(-50);
    await this.saveOverrides({
      ...current,
      markers,
    });
  }

  // -------------------------------------------------------------------------
  // Lossless, idempotent legacy localStorage memory migration
  // -------------------------------------------------------------------------

  async migrateLegacyLocalStorageMemories(
    storageLike?: Pick<Storage, "getItem"> | null
  ): Promise<{ migratedCount: number; skippedCount: number; totalFound: number }> {
    const backend = await this.getBackend();
    const storage =
      storageLike !== undefined
        ? storageLike
        : typeof localStorage !== "undefined"
        ? localStorage
        : null;

    if (!storage) {
      return { migratedCount: 0, skippedCount: 0, totalFound: 0 };
    }

    let raw: string | null = null;
    try {
      raw = storage.getItem(LEGACY_MEMORIES_STORAGE_KEY);
    } catch {
      return { migratedCount: 0, skippedCount: 0, totalFound: 0 };
    }

    if (!raw) {
      return { migratedCount: 0, skippedCount: 0, totalFound: 0 };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { migratedCount: 0, skippedCount: 0, totalFound: 0 };
    }

    if (!Array.isArray(parsed)) {
      return { migratedCount: 0, skippedCount: 0, totalFound: 0 };
    }

    const existing = await backend.getAll<MigratedLegacyMemory>("legacyMemories");
    const existingIds = new Set(existing.map((e) => e.id));
    let migratedCount = 0;
    let skippedCount = 0;
    const now = Date.now();

    for (let i = 0; i < parsed.length; i++) {
      const item = parsed[i];
      if (!item || typeof item !== "object") {
        skippedCount++;
        continue;
      }
      const record = item as Record<string, any>;
      const id = String(record.id || `legacy-mem-${i}-${record.createdAt || now}`);
      if (existingIds.has(id)) {
        skippedCount++;
        continue;
      }
      await backend.put<MigratedLegacyMemory>("legacyMemories", {
        id,
        legacyData: record,
        migratedAt: now,
        source: "localStorage",
      });
      existingIds.add(id);
      migratedCount++;
    }

    await backend.put<MetaRecord>("meta", {
      key: MIGRATION_META_KEY,
      value: { completedAt: now, migratedCount, totalFound: parsed.length },
      updatedAt: now,
    });

    return { migratedCount, skippedCount, totalFound: parsed.length };
  }

  async getMigratedLegacyMemories(): Promise<MigratedLegacyMemory[]> {
    const backend = await this.getBackend();
    return backend.getAll<MigratedLegacyMemory>("legacyMemories");
  }

  // -------------------------------------------------------------------------
  // Export / Import (preserves user-edited summaries by default)
  // -------------------------------------------------------------------------

  async exportAll(): Promise<ContextStoreExport> {
    const backend = await this.getBackend();
    const [summaries, calibrations, overrides, legacyMemories] = await Promise.all([
      backend.getAll<ContextSummaryData>("summaries"),
      backend.getAll<ModelTokenCalibration>("calibrations"),
      backend.getAll<ConversationContextOverrides>("overrides"),
      backend.getAll<MigratedLegacyMemory>("legacyMemories"),
    ]);

    return {
      schemaVersion: CONTEXT_DB_VERSION,
      exportedAt: Date.now(),
      summaries,
      calibrations,
      overrides,
      legacyMemories,
    };
  }

  async importAll(
    data: ContextStoreExport,
    options?: { overwriteUserEdited?: boolean }
  ): Promise<{ summariesImported: number; calibrationsImported: number; overridesImported: number; memoriesImported: number }> {
    if (!data || typeof data !== "object") {
      throw new Error("Invalid context export payload.");
    }
    if (typeof data.schemaVersion !== "number" || data.schemaVersion > CONTEXT_DB_VERSION) {
      throw new Error(`Unsupported context export schema version: ${String((data as any).schemaVersion)}`);
    }

    const backend = await this.getBackend();
    const overwriteUserEdited = Boolean(options?.overwriteUserEdited);

    let summariesImported = 0;
    if (Array.isArray(data.summaries)) {
      for (const s of data.summaries) {
        if (!s || typeof s.id !== "string" || typeof s.conversationId !== "string" || !Array.isArray(s.coveredMessageIds)) {
          continue;
        }
        const existing = await backend.get<ContextSummaryData>("summaries", s.id);
        if (existing?.userEdited && !overwriteUserEdited) {
          continue;
        }
        await backend.put("summaries", s);
        summariesImported++;
      }
    }

    let calibrationsImported = 0;
    if (Array.isArray(data.calibrations)) {
      for (const cal of data.calibrations) {
        if (!cal || typeof cal.modelId !== "string" || !Number.isFinite(cal.multiplier)) {
          continue;
        }
        await backend.put("calibrations", cal);
        setCachedCalibration(cal);
        calibrationsImported++;
      }
    }

    let overridesImported = 0;
    if (Array.isArray(data.overrides)) {
      for (const ov of data.overrides) {
        if (!ov || typeof ov.conversationId !== "string") continue;
        await backend.put("overrides", ov);
        overridesImported++;
      }
    }

    let memoriesImported = 0;
    if (Array.isArray(data.legacyMemories)) {
      for (const mem of data.legacyMemories) {
        if (!mem || typeof mem.id !== "string") continue;
        await backend.put("legacyMemories", mem);
        memoriesImported++;
      }
    }

    return { summariesImported, calibrationsImported, overridesImported, memoriesImported };
  }

  // -------------------------------------------------------------------------
  // Phase 4: Vector embeddings (cosine search backing store)
  // -------------------------------------------------------------------------

  async saveEmbedding(record: VectorEmbeddingRecord): Promise<void> {
    const backend = await this.getBackend();
    await backend.put("embeddings", record);
  }

  async getAllEmbeddings(): Promise<VectorEmbeddingRecord[]> {
    const backend = await this.getBackend();
    return backend.getAll<VectorEmbeddingRecord>("embeddings");
  }

  async getEmbeddingsByConversation(conversationId: string): Promise<VectorEmbeddingRecord[]> {
    const all = await this.getAllEmbeddings();
    return all.filter((e) => e.conversationId === conversationId);
  }

  async deleteEmbeddingsByMessageIds(conversationId: string, messageIds: string[]): Promise<number> {
    const target = new Set(messageIds);
    const backend = await this.getBackend();
    const convRecords = await this.getEmbeddingsByConversation(conversationId);
    let removed = 0;
    for (const rec of convRecords) {
      if (target.has(rec.messageId)) {
        await backend.delete("embeddings", rec.id);
        removed++;
      }
    }
    return removed;
  }

  async deleteEmbeddingsByConversation(conversationId: string): Promise<number> {
    const backend = await this.getBackend();
    const convRecords = await this.getEmbeddingsByConversation(conversationId);
    for (const rec of convRecords) {
      await backend.delete("embeddings", rec.id);
    }
    return convRecords.length;
  }

  async clearAll(): Promise<void> {
    const backend = await this.getBackend();
    await Promise.all([
      backend.clear("summaries"),
      backend.clear("calibrations"),
      backend.clear("overrides"),
      backend.clear("legacyMemories"),
      backend.clear("meta"),
      backend.clear("embeddings"),
    ]);
  }
}

export const contextStore = new ContextStore();

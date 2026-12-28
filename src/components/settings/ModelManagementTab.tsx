import React, { useState, useEffect } from "react";
import {
  Search,
  RefreshCw,
  Download,
  Trash2,
  Info,
  Check,
  SlidersHorizontal,
  X,
  CheckCircle2,
  XCircle,
  AlertTriangle,
} from "lucide-react";
import {
  AIProvider,
  AppSettings,
  ModelDownloadTask,
  UnifiedModel,
} from "../../types";
import { ProviderService, CURATED_DISCOVERABLE_MODELS } from "../../services/providerService";
import { formatBytes } from "../../lib/formatters";

interface ModelManagementTabProps {
  settings: AppSettings;
  providers: AIProvider[];
  models: UnifiedModel[];
  selectedModel: string | null;
  onSelectModel: (modelId: string) => void;
  onRefreshModels: () => void;
  isLoadingModels: boolean;
  onOpenModelDetails: (modelName: string) => void;
  onOpenModelProfile: (modelName: string) => void;
}

export const ModelManagementTab: React.FC<ModelManagementTabProps> = ({
  settings,
  providers,
  models,
  selectedModel,
  onSelectModel,
  onRefreshModels,
  isLoadingModels,
  onOpenModelProfile,
}) => {
  const [subTab, setSubTab] = useState<"my-models" | "discover" | "downloads">("my-models");

  // Search & Filters for My Models
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProviderFilter, setSelectedProviderFilter] = useState<string>("all");
  const [capabilityFilter, setCapabilityFilter] = useState<"all" | "vision" | "reasoning">("all");

  // Discover state
  const [discoverQuery, setDiscoverQuery] = useState("");
  const [discoverCategory, setDiscoverCategory] = useState<string>("all");
  const [customPullModelName, setCustomPullModelName] = useState("");
  const [selectedPullTag, setSelectedPullTag] = useState<Record<string, string>>({});
  const [downloadError, setDownloadError] = useState<string | null>(null);

  // Downloads state
  const [downloads, setDownloads] = useState<ModelDownloadTask[]>(() => ProviderService.getDownloads());

  // Delete modal state
  const [modelToDelete, setModelToDelete] = useState<UnifiedModel | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Quick Details Modal
  const [detailedModel, setDetailedModel] = useState<UnifiedModel | null>(null);

  useEffect(() => {
    const unsubscribe = ProviderService.subscribeDownloads((tasks) => {
      setDownloads(tasks);
    });
    return () => unsubscribe();
  }, []);

  const activeDownloadsCount = downloads.filter(
    (d) => d.status === "downloading" || d.status === "queued"
  ).length;

  const filteredModels = models
    .filter((m) => {
      if (selectedProviderFilter !== "all" && m.providerId !== selectedProviderFilter) {
        return false;
      }
      const q = searchQuery.toLowerCase();
      if (q && !m.name.toLowerCase().includes(q) && !m.providerName.toLowerCase().includes(q)) {
        return false;
      }
      if (capabilityFilter === "vision" && !m.supportsVision) return false;
      if (capabilityFilter === "reasoning" && m.supportsThinking !== "supported") return false;
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const filteredDiscover = CURATED_DISCOVERABLE_MODELS.filter((dm) => {
    if (discoverCategory !== "all" && dm.category !== discoverCategory) return false;
    const q = discoverQuery.toLowerCase();
    if (
      q &&
      !dm.name.toLowerCase().includes(q) &&
      !dm.description.toLowerCase().includes(q) &&
      !dm.tag.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const handleStartDownload = async (modelTag: string, providerId: string = "ollama-default") => {
    if (!modelTag.trim()) return;
    setDownloadError(null);
    try {
      await ProviderService.startModelDownload(modelTag.trim(), providerId, settings, () => {
        onRefreshModels();
      });
      setSubTab("downloads");
      setCustomPullModelName("");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to initiate download.";
      setDownloadError(message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!modelToDelete) return;
    setIsDeleting(true);
    setDeleteError(null);
    const res = await ProviderService.deleteModel(modelToDelete, settings);
    setIsDeleting(false);
    if (res.success) {
      setModelToDelete(null);
      onRefreshModels();
    } else {
      setDeleteError(res.error || "Failed to delete model");
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <header className="space-y-1 pb-4 border-b border-[var(--border-subtle-token)]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em]">
              Models
            </h2>
            <p className="text-[14px] text-[var(--text-3)]">
              Manage installed models, discover new weights, and monitor downloads.
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshModels}
            disabled={isLoadingModels}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingModels ? "animate-spin" : ""}`} strokeWidth={1.6} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Underline sub-tabs */}
        <div className="flex items-center gap-6 pt-4">
          {(
            [
              { id: "my-models", label: "Installed", count: models.length },
              { id: "discover", label: "Discover" },
              { id: "downloads", label: "Downloads", count: activeDownloadsCount > 0 ? activeDownloadsCount : undefined },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`pb-2.5 -mb-[17px] border-b text-[14px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                subTab === tab.id
                  ? "border-[var(--text)] text-[var(--text)] font-medium"
                  : "border-transparent text-[var(--text-3)] hover:text-[var(--text)]"
              }`}
            >
              <span>{tab.label}</span>
              {"count" in tab && tab.count !== undefined && (
                <span className="font-mono text-[12px] text-[var(--text-3)] tabular-nums">{tab.count}</span>
              )}
            </button>
          ))}
        </div>
      </header>

      {downloadError && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-[var(--radius-card)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[13px] text-[var(--danger)]">
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={() => setDownloadError(null)}
            className="text-[var(--danger)] hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>
      )}

      {/* 1. INSTALLED MODELS */}
      {subTab === "my-models" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[var(--text-3)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.6}
              />
              <input
                type="text"
                dir="auto"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search installed models..."
                className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] ps-9 pe-8 py-2 text-[13.5px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.6} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto">
              <select
                value={selectedProviderFilter}
                onChange={(e) => setSelectedProviderFilter(e.target.value)}
                aria-label="Filter by provider"
                className="rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[13px] text-[var(--text-2)] focus:outline-none focus:border-[var(--focus-border)] cursor-pointer"
              >
                <option value="all">All providers</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              <select
                value={capabilityFilter}
                onChange={(e) => setCapabilityFilter(e.target.value as "all" | "vision" | "reasoning")}
                aria-label="Filter by capability"
                className="rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[13px] text-[var(--text-2)] focus:outline-none focus:border-[var(--focus-border)] cursor-pointer"
              >
                <option value="all">All capabilities</option>
                <option value="vision">Vision</option>
                <option value="reasoning">Reasoning</option>
              </select>
            </div>
          </div>

          {filteredModels.length === 0 ? (
            <div className="py-12 text-center space-y-3 border-t border-[var(--border-subtle-token)]">
              <p className="font-serif-display text-[20px] font-medium text-[var(--text)]">
                {searchQuery ? "No matching models" : "No models installed"}
              </p>
              <p className="text-[13.5px] text-[var(--text-3)] max-w-sm mx-auto">
                {searchQuery
                  ? "Try clearing your search or changing filters."
                  : "Make sure Ollama is running, or download a model from the Discover tab."}
              </p>
              <button
                type="button"
                onClick={() => setSubTab("discover")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>Browse models</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
              {filteredModels.map((m) => {
                const isSelected =
                  selectedModel === m.id || selectedModel === m.rawId || selectedModel === m.name;
                return (
                  <div
                    key={m.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-mono text-[13.5px] font-medium text-[var(--text)] truncate">
                          {m.name}
                        </span>
                        <span className="text-[12px] text-[var(--text-3)]">{m.providerName}</span>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 text-[12px] text-[var(--accent)] font-medium">
                            <Check className="w-3.5 h-3.5" strokeWidth={1.8} />
                            Active
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-[var(--text-3)] tabular-nums">
                        {m.parameterSize && <span>{m.parameterSize}</span>}
                        {m.quantization && (
                          <>
                            <span>·</span>
                            <span>{m.quantization}</span>
                          </>
                        )}
                        {m.sizeBytes !== undefined && m.sizeBytes > 0 && (
                          <>
                            <span>·</span>
                            <span>{formatBytes(m.sizeBytes)}</span>
                          </>
                        )}
                        {m.contextLength && (
                          <>
                            <span>·</span>
                            <span>{Math.round(m.contextLength / 1024)}K context</span>
                          </>
                        )}
                        {m.supportsVision && (
                          <>
                            <span>·</span>
                            <span>Vision</span>
                          </>
                        )}
                        {m.supportsThinking === "supported" && (
                          <>
                            <span>·</span>
                            <span>Reasoning</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => onSelectModel(m.id)}
                        className={`px-3 py-1.5 rounded-[var(--radius-control)] text-[12.5px] font-medium transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                            : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
                        }`}
                      >
                        {isSelected ? "Active" : "Use"}
                      </button>

                      <button
                        type="button"
                        onClick={() => setDetailedModel(m)}
                        className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                        title="Model details"
                        aria-label={`Details for ${m.name}`}
                      >
                        <Info className="w-4 h-4" strokeWidth={1.6} />
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenModelProfile(m.rawId)}
                        className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                        title="Configure parameters"
                        aria-label={`Configure ${m.name}`}
                      >
                        <SlidersHorizontal className="w-4 h-4" strokeWidth={1.6} />
                      </button>

                      {m.canDelete && (
                        <button
                          type="button"
                          onClick={() => setModelToDelete(m)}
                          className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer"
                          title="Delete model"
                          aria-label={`Delete ${m.name}`}
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. DISCOVER */}
      {subTab === "discover" && (
        <div className="space-y-6">
          {/* Pull by Tag */}
          <div className="space-y-2 pb-5 border-b border-[var(--border-subtle-token)]">
            <label className="text-[13.5px] font-medium text-[var(--text)] block">
              Pull model by tag
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                dir="ltr"
                value={customPullModelName}
                onChange={(e) => setCustomPullModelName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleStartDownload(customPullModelName, "ollama-default");
                }}
                placeholder="e.g. llama3.2, qwen3:30b, deepseek-r1:14b"
                className="flex-1 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3.5 py-2 font-mono text-[13px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)]"
              />
              <button
                type="button"
                onClick={() => handleStartDownload(customPullModelName, "ollama-default")}
                disabled={!customPullModelName.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 disabled:opacity-45 transition-all cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>Download</span>
              </button>
            </div>
          </div>

          {/* Search & Category */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="w-4 h-4 text-[var(--text-3)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.6}
              />
              <input
                type="text"
                dir="auto"
                value={discoverQuery}
                onChange={(e) => setDiscoverQuery(e.target.value)}
                placeholder="Search catalog..."
                className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] ps-9 pe-3 py-1.5 text-[13.5px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)]"
              />
            </div>

            <div className="flex items-center gap-4 text-[13px] overflow-x-auto pb-0.5">
              {[
                { id: "all", label: "All" },
                { id: "general", label: "General" },
                { id: "reasoning", label: "Reasoning" },
                { id: "coding", label: "Coding" },
                { id: "vision", label: "Vision" },
                { id: "lightweight", label: "Lightweight" },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setDiscoverCategory(cat.id)}
                  className={`pb-0.5 border-b whitespace-nowrap transition-colors cursor-pointer ${
                    discoverCategory === cat.id
                      ? "border-[var(--text)] text-[var(--text)] font-medium"
                      : "border-transparent text-[var(--text-3)] hover:text-[var(--text)]"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Catalog List */}
          <div className="divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
            {filteredDiscover.map((item) => {
              const activeTag = selectedPullTag[item.id] || item.tag;
              const isAlreadyInstalled = models.some(
                (m) => m.name === activeTag || m.rawId === activeTag
              );

              return (
                <div key={item.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14.5px] font-medium text-[var(--text)]">{item.name}</h3>
                      <span dir="ltr" className="font-mono text-[12px] text-[var(--text-3)]">
                        {item.parameterSize} · {item.sizeFormatted} · {Math.round(item.contextLength / 1024)}K
                      </span>
                    </div>
                    <p className="text-[13px] text-[var(--text-2)] leading-relaxed">{item.description}</p>

                    {item.popularTags && item.popularTags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1" dir="ltr">
                        {item.popularTags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setSelectedPullTag((prev) => ({ ...prev, [item.id]: tag }))}
                            className={`px-2 py-0.5 rounded-[6px] font-mono text-[11.5px] border transition-colors cursor-pointer ${
                              activeTag === tag
                                ? "bg-[var(--surface-raised)] border-[var(--border-strong-token)] text-[var(--text)] font-medium"
                                : "border-[var(--border-subtle-token)] text-[var(--text-3)] hover:text-[var(--text)]"
                            }`}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 self-start">
                    {isAlreadyInstalled ? (
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--success-token)] font-medium">
                        <CheckCircle2 className="w-4 h-4" strokeWidth={1.6} />
                        Installed
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleStartDownload(activeTag)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text)] transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" strokeWidth={1.6} />
                        <span>Download</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. DOWNLOADS */}
      {subTab === "downloads" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-[13.5px] text-[var(--text-3)]">
              Active and recent pulls from your Ollama runtime.
            </p>
            {downloads.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const running = downloads.filter(
                    (d) => d.status === "downloading" || d.status === "queued"
                  );
                  localStorage.setItem("ollama_chat_downloads_list", JSON.stringify(running));
                  setDownloads(running);
                }}
                className="text-[12.5px] text-[var(--text-3)] hover:text-[var(--text)] transition-colors cursor-pointer"
              >
                Clear finished
              </button>
            )}
          </div>

          {downloads.length === 0 ? (
            <div className="py-12 text-center space-y-2 border-t border-[var(--border-subtle-token)]">
              <p className="font-serif-display text-[20px] font-medium text-[var(--text)]">
                No downloads yet
              </p>
              <p className="text-[13.5px] text-[var(--text-3)]">
                Browse Discover or pull a tag to download local model weights.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
              {downloads.map((task) => {
                const isDownloading = task.status === "downloading" || task.status === "queued";
                const isCompleted = task.status === "completed";
                const isFailed = task.status === "failed";

                return (
                  <div key={task.id} className="py-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span dir="ltr" className="font-mono text-[13.5px] font-medium text-[var(--text)]">
                            {task.modelName}
                          </span>
                          <span className="text-[12px] text-[var(--text-3)]">{task.providerName}</span>
                        </div>
                        <p className="text-[12.5px] text-[var(--text-3)] mt-0.5">
                          {task.statusMessage || task.status}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {isDownloading ? (
                          <button
                            type="button"
                            onClick={() => ProviderService.cancelDownload(task.id)}
                            className="px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--danger)]/40 text-[12.5px] text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        ) : isCompleted ? (
                          <span className="inline-flex items-center gap-1 text-[12.5px] text-[var(--success-token)]">
                            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                            Done
                          </span>
                        ) : isFailed ? (
                          <span className="inline-flex items-center gap-1 text-[12.5px] text-[var(--danger)]">
                            <XCircle className="w-3.5 h-3.5" strokeWidth={1.6} />
                            Failed
                          </span>
                        ) : (
                          <span className="text-[12.5px] text-[var(--text-3)]">Cancelled</span>
                        )}
                      </div>
                    </div>

                    {isDownloading && (
                      <div className="space-y-1.5">
                        <div className="w-full h-1.5 rounded-full bg-[var(--surface-raised)] overflow-hidden">
                          <div
                            className="h-full bg-[var(--accent)] transition-all duration-200"
                            style={{ width: `${Math.max(3, task.progressPercent)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[12px] font-mono tabular-nums text-[var(--text-3)]">
                          <span>
                            {task.totalBytes > 0
                              ? `${formatBytes(task.completedBytes)} / ${formatBytes(task.totalBytes)}`
                              : formatBytes(task.completedBytes)}{" "}
                            · {task.progressPercent}%
                          </span>
                          <span>
                            {task.speedBytesPerSec > 0 ? `${formatBytes(task.speedBytesPerSec)}/s` : ""}
                            {task.etaSeconds !== undefined && task.etaSeconds > 0
                              ? ` · ETA ${Math.ceil(task.etaSeconds)}s`
                              : ""}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Quick Details Dialog */}
      {detailedModel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] animate-fadeIn"
          onClick={() => setDetailedModel(null)}
        >
          <div
            className="w-full max-w-md rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle-token)]">
              <h3 dir="ltr" className="font-mono text-[14px] font-medium text-[var(--text)] truncate">
                {detailedModel.name}
              </h3>
              <button
                type="button"
                onClick={() => setDetailedModel(null)}
                className="p-1 rounded-[6px] text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </div>

            <div className="divide-y divide-[var(--border-subtle-token)] text-[13px]">
              {[
                { label: "Provider", value: detailedModel.providerName },
                { label: "Parameters", value: detailedModel.parameterSize || "Unknown" },
                { label: "Quantization", value: detailedModel.quantization || "Unknown" },
                {
                  label: "Storage size",
                  value: detailedModel.sizeBytes ? formatBytes(detailedModel.sizeBytes) : "N/A",
                },
                {
                  label: "Context window",
                  value: detailedModel.contextLength ? `${detailedModel.contextLength} tokens` : "4096 tokens",
                },
                { label: "Family", value: detailedModel.family || "N/A" },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between py-2">
                  <span className="text-[var(--text-3)]">{row.label}</span>
                  <span className="font-mono text-[var(--text)]">{row.value}</span>
                </div>
              ))}
            </div>

            {detailedModel.digest && (
              <div className="text-[11.5px] font-mono text-[var(--text-3)] break-all pt-1">
                {detailedModel.digest}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle-token)]">
              <button
                type="button"
                onClick={() => setDetailedModel(null)}
                className="px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectModel(detailedModel.id);
                  setDetailedModel(null);
                }}
                className="px-3.5 py-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 cursor-pointer"
              >
                Use model
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {modelToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] animate-fadeIn"
          onClick={() => !isDeleting && setModelToDelete(null)}
        >
          <div
            className="w-full max-w-md rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-4.5 h-4.5 text-[var(--danger)] mt-0.5 shrink-0" strokeWidth={1.6} />
              <div className="space-y-1">
                <h3 className="text-[15px] font-medium text-[var(--text)]">
                  Delete {modelToDelete.name}?
                </h3>
                <p className="text-[13px] text-[var(--text-2)] leading-relaxed">
                  This permanently removes the model weights from storage
                  {modelToDelete.sizeBytes ? ` (${formatBytes(modelToDelete.sizeBytes)})` : ""}.
                  You will need to download it again to use it.
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="px-3 py-2 rounded-[var(--radius-control)] bg-[var(--danger-soft)] border border-[var(--danger)]/35 text-[12.5px] text-[var(--danger)]">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModelToDelete(null);
                  setDeleteError(null);
                }}
                disabled={isDeleting}
                className="px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-3.5 py-1.5 rounded-[var(--radius-control)] bg-[var(--danger)] text-[var(--danger-ink)] text-[13px] font-medium hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

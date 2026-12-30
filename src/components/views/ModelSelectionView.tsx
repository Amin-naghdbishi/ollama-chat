import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  Search,
  Check,
  Info,
  RefreshCw,
  Star,
  SlidersHorizontal,
  X,
  Play,
  Square,
  Loader2,
  Cpu,
  Image as ImageIcon,
} from "lucide-react";
import { OllamaModel, AppSettings, ServiceState } from "../../types";
import { formatBytes } from "../../lib/formatters";
import { detectModelCapabilities } from "../../services/ollamaApi";
import { Storage } from "../../lib/storage";
import { getDefaultImageModelProfile } from "../../services/imageSettingsService";
import { getTranslation } from "../../lib/i18n";

interface ModelSelectionViewProps {
  models: OllamaModel[];
  selectedModel: string | null;
  onSelectModel: (modelName: string) => void;
  onRefreshModels: () => void;
  isLoadingModels: boolean;
  settings: AppSettings;
  onBack: () => void;
  onOpenModelDetails: (modelName: string) => void;
  onOpenModelProfile: (modelName: string) => void;
  // Image Generation Models & Service Controls
  selectedImageModel?: string | null;
  imageModels?: string[];
  isLoadingImageModels?: boolean;
  onSelectImageModel?: (modelName: string) => void;
  onRefreshImageModels?: () => void;
  ollamaServiceState?: ServiceState;
  onStartOllama?: () => void;
  onStopOllama?: () => void;
  isStartingOllama?: boolean;
  comfyServiceState?: ServiceState;
  onStartComfy?: () => void;
  onStopComfy?: () => void;
  isStartingComfy?: boolean;
}

export const ModelSelectionView: React.FC<ModelSelectionViewProps> = ({
  models,
  selectedModel,
  onSelectModel,
  onRefreshModels,
  isLoadingModels,
  settings,
  onBack,
  onOpenModelDetails,
  onOpenModelProfile,
  selectedImageModel,
  imageModels = [],
  isLoadingImageModels = false,
  onSelectImageModel,
  onRefreshImageModels,
  ollamaServiceState = "Stopped",
  onStartOllama,
  onStopOllama,
  isStartingOllama = false,
  comfyServiceState = "Stopped",
  onStartComfy,
  onStopComfy,
  isStartingComfy = false,
}) => {
  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(settings.language, key);
  const [activeTab, setActiveTab] = useState<"chat" | "image">("chat");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | "vision" | "reasoning" | "favorites">("all");
  const [sortBy, setSortBy] = useState<"name" | "size" | "family">("name");
  const [favoriteModels, setFavoriteModels] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);

  useEffect(() => {
    setFavoriteModels(Storage.getFavoriteModels());
  }, []);

  const toggleFavorite = (e: React.MouseEvent, modelName: string) => {
    e.stopPropagation();
    const updated = favoriteModels.includes(modelName)
      ? favoriteModels.filter((m) => m !== modelName)
      : [...favoriteModels, modelName];
    setFavoriteModels(updated);
    Storage.saveFavoriteModels(updated);
  };

  const filteredModels = models
    .filter((m) => {
      const q = searchQuery.toLowerCase();
      if (q && !m.name.toLowerCase().includes(q)) return false;

      const caps = detectModelCapabilities(m.name, null, m);
      if (categoryFilter === "vision" && !caps.supportsVision) return false;
      if (categoryFilter === "reasoning" && caps.supportsThinking !== "supported") return false;
      if (categoryFilter === "favorites" && !favoriteModels.includes(m.name)) return false;

      return true;
    })
    .sort((a, b) => {
      if (sortBy === "size") return b.size - a.size;
      if (sortBy === "family") {
        return (a.details?.family || "").localeCompare(b.details?.family || "");
      }
      return a.name.localeCompare(b.name);
    });

  const filteredImageModels = imageModels.filter((m) =>
    m.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, filteredModels.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === "Enter" && filteredModels[selectedIndex]) {
        e.preventDefault();
        onSelectModel(filteredModels[selectedIndex].name);
      } else if (e.key === "Escape") {
        onBack();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [filteredModels, selectedIndex, onSelectModel, onBack]);

  const serviceStatusLabel = (state: ServiceState) => {
    if (state === "Running") return t("serviceRunning");
    if (state === "Starting") return t("serviceStarting");
    if (state === "Error") return t("serviceError");
    return t("serviceStopped");
  };

  return (
    <div className="settings-canvas flex-1 flex flex-col h-full overflow-hidden bg-[var(--canvas)] text-[var(--text)] font-sans-ui">
      {/* Header */}
      <header className="settings-header h-14 border-b border-[var(--border-subtle-token)] px-4 sm:px-6 flex items-center justify-between shrink-0 bg-[var(--canvas)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-control)] text-[13px] font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" strokeWidth={1.6} />
            <span>{t("back")}</span>
          </button>

          <span className="h-4 w-px bg-[var(--border-subtle-token)]" />

          <h1 className="font-serif-display text-[19px] font-medium text-[var(--text)] truncate">
            {t("chatModels")}
          </h1>
        </div>

        <button
          type="button"
          onClick={activeTab === "chat" ? onRefreshModels : onRefreshImageModels}
          disabled={activeTab === "chat" ? isLoadingModels : isLoadingImageModels}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] transition-colors cursor-pointer disabled:opacity-50"
          title="Refresh models list"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${(activeTab === "chat" ? isLoadingModels : isLoadingImageModels) ? "animate-spin" : ""}`}
            strokeWidth={1.6}
          />
          <span className="hidden sm:inline">{t("refresh")}</span>
        </button>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-5 py-7 sm:px-10 sm:py-9 custom-scrollbar">
        <div className="max-w-[760px] mx-auto space-y-6">
          {/* Underline Tabs: Chat / Image */}
          <div className="flex items-center gap-6 border-b border-[var(--border-subtle-token)]">
            <button
              type="button"
              onClick={() => {
                setActiveTab("chat");
                setSearchQuery("");
              }}
              className={`pb-2.5 -mb-px flex items-center gap-2 text-[14px] border-b transition-colors cursor-pointer ${
                activeTab === "chat"
                  ? "border-[var(--text)] text-[var(--text)] font-medium"
                  : "border-transparent text-[var(--text-3)] hover:text-[var(--text)]"
              }`}
            >
              <Cpu className="w-4 h-4" strokeWidth={1.6} />
              <span>{t("chatModels")}</span>
              <span className="font-mono text-[12px] text-[var(--text-3)] tabular-nums">{models.length}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("image");
                setSearchQuery("");
              }}
              className={`pb-2.5 -mb-px flex items-center gap-2 text-[14px] border-b transition-colors cursor-pointer ${
                activeTab === "image"
                  ? "border-[var(--text)] text-[var(--text)] font-medium"
                  : "border-transparent text-[var(--text-3)] hover:text-[var(--text)]"
              }`}
            >
              <ImageIcon className="w-4 h-4" strokeWidth={1.6} />
              <span>{t("imageModels")}</span>
              <span className="font-mono text-[12px] text-[var(--text-3)] tabular-nums">{imageModels.length}</span>
            </button>
          </div>

          {activeTab === "chat" ? (
            <div className="space-y-5">
              {/* Quiet Service Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-[var(--border-subtle-token)]">
                <div className="flex items-center gap-2 text-[13.5px]">
                  <span className="font-medium text-[var(--text)]">{t("ollamaService")}</span>
                  <span className="text-[var(--text-3)]">·</span>
                  <span
                    className={
                      ollamaServiceState === "Running"
                        ? "text-[var(--success-token)]"
                        : ollamaServiceState === "Error"
                        ? "text-[var(--danger)]"
                        : "text-[var(--text-3)]"
                    }
                  >
                    {serviceStatusLabel(ollamaServiceState)}
                  </span>
                  <span className="text-[var(--text-3)] hidden sm:inline">·</span>
                  <span dir="ltr" className="font-mono text-[12px] text-[var(--text-3)] hidden sm:inline">
                    {settings.endpoint || "http://127.0.0.1:11434"}
                  </span>
                </div>

                <div>
                  {ollamaServiceState === "Running" ? (
                    <button
                      type="button"
                      onClick={onStopOllama}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--radius-control)] border border-[var(--border)] text-[12.5px] text-[var(--text-2)] hover:text-[var(--danger)] hover:border-[var(--danger)]/40 transition-colors cursor-pointer"
                    >
                      <Square className="w-3 h-3" strokeWidth={1.6} />
                      <span>{t("stopService")}</span>
                    </button>
                  ) : ollamaServiceState === "Starting" || isStartingOllama ? (
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--text-3)]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.6} />
                      <span>{t("serviceStarting")}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onStartOllama}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[12.5px] text-[var(--text)] transition-colors cursor-pointer"
                    >
                      <Play className="w-3 h-3" strokeWidth={1.6} />
                      <span>{t("startService")}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Search & Filters */}
              <div className="space-y-3">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[var(--text-3)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.6}
                  />
                  <input
                    type="text"
                    dir="auto"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t("searchModelsPlaceholder")}
                    className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] ps-10 pe-9 py-2 text-[14px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)]"
                    autoFocus
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute end-3 top-1/2 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-4 text-[13px]">
                    {(
                      [
                        { id: "all", label: `${t("all")} (${models.length})` },
                        { id: "vision", label: t("vision") },
                        { id: "reasoning", label: t("reasoning") },
                        { id: "favorites", label: `${t("favorites")} (${favoriteModels.length})` },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryFilter(cat.id)}
                        className={`pb-0.5 border-b transition-colors cursor-pointer ${
                          categoryFilter === cat.id
                            ? "border-[var(--text)] text-[var(--text)] font-medium"
                            : "border-transparent text-[var(--text-3)] hover:text-[var(--text)]"
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as "name" | "size" | "family")}
                    aria-label={t("sortBy")}
                    className="rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-2.5 py-1 text-[12.5px] text-[var(--text-2)] focus:outline-none focus:border-[var(--focus-border)] cursor-pointer"
                  >
                    <option value="name">{t("nameAsc")}</option>
                    <option value="size">{t("sizeLargest")}</option>
                    <option value="family">{t("family") || "Architecture"}</option>
                  </select>
                </div>
              </div>

              {/* Models List */}
              {filteredModels.length === 0 ? (
                <div className="py-12 text-center space-y-2 border-t border-[var(--border-subtle-token)]">
                  <p className="font-serif-display text-[20px] font-medium text-[var(--text)]">
                    {models.length === 0
                      ? ollamaServiceState === "Running"
                        ? "No model installed"
                        : "Ollama is not running"
                      : "No matching models"}
                  </p>
                  <p className="text-[13.5px] text-[var(--text-3)] max-w-md mx-auto">
                    {models.length === 0 ? (
                      ollamaServiceState === "Running" ? (
                        <>
                          Install a model from Settings → Models, or run{" "}
                          <code dir="ltr" className="font-mono text-[var(--text-2)]">
                            ollama run llama3.2
                          </code>
                          .
                        </>
                      ) : (
                        "Start Ollama above to load your installed models."
                      )
                    ) : (
                      "Try clearing your search or switching filters."
                    )}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
                  {filteredModels.map((m) => {
                    const isSelected = selectedModel === m.name || selectedModel === m.model;
                    const caps = detectModelCapabilities(m.name, null, m);
                    const isFav = favoriteModels.includes(m.name);

                    return (
                      <div
                        key={m.name}
                        onClick={() => onSelectModel(m.name)}
                        className="group py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-[var(--surface-hover)]/45 -mx-2 px-2 rounded-[var(--radius-control)] transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5 text-start">
                          <div className="flex flex-wrap items-center gap-2">
                            <span dir="ltr" className="font-mono text-[14px] font-medium text-[var(--text)] truncate">
                              {m.name}
                            </span>
                            {isSelected && (
                              <span className="inline-flex items-center gap-1 text-[12px] text-[var(--accent)] font-medium">
                                <Check className="w-3.5 h-3.5" strokeWidth={1.8} />
                                {t("active")}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-[var(--text-3)] tabular-nums">
                            {m.details?.parameter_size && <span>{m.details.parameter_size}</span>}
                            {m.details?.family && (
                              <>
                                <span>·</span>
                                <span className="capitalize">{m.details.family}</span>
                              </>
                            )}
                            <span>·</span>
                            <span>{formatBytes(m.size)}</span>
                            {caps.supportsVision && (
                              <>
                                <span>·</span>
                                <span>{t("vision")}</span>
                              </>
                            )}
                            {caps.supportsThinking === "supported" && (
                              <>
                                <span>·</span>
                                <span>{t("reasoning")}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0 self-end sm:self-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(e, m.name)}
                            className={`p-1.5 rounded-[var(--radius-control)] transition-colors cursor-pointer ${
                              isFav
                                ? "text-[var(--accent)]"
                                : "text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]"
                            }`}
                            title={isFav ? "Remove favorite" : "Favorite"}
                            aria-label={isFav ? "Remove favorite" : "Favorite"}
                          >
                            <Star className={`w-4 h-4 ${isFav ? "fill-current" : ""}`} strokeWidth={1.6} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenModelDetails(m.name)}
                            className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                            title={t("modelDetails")}
                            aria-label={t("modelDetails")}
                          >
                            <Info className="w-4 h-4" strokeWidth={1.6} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenModelProfile(m.name)}
                            className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                            title={t("modelProfile")}
                            aria-label={t("modelProfile")}
                          >
                            <SlidersHorizontal className="w-4 h-4" strokeWidth={1.6} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectModel(m.name)}
                            className={`ms-1 px-3 py-1.5 rounded-[var(--radius-control)] text-[12.5px] font-medium transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                                : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
                            }`}
                          >
                            {isSelected ? t("active") : t("select")}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Quiet ComfyUI Service Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-[var(--border-subtle-token)]">
                <div className="flex items-center gap-2 text-[13.5px]">
                  <span className="font-medium text-[var(--text)]">{t("comfyService")}</span>
                  <span className="text-[var(--text-3)]">·</span>
                  <span
                    className={
                      comfyServiceState === "Running"
                        ? "text-[var(--success-token)]"
                        : comfyServiceState === "Error"
                        ? "text-[var(--danger)]"
                        : "text-[var(--text-3)]"
                    }
                  >
                    {serviceStatusLabel(comfyServiceState)}
                  </span>
                  <span className="text-[var(--text-3)] hidden sm:inline">·</span>
                  <span dir="ltr" className="font-mono text-[12px] text-[var(--text-3)] hidden sm:inline">
                    {settings.comfyUiEndpoint || "http://127.0.0.1:8188"}
                  </span>
                </div>

                <div>
                  {comfyServiceState === "Running" ? (
                    <button
                      type="button"
                      onClick={onStopComfy}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--radius-control)] border border-[var(--border)] text-[12.5px] text-[var(--text-2)] hover:text-[var(--danger)] hover:border-[var(--danger)]/40 transition-colors cursor-pointer"
                    >
                      <Square className="w-3 h-3" strokeWidth={1.6} />
                      <span>{t("stopService")}</span>
                    </button>
                  ) : comfyServiceState === "Starting" || isStartingComfy ? (
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--text-3)]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.6} />
                      <span>{t("serviceStarting")}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onStartComfy}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[12.5px] text-[var(--text)] transition-colors cursor-pointer"
                    >
                      <Play className="w-3 h-3" strokeWidth={1.6} />
                      <span>{t("startService")}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Search */}
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[var(--text-3)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.6}
                />
                <input
                  type="text"
                  dir="auto"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter ComfyUI checkpoints..."
                  className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] ps-10 pe-9 py-2 text-[14px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                )}
              </div>

              {/* Checkpoints List */}
              {isLoadingImageModels ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-[13px] text-[var(--text-3)]">
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} />
                  <span>Loading checkpoints...</span>
                </div>
              ) : filteredImageModels.length > 0 ? (
                <div className="divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
                  {filteredImageModels.map((ckpt) => {
                    const isSelected = ckpt === selectedImageModel;
                    const ckptProf = Storage.getImageModelProfile(ckpt) || getDefaultImageModelProfile(ckpt);
                    return (
                      <div
                        key={ckpt}
                        onClick={() => onSelectImageModel?.(ckpt)}
                        className="py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--surface-hover)]/45 -mx-2 px-2 rounded-[var(--radius-control)] transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5 text-start">
                          <div className="flex items-center gap-2">
                            <span dir="ltr" className="font-mono text-[13.5px] font-medium text-[var(--text)] truncate" title={ckpt}>
                              {ckpt}
                            </span>
                            {isSelected && (
                              <span className="inline-flex items-center gap-1 text-[12px] text-[var(--accent)] font-medium">
                                <Check className="w-3.5 h-3.5" strokeWidth={1.8} />
                                {t("active")}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[12.5px] text-[var(--text-3)] tabular-nums">
                            <span>
                              {ckptProf.width} × {ckptProf.height}
                            </span>
                            <span>·</span>
                            <span className="capitalize">{ckptProf.aspectRatio}</span>
                            <span>·</span>
                            <span className="capitalize">{ckptProf.qualityPreset}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => onOpenModelProfile(ckpt)}
                            className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                            title={t("modelProfile")}
                            aria-label={t("modelProfile")}
                          >
                            <SlidersHorizontal className="w-4 h-4" strokeWidth={1.6} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectImageModel?.(ckpt)}
                            className={`ms-1 px-3 py-1.5 rounded-[var(--radius-control)] text-[12.5px] font-medium transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                                : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
                            }`}
                          >
                            {isSelected ? t("active") : t("select")}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-12 text-center space-y-1.5 border-t border-[var(--border-subtle-token)]">
                  <p className="font-serif-display text-[20px] font-medium text-[var(--text)]">
                    No checkpoints available
                  </p>
                  <p className="text-[13.5px] text-[var(--text-3)]">
                    {comfyServiceState !== "Running"
                      ? "Start ComfyUI above to discover installed checkpoints."
                      : "Place .safetensors files in ComfyUI/models/checkpoints/ and refresh."}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

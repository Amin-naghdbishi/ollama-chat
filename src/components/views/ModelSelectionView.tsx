import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  Search,
  Check,
  Info,
  RefreshCw,
  Star,
  SlidersHorizontal,
  PenLine,
  RotateCcw,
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
import { getDefaultPromptGuideForModel } from "../../services/workflowRegistry";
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
  const [promptEditorCkpt, setPromptEditorCkpt] = useState<string | null>(null);
  const [promptGuideDraft, setPromptGuideDraft] = useState("");
  const [negativeDraft, setNegativeDraft] = useState("");
  const [promptSavedNotice, setPromptSavedNotice] = useState(false);

  const openPromptEditor = (ckpt: string) => {
    const saved = Storage.getImageModelProfile(ckpt);
    const defaults = getDefaultImageModelProfile(ckpt);
    setPromptGuideDraft(saved?.promptGuide?.trim() || defaults.promptGuide || getDefaultPromptGuideForModel(ckpt));
    setNegativeDraft(saved?.negativePrompt ?? defaults.negativePrompt ?? "");
    setPromptSavedNotice(false);
    setPromptEditorCkpt(ckpt);
  };

  const handleSavePromptEditor = () => {
    if (!promptEditorCkpt) return;
    const base = Storage.getImageModelProfile(promptEditorCkpt) || getDefaultImageModelProfile(promptEditorCkpt);
    Storage.saveImageModelProfile(promptEditorCkpt, {
      ...base,
      promptGuide: promptGuideDraft.trim(),
      negativePrompt: negativeDraft.trim(),
    });
    setPromptSavedNotice(true);
    window.setTimeout(() => {
      setPromptSavedNotice(false);
      setPromptEditorCkpt(null);
    }, 550);
  };

  const handleResetPromptEditor = () => {
    if (!promptEditorCkpt) return;
    const defaults = getDefaultImageModelProfile(promptEditorCkpt);
    setPromptGuideDraft(defaults.promptGuide || getDefaultPromptGuideForModel(promptEditorCkpt));
    setNegativeDraft(defaults.negativePrompt || "");
  };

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
                            onClick={() => openPromptEditor(ckpt)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-control)] text-[12px] font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] border border-transparent hover:border-[var(--border-subtle-token)] transition-colors cursor-pointer"
                            title={settings.language === "fa" ? "ویرایش پرامپت راهنمای این مدل" : "Edit model LLM prompt guide"}
                            aria-label={settings.language === "fa" ? `پرامپت ${ckpt}` : `Prompt for ${ckpt}`}
                          >
                            <PenLine className="w-3.5 h-3.5" strokeWidth={1.6} />
                            <span>{settings.language === "fa" ? "پرامپت" : "Prompt"}</span>
                          </button>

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

      {/* Minimal Per-Model LLM Prompt Guide Editor (responsive + safe-area + no iOS zoom) */}
      {promptEditorCkpt && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
          onClick={() => setPromptEditorCkpt(null)}
        >
          <div
            className="glass-modal w-full sm:max-w-[640px] rounded-t-2xl sm:rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] shadow-xl overflow-hidden flex flex-col max-h-[90dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle-token)] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] font-semibold text-[var(--text)] flex items-center gap-2">
                  <PenLine className="w-4 h-4 text-[var(--accent)] shrink-0" strokeWidth={1.7} />
                  <span className="truncate">
                    {settings.language === "fa" ? "پرامپت راهنمای مدل (انگلیسی)" : "Model LLM Prompt Guide"}
                  </span>
                </h2>
                <p dir="ltr" className="text-[12px] font-mono text-[var(--text-3)] truncate mt-0.5 text-left">
                  {promptEditorCkpt}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPromptEditorCkpt(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" strokeWidth={1.7} />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1 min-h-0">
              <div className="space-y-1.5">
                <label className="block text-[13px] sm:text-[12.5px] font-medium text-[var(--text-2)]">
                  {settings.language === "fa"
                    ? "دستورالعمل انگلیسی برای هوش مصنوعی (مناسب مدل‌های کوچک 1B)"
                    : "English instructions sent to local LLM (1B-friendly)"}
                </label>
                <textarea
                  dir="ltr"
                  rows={7}
                  value={promptGuideDraft}
                  onChange={(e) => setPromptGuideDraft(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--accent)] outline-none font-mono text-[16px] sm:text-[12.5px] leading-relaxed text-[var(--text)] resize-y"
                  placeholder="Write concise English instructions for how the LLM should prompt this model..."
                />
                <p className="text-[12px] text-[var(--text-3)] leading-relaxed">
                  {settings.language === "fa"
                    ? "این متن دقیقاً در /aimage و دکمه «ساخت با LLM» پنجره تصویر استفاده می‌شود. تگ‌های اجباری مثل score_9 برای Pony به‌صورت خودکار توسط برنامه اضافه می‌شوند."
                    : "Used directly by /aimage and the Image Studio LLM button. Mandatory Pony score tags are enforced automatically by the app."}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] sm:text-[12.5px] font-medium text-[var(--text-2)]">
                  {settings.language === "fa"
                    ? "پرامپت منفی پیش‌فرض (انگلیسی، اختیاری)"
                    : "Default negative prompt (English, optional)"}
                </label>
                <textarea
                  dir="ltr"
                  rows={3}
                  value={negativeDraft}
                  onChange={(e) => setNegativeDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--accent)] outline-none font-mono text-[16px] sm:text-[12px] leading-relaxed text-[var(--text)] resize-y"
                  placeholder="Optional negative prompt..."
                />
              </div>
            </div>

            <div className="px-4 sm:px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[var(--border-subtle-token)] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResetPromptEditor}
                className="min-h-[42px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] text-[13px] sm:text-[12.5px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{settings.language === "fa" ? "بازگردانی پیش‌فرض" : "Reset"}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPromptEditorCkpt(null)}
                  className="min-h-[42px] sm:min-h-[34px] px-3.5 py-1.5 rounded-[var(--radius-control)] text-[13px] sm:text-[12.5px] text-[var(--text-2)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  {settings.language === "fa" ? "انصراف" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={handleSavePromptEditor}
                  className="min-h-[42px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-[var(--radius-control)] text-[13px] sm:text-[12.5px] font-medium bg-[var(--accent)] text-[var(--accent-ink)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {promptSavedNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5" strokeWidth={2} />
                      <span>{settings.language === "fa" ? "ذخیره شد" : "Saved"}</span>
                    </>
                  ) : (
                    <span>{settings.language === "fa" ? "ذخیره" : "Save"}</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

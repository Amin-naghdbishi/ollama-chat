import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  AppSettings,
  ChatMessage,
  ConnectionStatus,
  Conversation,
  ChatFolder,
  FileAttachment,
  OllamaModel,
  LiveGenerationMetrics,
  ModelProfileSettings,
  ImageModelProfile,
  AIActivityState,
  AIActivityPhase,
  AIProvider,
  ServicesStatusResponse,
  UnifiedModel,
} from "./types";
import { Storage, DEFAULT_SETTINGS } from "./lib/storage";
import { OllamaApi, detectModelCapabilities, getCachedModelMaxContext } from "./services/ollamaApi";
import { ProviderService } from "./services/providerService";
import { ComfyApi } from "./services/comfyApi";
import { detectImageIntent, synthesizeImagePrompt, synthesizeImageEditPrompt } from "./services/imagePromptService";
import { mediaService } from "./services/mediaService";
import { isRtlText } from "./lib/i18n";
import {
  resolveImageParameters,
  getDefaultImageModelProfile,
} from "./services/imageSettingsService";
import { FALLBACK_DEMO_MODELS } from "./lib/constants";
import {
  applyTier1Compaction,
  buildComposerContextMeter,
  buildContext,
  cancelCompaction,
  compactConversationIncremental,
  contextStore,
  estimateTextTokens,
  indexConversationEmbeddings,
  invalidateSummaryForMessages,
  recordModelTokenObservation,
  retrieveContextSnippets,
} from "./lib/context";
import {
  ContextSummaryData,
  ConversationContextOverrides,
  ConversationContextSettings,
} from "./lib/context/types";
import { ThemeEngine } from "./lib/themeEngine";
import {
  BackgroundStore,
  BackgroundSettings,
  DEFAULT_BACKGROUND_SETTINGS,
} from "./lib/backgroundStore";
import { detectCodeIntent, detectFileIntent } from "./lib/activityDetector";
import { GlassFilterSvg } from "./components/GlassFilterSvg";
import { Sidebar } from "./components/Sidebar";
import { Header } from "./components/Header";
import { ModelSpecsPanel } from "./components/ModelSpecsPanel";
import { ChatArea } from "./components/ChatArea";
import { ChatComposer } from "./components/ChatComposer";
import { ImageStudioDrawer, StudioMode } from "./components/ImageStudioDrawer";
import { EmptyState } from "./components/EmptyState";
import { QuickCommandPalette } from "./components/QuickCommandPalette";
import { DebugInspectorModal, DebugInfoState } from "./components/DebugInspectorModal";
import { SettingsView, SettingsTabId } from "./components/views/SettingsView";
import { ModelSelectionView } from "./components/views/ModelSelectionView";
import { ModelDetailsView } from "./components/views/ModelDetailsView";
import { ModelProfileView } from "./components/views/ModelProfileView";
import { TroubleshooterView } from "./components/views/TroubleshooterView";
import { ContextExplorerView } from "./components/views/ContextExplorerView";
import { ChatsView, ChatsFilterTab } from "./components/views/ChatsView";
import { ContextToolsModal } from "./components/ContextToolsModal";
import { AccountModal } from "./components/AccountModal";
import { AccountService, AccountUser, SyncedAccountData } from "./services/accountService";
import { MemoryService } from "./services/memoryService";

export type ActiveView =
  | { type: "chat" }
  | { type: "chats"; tab?: ChatsFilterTab }
  | { type: "settings"; tab?: SettingsTabId }
  | { type: "model-selection" }
  | { type: "model-details"; modelName: string }
  | { type: "model-profile"; modelName: string }
  | { type: "troubleshooter" }
  | { type: "context-explorer" };

export default function App() {
  // Application Settings
  const [settings, setSettings] = useState<AppSettings>(() => Storage.getSettings());

  // Apply Theme dynamically using ThemeEngine
  useEffect(() => {
    ThemeEngine.applyTheme(settings.theme || "dark");

    if (settings.theme === "system") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      const handleChange = () => ThemeEngine.applyTheme("system");
      mediaQuery.addEventListener("change", handleChange);
      return () => mediaQuery.removeEventListener("change", handleChange);
    }
  }, [settings.theme]);

  // Apply Language and Direction dynamically
  useEffect(() => {
    const isFa = settings.language === "fa";
    document.documentElement.dir = isFa ? "rtl" : "ltr";
    document.documentElement.lang = settings.language || "en";
    if (isFa) {
      document.body.classList.add("rtl-layout");
    } else {
      document.body.classList.remove("rtl-layout");
    }
  }, [settings.language]);

  // Background Image State (synchronous default wallpaper + async IndexedDB override)
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(() =>
    BackgroundStore.getInitialImageSync()
  );
  const [backgroundSettings, setBackgroundSettings] = useState<BackgroundSettings>(() =>
    BackgroundStore.getSettings()
  );

  useEffect(() => {
    let mounted = true;
    void BackgroundStore.loadImage().then((url) => {
      if (!mounted) return;
      setBackgroundImageUrl((prev) => (prev === url ? prev : url));
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-has-bg",
      backgroundImageUrl ? "true" : "false"
    );
  }, [backgroundImageUrl]);

  const handleChangeBackgroundSettings = useCallback((next: BackgroundSettings) => {
    setBackgroundSettings(next);
    BackgroundStore.saveSettings(next);
  }, []);

  const handleUploadBackgroundImage = useCallback(async (dataUrl: string) => {
    setBackgroundImageUrl(dataUrl);
    await BackgroundStore.saveImage(dataUrl);
    setBackgroundSettings((prev) => {
      const next = { ...prev, hasImage: true };
      BackgroundStore.saveSettings(next);
      return next;
    });
  }, []);

  const handleRemoveBackgroundImage = useCallback(async () => {
    setBackgroundImageUrl(null);
    await BackgroundStore.removeImage();
    setBackgroundSettings((prev) => {
      const next = { ...prev, hasImage: false };
      BackgroundStore.saveSettings(next);
      return next;
    });
  }, []);

  // Track Liquid Glass and Dark/Light live state (reacts immediately to live preview toggles as well as saved themes)
  const [isGlassActive, setIsGlassActive] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("liquid-glass")
      : false
  );
  const [isDarkActive, setIsDarkActive] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? !document.documentElement.classList.contains("light")
      : true
  );

  useEffect(() => {
    const sync = () => {
      setIsGlassActive(document.documentElement.classList.contains("liquid-glass"));
      setIsDarkActive(!document.documentElement.classList.contains("light"));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-glass"],
    });
    return () => observer.disconnect();
  }, [settings.theme]);

  // Connection & Models
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>({
    isConnected: false,
    endpoint: settings.endpoint,
    lastChecked: 0,
    isChecking: true,
  });
  const [models, setModels] = useState<OllamaModel[]>([]);
  const [unifiedModels, setUnifiedModels] = useState<UnifiedModel[]>([]);
  const [providers, setProviders] = useState<AIProvider[]>(() => ProviderService.getProviders());
  const [selectedModel, setSelectedModel] = useState<string | null>(() => Storage.getSelectedModel());
  const [isLoadingModels, setIsLoadingModels] = useState(false);

  // Image Generation Models & Service State
  const [selectedImageModel, setSelectedImageModel] = useState<string | null>(() => Storage.getSelectedImageModel());
  const [imageModels, setImageModels] = useState<string[]>([]);
  const [isLoadingImageModels, setIsLoadingImageModels] = useState(false);
  const [servicesStatus, setServicesStatus] = useState<ServicesStatusResponse>({
    ollama: { state: "Stopped", url: settings.endpoint, lastChecked: 0 },
    comfyui: { state: "Stopped", url: settings.comfyUiEndpoint || "http://127.0.0.1:8188", lastChecked: 0 },
  });
  const [isStartingOllama, setIsStartingOllama] = useState(false);
  const [isStartingComfy, setIsStartingComfy] = useState(false);

  // Conversations & Folders State
  const [conversations, setConversations] = useState<Conversation[]>(() => Storage.getConversations());
  const conversationsRef = useRef<Conversation[]>(conversations);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  // Initialize versioned IndexedDB context store, hydrate calibrations, and migrate legacy memories (idempotent)
  useEffect(() => {
    void (async () => {
      try {
        await contextStore.init();
        await contextStore.hydrateCalibrationCache();
        await contextStore.migrateLegacyLocalStorageMemories();
      } catch (err) {
        console.warn("Context store initialization fallback:", err);
      }
    })();
  }, []);

  const [liveSummaryHistory, setLiveSummaryHistory] = useState<ContextSummaryData[]>([]);
  const [liveOverrides, setLiveOverrides] = useState<ConversationContextOverrides | null>(null);
  const [isCompactingLive, setIsCompactingLive] = useState(false);
  const [contextRevision, setContextRevision] = useState(0);

  const bumpContextRevision = useCallback(() => {
    setContextRevision((r) => r + 1);
  }, []);

  const [folders, setFolders] = useState<ChatFolder[]>(() => Storage.getFolders());
  const [activeConversationId, setActiveConversationId] = useState<string | null>(() => Storage.getActiveConversationId());
  const [drafts, setDrafts] = useState<Record<string, string>>(() => Storage.getDrafts());

  const handleDraftChange = useCallback((newDraft: string) => {
    const key = activeConversationId || "new";
    setDrafts((prev) => {
      const updated = { ...prev };
      if (newDraft && newDraft.trim()) {
        updated[key] = newDraft;
      } else {
        delete updated[key];
      }
      Storage.saveDrafts(updated);
      return updated;
    });
  }, [activeConversationId]);

  // Streaming & Generation State
  const [isGenerating, setIsGenerating] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [aiActivityState, setAiActivityState] = useState<AIActivityState>({
    phase: "idle",
    timestamp: Date.now(),
  });
  const [liveMetrics, setLiveMetrics] = useState<LiveGenerationMetrics>({ isGenerating: false });
  const [isModelSpecsOpen, setIsModelSpecsOpen] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // UI Navigation & Views
  const [activeView, setActiveView] = useState<ActiveView>({ type: "chat" });
  const [viewHistory, setViewHistory] = useState<ActiveView[]>([]);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const previousSidebarStateBeforeSettings = useRef<boolean | null>(null);

  // Dynamic mobile viewport height tracking (pins composer immediately above virtual keyboard)
  useEffect(() => {
    const updateViewportHeight = () => {
      const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      document.documentElement.style.setProperty("--app-height", `${vh}px`);
    };

    updateViewportHeight();

    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", updateViewportHeight);
      window.visualViewport.addEventListener("scroll", updateViewportHeight);
    } else {
      window.addEventListener("resize", updateViewportHeight);
    }

    return () => {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", updateViewportHeight);
        window.visualViewport.removeEventListener("scroll", updateViewportHeight);
      } else {
        window.removeEventListener("resize", updateViewportHeight);
      }
    };
  }, []);

  const handleOpenMobileSidebar = useCallback(() => {
    // Opening sidebar dismisses mobile keyboard & blurs input
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsMobileSidebarOpen(true);
  }, []);

  const handleCloseMobileSidebar = useCallback(() => {
    setIsMobileSidebarOpen(false);
  }, []);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [studioMode, setStudioMode] = useState<StudioMode>("closed");
  const cycleStudioMode = useCallback(() => {
    setStudioMode((prev) => (prev === "closed" ? "half" : prev === "half" ? "full" : "closed"));
  }, []);
  const [currentUser, setCurrentUser] = useState<AccountUser | null>(null);
  const [isSyncingAccount, setIsSyncingAccount] = useState(false);
  const [lastAccountSyncAt, setLastAccountSyncAt] = useState<number | null>(null);
  const skipNextAutoSyncRef = useRef(false);
  const [lastDebugInfo, setLastDebugInfo] = useState<DebugInfoState | null>(null);
  const [contextToolModalState, setContextToolModalState] = useState<{
    isOpen: boolean;
    mode: "search_memories" | "search_conversations" | "search_context";
    initialQuery?: string;
  }>({
    isOpen: false,
    mode: "search_memories",
  });

  const handleInsertContextText = useCallback(
    (textToInsert: string) => {
      const key = activeConversationId || "new";
      setDrafts((prev) => {
        const currentDraft = prev[key] || "";
        const updatedDraft = currentDraft ? `${currentDraft}\n\n${textToInsert}` : textToInsert;
        const updated = { ...prev, [key]: updatedDraft };
        Storage.saveDrafts(updated);
        return updated;
      });
    },
    [activeConversationId]
  );

  const navigateToView = useCallback((view: ActiveView) => {
    setViewHistory((prev) => [...prev, activeView]);
    if (view.type === "settings") {
      if (!isSidebarCollapsed) {
        previousSidebarStateBeforeSettings.current = false; // was expanded
        setIsSidebarCollapsed(true);
      } else {
        previousSidebarStateBeforeSettings.current = null; // was already collapsed
      }
    }
    setActiveView(view);
  }, [activeView, isSidebarCollapsed]);

  const handleBack = useCallback(() => {
    if (activeView.type === "settings" && previousSidebarStateBeforeSettings.current === false) {
      setIsSidebarCollapsed(false);
      previousSidebarStateBeforeSettings.current = null;
    }
    if (viewHistory.length > 0) {
      const prev = viewHistory[viewHistory.length - 1];
      setViewHistory((old) => old.slice(0, -1));
      setActiveView(prev);
    } else {
      setActiveView({ type: "chat" });
    }
  }, [activeView.type, viewHistory]);

  const handleSelectConversation = useCallback((id: string) => {
    if (activeView.type === "settings" && previousSidebarStateBeforeSettings.current === false) {
      setIsSidebarCollapsed(false);
      previousSidebarStateBeforeSettings.current = null;
    }
    setActiveConversationId(id);
    setIsMobileSidebarOpen(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveView({ type: "chat" });
    setViewHistory([]);
  }, [activeView.type]);

  const handleSaveModelProfile = useCallback((modelName: string, profile: ModelProfileSettings) => {
    Storage.saveModelProfile(modelName, profile);
    if (modelName === selectedModel) {
      setSettings((prev) => ({
        ...prev,
        temperature: profile.temperature ?? prev.temperature,
        topP: profile.topP ?? prev.topP,
        numCtx: profile.numCtx ?? prev.numCtx,
        enableThinking: profile.enableThinking ?? prev.enableThinking,
        thinkingMode: profile.thinkingMode ?? prev.thinkingMode,
        modelSystemPrompts: {
          ...prev.modelSystemPrompts,
          [modelName]: profile.systemPrompt ?? "",
        },
      }));
    } else {
      setSettings((prev) => ({
        ...prev,
        modelSystemPrompts: {
          ...prev.modelSystemPrompts,
          [modelName]: profile.systemPrompt ?? "",
        },
      }));
    }
  }, [selectedModel]);

  const handleSaveImageModelProfile = useCallback((modelName: string, profile: ImageModelProfile) => {
    Storage.saveImageModelProfile(modelName, profile);
  }, []);

  // Save state helpers
  useEffect(() => {
    Storage.saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (isGenerating) {
      const timer = window.setTimeout(() => {
        Storage.saveConversations(conversations);
      }, 1500);
      return () => window.clearTimeout(timer);
    }
    Storage.saveConversations(conversations);
  }, [conversations, isGenerating]);

  useEffect(() => {
    Storage.saveFolders(folders);
  }, [folders]);

  useEffect(() => {
    Storage.saveActiveConversationId(activeConversationId);
  }, [activeConversationId]);

  const selectedModelRef = useRef(selectedModel);
  useEffect(() => {
    selectedModelRef.current = selectedModel;
    if (selectedModel) {
      Storage.saveSelectedModel(selectedModel);
    }
  }, [selectedModel]);

  useEffect(() => {
    Storage.saveSelectedImageModel(selectedImageModel);
  }, [selectedImageModel]);

  const handleSelectImageModel = (modelName: string) => {
    setSelectedImageModel(modelName);
    Storage.saveSelectedImageModel(modelName);
  };

  // Per-Model Profile Handler
  const handleSelectModel = (modelName: string) => {
    // Save current profile
    if (selectedModel) {
      Storage.saveModelProfile(selectedModel, {
        temperature: settings.temperature,
        topP: settings.topP,
        numCtx: settings.numCtx,
        enableThinking: settings.enableThinking,
        systemPrompt: settings.modelSystemPrompts[selectedModel] || "",
      });
    }

    setSelectedModel(modelName);

    if (activeConversationId) {
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConversationId ? { ...c, modelId: modelName } : c))
      );
    }

    // Restore saved model profile if present
    const profile = Storage.getModelProfile(modelName);
    if (profile) {
      setSettings((prev) => ({
        ...prev,
        temperature: profile.temperature ?? prev.temperature,
        topP: profile.topP ?? prev.topP,
        numCtx: profile.numCtx ?? prev.numCtx,
        enableThinking: profile.enableThinking ?? prev.enableThinking,
        modelSystemPrompts: {
          ...prev.modelSystemPrompts,
          [modelName]: profile.systemPrompt ?? prev.modelSystemPrompts[modelName] ?? "",
        },
      }));
    }
  };
  const checkHealthAndModels = useCallback(async () => {
    const currentSelectedModel = selectedModelRef.current;
    setConnectionStatus((prev) => ({ ...prev, isChecking: true }));
    const health = await OllamaApi.checkHealth(settings);
    setConnectionStatus(health);

    setIsLoadingModels(true);
    try {
      const unifiedList = await ProviderService.fetchAllModels(settings);
      setProviders(ProviderService.getProviders());
      if (unifiedList && unifiedList.length > 0) {
        setUnifiedModels(unifiedList);
        const convertedModels: OllamaModel[] = unifiedList.map((um) => ({
          name: um.rawId,
          model: um.rawId,
          modified_at: um.modifiedAt || new Date().toISOString(),
          size: um.sizeBytes || 0,
          digest: um.digest || "",
          details: {
            family: um.family,
            families: um.families,
            parameter_size: um.parameterSize,
            quantization_level: um.quantization,
          },
          providerId: um.providerId,
          providerName: um.providerName,
          providerType: um.providerType,
        }));
        setModels(convertedModels);
        const exists = convertedModels.some(
          (m) => m.name === currentSelectedModel || m.model === currentSelectedModel
        );
        if (!exists && convertedModels.length > 0) {
          setSelectedModel(convertedModels[0].name);
        }
      } else {
        setModels((prev) => (prev.length > 0 ? prev : FALLBACK_DEMO_MODELS));
        if (!currentSelectedModel && FALLBACK_DEMO_MODELS.length > 0) {
          setSelectedModel(FALLBACK_DEMO_MODELS[0].name);
        }
      }
    } catch (err: any) {
      console.warn("Notice fetching models:", err.message);
      setModels((prev) => (prev.length > 0 ? prev : FALLBACK_DEMO_MODELS));
      if (!currentSelectedModel && FALLBACK_DEMO_MODELS.length > 0) {
        setSelectedModel(FALLBACK_DEMO_MODELS[0].name);
      }
    } finally {
      setIsLoadingModels(false);
    }
  }, [settings]);

  const checkServicesAndImageModels = useCallback(async () => {
    try {
      const status = await ComfyApi.getServicesStatus(settings.endpoint, settings.comfyUiEndpoint);
      setServicesStatus(status);
    } catch (e) {
      console.warn("Failed to get services status:", e);
    }

    setIsLoadingImageModels(true);
    try {
      const ckpts = await ComfyApi.fetchCheckpoints(settings.comfyUiEndpoint);
      setImageModels(ckpts);
      if (ckpts.length > 0) {
        setSelectedImageModel((prev) => {
          if (!prev || !ckpts.includes(prev)) {
            Storage.saveSelectedImageModel(ckpts[0]);
            return ckpts[0];
          }
          return prev;
        });
      }
    } catch (e) {
      console.warn("Failed to fetch ComfyUI checkpoints:", e);
    } finally {
      setIsLoadingImageModels(false);
    }
  }, [settings.endpoint, settings.comfyUiEndpoint]);

  const handleStartOllama = async () => {
    setIsStartingOllama(true);
    try {
      await ComfyApi.startService("ollama");
      await checkHealthAndModels();
      await checkServicesAndImageModels();
    } catch (e: any) {
      console.error("Start Ollama error:", e);
    } finally {
      setIsStartingOllama(false);
    }
  };

  const handleStopOllama = async () => {
    try {
      await ComfyApi.stopService("ollama");
      await checkHealthAndModels();
      await checkServicesAndImageModels();
    } catch (e: any) {
      console.error("Stop Ollama error:", e);
    }
  };

  const handleStartComfy = async () => {
    setIsStartingComfy(true);
    try {
      await ComfyApi.startService("comfyui");
      await checkServicesAndImageModels();
    } catch (e: any) {
      console.error("Start ComfyUI error:", e);
    } finally {
      setIsStartingComfy(false);
    }
  };

  const handleStopComfy = async () => {
    try {
      await ComfyApi.stopService("comfyui");
      await checkServicesAndImageModels();
    } catch (e: any) {
      console.error("Stop ComfyUI error:", e);
    }
  };

  useEffect(() => {
    checkServicesAndImageModels();
    const interval = setInterval(checkServicesAndImageModels, 5000);
    return () => clearInterval(interval);
  }, [checkServicesAndImageModels]);

  useEffect(() => {
    checkHealthAndModels();
  }, [checkHealthAndModels]);

  // Periodic Background Auto-Reconnection Polling
  useEffect(() => {
    // Poll every 3 seconds if disconnected (to reconnect fast), or every 30 seconds if connected
    const pollInterval = connectionStatus.isConnected ? 30000 : 3000;
    const interval = setInterval(() => {
      if (!isGenerating) {
        checkHealthAndModels();
      }
    }, pollInterval);

    return () => clearInterval(interval);
  }, [connectionStatus.isConnected, isGenerating, checkHealthAndModels]);

  // Re-check on window focus (e.g. user returns to browser after starting 'ollama serve')
  useEffect(() => {
    const handleFocus = () => {
      if (!isGenerating) {
        checkHealthAndModels();
      }
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleFocus);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleFocus);
    };
  }, [isGenerating, checkHealthAndModels]);

  // Active Conversation Helper
  const activeConversation = conversations.find((c) => c.id === activeConversationId) || null;

  // Keep live summary history & overrides synced with contextStore for the active conversation
  useEffect(() => {
    if (!activeConversationId) {
      setLiveSummaryHistory([]);
      setLiveOverrides(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [hist, ov] = await Promise.all([
          contextStore.getSummaryHistory(activeConversationId),
          contextStore.getOverrides(activeConversationId),
        ]);
        if (!cancelled) {
          setLiveSummaryHistory(hist);
          setLiveOverrides(ov);
        }
      } catch {
        // Ignore transient store errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeConversationId, contextRevision]);

  const activeLiveSummary = useMemo(
    () => liveSummaryHistory.find((s) => !s.invalidated) || null,
    [liveSummaryHistory]
  );

  // Single source of truth for composer meter, ContextExplorerView, and ContextToolsModal
  const liveBuildResult = useMemo(() => {
    if (!activeConversation) return null;
    const modelForView = selectedModel || activeConversation.modelId || "ollama";
    const rawModel = modelForView.includes("::") ? modelForView.split("::").slice(1).join("::") : modelForView;
    const preserve =
      activeConversation.contextSettings?.preserveRecentUserTurns ??
      settings.contextPreserveRecentTurns ??
      4;
    const tier1 = applyTier1Compaction(activeConversation.messages, { preserveRecentUserTurns: preserve });
    return buildContext(
      {
        id: activeConversation.id,
        title: activeConversation.title,
        systemPrompt: activeConversation.systemPrompt,
        messages: tier1.messages,
        contextSettings: activeConversation.contextSettings,
      },
      null,
      modelForView,
      settings,
      {
        modelMaxCtx: getCachedModelMaxContext(rawModel),
        summary: activeLiveSummary,
        pinnedMessageIds: liveOverrides?.pinnedMessageIds,
        excludedMessageIds: liveOverrides?.excludedMessageIds,
        pinnedNotes: liveOverrides?.pinnedNotes,
      }
    );
  }, [activeConversation, selectedModel, settings, activeLiveSummary, liveOverrides]);

  const composerContextMeter = useMemo(
    () => buildComposerContextMeter(liveBuildResult?.report),
    [liveBuildResult]
  );

  const handleTogglePinMessage = useCallback(
    async (messageId: string) => {
      if (!activeConversationId) return;
      const current = await contextStore.getOverrides(activeConversationId);
      const exists = current.pinnedMessageIds.includes(messageId);
      const nextPins = exists
        ? current.pinnedMessageIds.filter((id) => id !== messageId)
        : [...current.pinnedMessageIds, messageId];
      const next: ConversationContextOverrides = {
        ...current,
        pinnedMessageIds: nextPins,
        excludedMessageIds: exists ? current.excludedMessageIds : current.excludedMessageIds.filter((id) => id !== messageId),
        updatedAt: Date.now(),
      };
      await contextStore.saveOverrides(next);
      setLiveOverrides(next);
      bumpContextRevision();
    },
    [activeConversationId, bumpContextRevision]
  );

  const handleToggleExcludeMessage = useCallback(
    async (messageId: string) => {
      if (!activeConversationId) return;
      const current = await contextStore.getOverrides(activeConversationId);
      const exists = current.excludedMessageIds.includes(messageId);
      const nextExcl = exists
        ? current.excludedMessageIds.filter((id) => id !== messageId)
        : [...current.excludedMessageIds, messageId];
      const next: ConversationContextOverrides = {
        ...current,
        excludedMessageIds: nextExcl,
        pinnedMessageIds: exists ? current.pinnedMessageIds : current.pinnedMessageIds.filter((id) => id !== messageId),
        updatedAt: Date.now(),
      };
      await contextStore.saveOverrides(next);
      setLiveOverrides(next);
      bumpContextRevision();
    },
    [activeConversationId, bumpContextRevision]
  );

  const handleJumpToMessage = useCallback((messageId: string) => {
    setActiveView({ type: "chat" });
    setTimeout(() => {
      const el = document.getElementById(`message-${messageId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  }, []);

  const handleSaveSummaryEdit = useCallback(
    async (updated: ContextSummaryData) => {
      await contextStore.saveSummary(updated);
      bumpContextRevision();
    },
    [bumpContextRevision]
  );

  const handleRestoreSummaryVersion = useCallback(
    async (summaryId: string) => {
      const target = liveSummaryHistory.find((s) => s.id === summaryId);
      if (!target) return;
      const nextVersion = (liveSummaryHistory[0]?.version || 0) + 1;
      await contextStore.saveSummary({
        ...target,
        id: `sum-${target.conversationId}-v${nextVersion}-restore`,
        version: nextVersion,
        previousVersion: activeLiveSummary?.version,
        invalidated: false,
        invalidatedReason: undefined,
        updatedAt: Date.now(),
      });
      bumpContextRevision();
    },
    [liveSummaryHistory, activeLiveSummary, bumpContextRevision]
  );

  const handleCompactNow = useCallback(async () => {
    if (!activeConversation) return;
    setIsCompactingLive(true);
    try {
      const modelToUse = selectedModel || activeConversation.modelId || "ollama";
      const summarizerModelId = activeConversation.contextSettings?.summarizerModel || modelToUse;
      await compactConversationIncremental({
        conversation: {
          id: activeConversation.id,
          messages: activeConversation.messages.filter((m) => !m.isStreaming),
          contextSettings: activeConversation.contextSettings,
        },
        settings,
        activeModel: modelToUse,
        summarizerModel: summarizerModelId,
        summarizerNumCtx: liveBuildResult?.report.budget.numCtx || settings.numCtx || 4096,
        preserveRecentUserTurns:
          activeConversation.contextSettings?.preserveRecentUserTurns ??
          settings.contextPreserveRecentTurns ??
          4,
        previousSummary: activeLiveSummary,
      });
      bumpContextRevision();
    } finally {
      setIsCompactingLive(false);
    }
  }, [activeConversation, selectedModel, settings, liveBuildResult, activeLiveSummary, bumpContextRevision]);

  const handleCancelCompaction = useCallback(() => {
    if (!activeConversationId) return;
    cancelCompaction(activeConversationId);
    setIsCompactingLive(false);
  }, [activeConversationId]);

  const handleSaveConversationContextSettings = useCallback(
    (next: ConversationContextSettings) => {
      if (!activeConversationId) return;
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConversationId ? { ...c, contextSettings: next } : c))
      );
      bumpContextRevision();
    },
    [activeConversationId, bumpContextRevision]
  );

  const handleNewChatWithSummary = useCallback(
    async (summary: ContextSummaryData) => {
      const newId = `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const modelId = selectedModel || activeConversation?.modelId || "ollama";
      const newConv: Conversation = {
        id: newId,
        title: `${activeConversation?.title || "Chat"} (Summary)`,
        modelId,
        systemPrompt: activeConversation?.systemPrompt,
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        contextSettings: activeConversation?.contextSettings,
      };
      const seededSummary: ContextSummaryData = {
        ...summary,
        id: `sum-${newId}-v1`,
        conversationId: newId,
        version: 1,
        previousVersion: undefined,
        invalidated: false,
        coveredMessageIds: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await contextStore.saveSummary(seededSummary);
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(newId);
      Storage.saveActiveConversationId(newId);
      setActiveView({ type: "chat" });
      bumpContextRevision();
    },
    [selectedModel, activeConversation, bumpContextRevision]
  );

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd/Ctrl + N -> New Chat
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        handleNewConversation();
      }
      // Cmd/Ctrl + Shift + S -> Toggle Sidebar
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        setIsSidebarCollapsed((prev) => !prev);
      }
      // Cmd/Ctrl + K -> Quick Palette
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedModel]);

  // Create New Conversation
  const handleNewConversation = () => {
    if (activeView.type === "settings" && previousSidebarStateBeforeSettings.current === false) {
      setIsSidebarCollapsed(false);
      previousSidebarStateBeforeSettings.current = null;
    }
    setIsMobileSidebarOpen(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const newConv: Conversation = {
      id: Math.random().toString(36).substring(2, 9),
      title: settings.language === "fa" ? "چت جدید" : "New Chat",
      modelId: selectedModel || "ollama",
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    setConversations((prev) => [newConv, ...prev]);
    setActiveConversationId(newConv.id);
    setActiveView({ type: "chat" });
    setViewHistory([]);
  };

  // Delete Conversation
  const handleDeleteConversation = (id: string) => {
    Storage.deleteDraft(id);
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (activeConversationId === id) {
        setActiveConversationId(remaining.length > 0 ? remaining[0].id : null);
      }
      return remaining;
    });
  };

  // Rename Conversation
  const handleRenameConversation = (id: string, newTitle: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: newTitle, updatedAt: Date.now() } : c))
    );
  };

  // Toggle Pin Conversation
  const handleTogglePinConversation = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isPinned: !c.isPinned } : c))
    );
  };

  // Toggle Favorite Conversation
  const handleToggleFavoriteConversation = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isFavorite: !c.isFavorite } : c))
    );
  };

  // Toggle Archive Conversation
  const handleToggleArchiveConversation = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isArchived: !c.isArchived } : c))
    );
  };

  // Duplicate Conversation
  const handleDuplicateConversation = (id: string) => {
    const target = conversations.find((c) => c.id === id);
    if (!target) return;
    const dup: Conversation = {
      ...target,
      id: Math.random().toString(36).substring(2, 9),
      title: `${target.title} (Copy)`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setConversations((prev) => [dup, ...prev]);
    setActiveConversationId(dup.id);
  };

  // Folder Handlers
  const handleCreateFolder = (name: string) => {
    const newFolder: ChatFolder = {
      id: Math.random().toString(36).substring(2, 9),
      name: name.trim() || "New Folder",
      createdAt: Date.now(),
      isCollapsed: false,
    };
    setFolders((prev) => [...prev, newFolder]);
  };

  const handleRenameFolder = (folderId: string, newName: string) => {
    if (!newName.trim()) return;
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, name: newName.trim() } : f))
    );
  };

  const handleDeleteFolder = (folderId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.folderId === folderId ? { ...c, folderId: undefined } : c))
    );
    setFolders((prev) => prev.filter((f) => f.id !== folderId));
  };

  const handleToggleFolderCollapse = (folderId: string) => {
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, isCollapsed: !f.isCollapsed } : f))
    );
  };

  const handleMoveConversationToFolder = (conversationId: string, folderId?: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, folderId } : c))
    );
  };

  // Export Conversation
  const handleExportConversation = (id: string, format: "json" | "md") => {
    const conv = conversations.find((c) => c.id === id);
    if (!conv) return;

    let content = "";
    let filename = `${conv.title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}.${format}`;

    if (format === "json") {
      content = JSON.stringify(conv, null, 2);
    } else {
      content = `# ${conv.title}\n*Model: ${conv.modelId} | Exported: ${new Date().toLocaleString()}*\n\n---\n\n`;
      conv.messages.forEach((msg) => {
        const roleName = msg.role === "user" ? "User" : "Assistant";
        content += `### ${roleName}\n\n${msg.content}\n\n`;
      });
    }

    const blob = new Blob([content], {
      type: format === "json" ? "application/json" : "text/markdown",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Core Streaming Execution Function
  const executeChatRequest = async (
    conversationId: string,
    historyMessages: ChatMessage[],
    assistantMessageId: string,
    modelToUse: string
  ) => {
    setIsGenerating(true);
    setGlobalError(null);

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const startTime = Date.now();
    let assistantText = "";
    let thinkingText = "";
    let chunkRafId: number | null = null;
    let chunkTimerId: number | null = null;
    let lastFlushAt = 0;
    let lastActivityPhase: AIActivityPhase | null = null;
    let lastChunkActivity: AIActivityState | null = null;

    const flushStreamChunk = () => {
      chunkRafId = null;
      chunkTimerId = null;
      lastFlushAt = Date.now();
      const thinkingDuration = thinkingText ? Date.now() - startTime : undefined;
      const elapsed = Date.now() - startTime;
      const approxTokens = estimateTextTokens(assistantText + thinkingText);
      const tokPerSec = elapsed > 0 ? approxTokens / (elapsed / 1000) : 0;

      const currentActivityState: AIActivityState = lastChunkActivity || {
        phase: "generating",
        timestamp: startTime,
      };
      if (lastActivityPhase !== currentActivityState.phase) {
        lastActivityPhase = currentActivityState.phase;
        setAiActivityState(currentActivityState);
      }

      setLiveMetrics((prev) => ({
        ...prev,
        isGenerating: true,
        generatedTokens: approxTokens,
        tokensPerSec: Math.round(tokPerSec * 10) / 10,
        elapsedMs: elapsed,
        activityState: currentActivityState,
      }));

      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            messages: conv.messages.map((m) => {
              if (m.id !== assistantMessageId) return m;
              return {
                ...m,
                content: assistantText,
                thinkingContent: thinkingText || m.thinkingContent,
                thinkingTimeMs: thinkingDuration,
                isStreaming: true,
                activityState: currentActivityState,
              };
            }),
          };
        })
      );
    };

    // Determine initial activity phase based on real user input context
    const latestUserMsg = historyMessages[historyMessages.length - 1];
    const fileInfo = detectFileIntent(latestUserMsg?.attachments);
    const isCode = detectCodeIntent(latestUserMsg?.content || "", latestUserMsg?.attachments);

    let initialPhase: AIActivityPhase = "generating";
    if (fileInfo.hasImages) {
      initialPhase = "analyzing_image";
    } else if (fileInfo.hasFiles) {
      initialPhase = fileInfo.isCodeFile ? "analyzing_file" : "reading_file";
    } else if (isCode) {
      initialPhase = "analyzing_code";
    } else {
      initialPhase = "analyzing";
    }

    const initialActivityState: AIActivityState = {
      phase: initialPhase,
      timestamp: Date.now(),
    };
    setAiActivityState(initialActivityState);

    // Look up the authoritative target conversation by ID (avoids stale closure on new chats)
    const targetConv = conversationsRef.current.find((c) => c.id === conversationId) || null;
    const rawModelName = modelToUse.includes("::") ? modelToUse.split("::").slice(1).join("::") : modelToUse;

    // Fetch/cache model max context from /api/show if not yet known (best effort)
    let modelMaxCtx = getCachedModelMaxContext(rawModelName);
    if (!modelMaxCtx && !modelToUse.includes("::") && connectionStatus.isConnected) {
      try {
        await OllamaApi.fetchModelInfo(settings, rawModelName);
        modelMaxCtx = getCachedModelMaxContext(rawModelName);
      } catch {
        // Proceed with configured settings.numCtx
      }
    }

    const latestMessage = historyMessages.length > 0 ? historyMessages[historyMessages.length - 1] : null;
    const priorMessages = historyMessages.length > 0 ? historyMessages.slice(0, -1) : [];

    // Load persisted active rolling summary & overrides from IndexedDB store
    const [storedSummary, storedOverrides] = await Promise.all([
      contextStore.getActiveSummary(conversationId).catch(() => null),
      contextStore.getOverrides(conversationId).catch(() => null),
    ]);
    let activeSummary = storedSummary;

    const preserveRecentTurns =
      targetConv?.contextSettings?.preserveRecentUserTurns ??
      settings.contextPreserveRecentTurns ??
      4;

    // Resolve optional OpenAI-compatible endpoint for Tier 2 compaction
    const resolveSummarizerEndpoint = (targetModelId: string) => {
      if (!targetModelId.includes("::")) return undefined;
      const [providerId, ...rest] = targetModelId.split("::");
      const provider = ProviderService.getProviderById(providerId);
      if (!provider || provider.type === "ollama") return undefined;
      const cleanBase = (provider.endpoint || "").trim().replace(/\/$/, "");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (provider.apiKey) {
        headers["Authorization"] = provider.apiKey.startsWith("Bearer ")
          ? provider.apiKey
          : `Bearer ${provider.apiKey}`;
      }
      if (provider.organizationId) {
        headers["OpenAI-Organization"] = provider.organizationId;
      }
      const useProxy = provider.connectionMode !== "direct";
      const targetUrl = `${cleanBase}/chat/completions`;
      return {
        url: useProxy ? "/api/provider-proxy" : targetUrl,
        headers: useProxy
          ? {
              ...headers,
              "x-target-url": targetUrl,
              ...(provider.apiKey ? { "x-target-api-key": provider.apiKey } : {}),
              ...(provider.organizationId ? { "x-target-org-id": provider.organizationId } : {}),
            }
          : headers,
        rawModel: rest.join("::"),
      };
    };

    // Apply Tier 1 (no model call) on a copy of older history without mutating saved messages
    const tier1 = applyTier1Compaction(priorMessages, {
      preserveRecentUserTurns: preserveRecentTurns,
    });

    const convForPlanning = {
      id: conversationId,
      title: targetConv?.title || "Active Chat",
      systemPrompt: targetConv?.systemPrompt,
      messages: tier1.messages,
      contextSettings: targetConv?.contextSettings,
    };

    // Retrieve relevant snippets (semantic via Ollama /api/embed if configured, keyword fallback otherwise).
    // Cross-conversation recall is strictly OFF by default.
    const recentExcludeCount = Math.min(priorMessages.length, Math.max(0, preserveRecentTurns) * 2);
    const excludeMessageIds = [
      ...priorMessages.slice(-recentExcludeCount).map((m) => m.id),
      ...(latestMessage ? [latestMessage.id] : []),
    ];
    let retrievedSnippets: Awaited<ReturnType<typeof retrieveContextSnippets>>["snippets"] = [];
    if (latestMessage?.content?.trim()) {
      try {
        const retrieval = await retrieveContextSnippets({
          query: latestMessage.content,
          conversation: {
            id: conversationId,
            title: targetConv?.title || "Active Chat",
            messages: priorMessages,
          },
          allConversations: conversationsRef.current.map((c) => ({
            id: c.id,
            title: c.title,
            messages: c.id === conversationId ? priorMessages : c.messages,
          })),
          settings,
          embeddingModel: targetConv?.contextSettings?.embeddingModel,
          crossConversationRecall: Boolean(targetConv?.contextSettings?.crossConversationRecall),
          excludeMessageIds,
          signal: abortController.signal,
        });
        retrievedSnippets = retrieval.snippets;
      } catch {
        retrievedSnippets = [];
      }
    }

    const runBuildContext = (preserveRecentUserTurns?: number, summaryOverride = activeSummary) =>
      buildContext(convForPlanning, latestMessage, modelToUse, settings, {
        modelMaxCtx,
        preserveRecentUserTurns,
        summary: summaryOverride,
        retrievedSnippets,
        pinnedMessageIds: storedOverrides?.pinnedMessageIds,
        excludedMessageIds: storedOverrides?.excludedMessageIds,
        pinnedNotes: storedOverrides?.pinnedNotes,
      });

    let built = runBuildContext();

    // Lock numCtx per conversation once established so subsequent turns avoid unnecessary reloads
    if (targetConv && !targetConv.contextSettings?.numCtx) {
      const lockedNumCtx = built.report.budget.numCtx;
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                contextSettings: {
                  ...(c.contextSettings || {}),
                  numCtx: lockedNumCtx,
                },
              }
            : c
        )
      );
    }

    // Refuse silently truncating a single message larger than the entire input budget
    if (built.report.isBlockedOverflow) {
      const overflowMsg =
        built.report.overflowMessageFa && settings.language === "fa"
          ? built.report.overflowMessageFa
          : built.report.overflowMessage ||
            built.report.overflowMessageFa ||
            "این پیام از بودجه ورودی مدل بزرگ‌تر است.";
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          return {
            ...conv,
            messages: conv.messages.map((m) =>
              m.id === assistantMessageId
                ? {
                    ...m,
                    content: "",
                    isError: true,
                    errorMessage: overflowMsg,
                    isStreaming: false,
                  }
                : m
            ),
          };
        })
      );
      setIsGenerating(false);
      abortControllerRef.current = null;
      return;
    }

    const currentModelObj = models.find(
      (m) => m.name === modelToUse || m.model === modelToUse || m.name === rawModelName
    );
    const dispatchModelId =
      modelToUse.includes("::")
        ? modelToUse
        : currentModelObj?.providerId
        ? `${currentModelObj.providerId}::${rawModelName}`
        : modelToUse;
    const capabilities = detectModelCapabilities(rawModelName, null, currentModelObj);

    const dispatchWithPlan = async (plan: typeof built) => {
      const estimatedPromptTokens = plan.report.usedTokens;
      const isPruned = plan.chatMessages.length < historyMessages.length;

      setLiveMetrics({
        isGenerating: true,
        modelName: modelToUse,
        parameterSize: currentModelObj?.details?.parameter_size,
        quantization: currentModelObj?.details?.quantization_level,
        contextWindow: plan.report.budget.numCtx,
        promptTokens: estimatedPromptTokens,
        generatedTokens: 0,
        tokensPerSec: 0,
        elapsedMs: 0,
        activityState: initialActivityState,
      });

      await ProviderService.sendChatStream({
        settings,
        modelId: dispatchModelId,
        messages: plan.chatMessages,
        systemPrompt: plan.effectiveSystemPrompt || undefined,
        numCtx: plan.report.budget.numCtx,
        numPredict: plan.report.budget.outputReserve,
        ollamaVersion: connectionStatus.version,
        skipSystemPromptResolution: true,
        signal: abortController.signal,
        onDebugInfo: (debug) => {
          const lastUserMsg = historyMessages[historyMessages.length - 1];
          setLastDebugInfo({
            ...debug,
            estimatedTokens: estimatedPromptTokens,
            totalOriginalMessages: historyMessages.length,
            includedMessagesCount: plan.chatMessages.length,
            isPruned,
            supportsThinking: capabilities.supportsThinking,
            supportsVision: capabilities.supportsVision,
            retrievedMemoriesCount: plan.report.retrievedCount,
            tokensSavedByCompression: 0,
            wasCompressed: plan.report.hasSummary,
            contextReport: plan.report,
            attachmentsCount: {
              images: (lastUserMsg?.attachments || []).filter((a) => a.isImage).length,
              files: (lastUserMsg?.attachments || []).filter((a) => !a.isImage).length,
            },
          });
        },
        onStats: (stats) => {
          if (stats?.promptEvalCount && stats.promptEvalCount > 0) {
            const obs = recordModelTokenObservation({
              modelId: modelToUse,
              estimatedPromptTokens,
              promptEvalCount: stats.promptEvalCount,
              hasCachedPrefix: plan.report.hasSummary || plan.chatMessages.length > 2,
            });
            if (obs.accepted) {
              void contextStore.saveCalibration(obs.calibration).catch(() => {});
            }
            setLiveMetrics((prev) => ({
              ...prev,
              promptTokens: stats.promptEvalCount,
            }));
          }
        },
        onChunk: (chunkText, chunkThinking) => {
          if (chunkText) assistantText += chunkText;
          if (chunkThinking) thinkingText += chunkThinking;

          // Compute streaming activity state
          let activePhase: AIActivityPhase = "generating";
          if (chunkThinking && !assistantText) {
            activePhase = "thinking";
          } else if (isCode || assistantText.includes("```")) {
            activePhase = "writing_code";
          } else {
            activePhase = "generating";
          }

          if (lastActivityPhase !== activePhase || !lastChunkActivity) {
            lastChunkActivity = {
              phase: activePhase,
              timestamp: startTime,
            };
          }

          // Throttle UI markdown updates (~45ms / ~22fps) so streaming feels smooth without layout jitter
          if (typeof window === "undefined") {
            flushStreamChunk();
          } else if (chunkRafId === null && chunkTimerId === null) {
            const sinceLast = Date.now() - lastFlushAt;
            if (sinceLast >= 45) {
              chunkRafId = window.requestAnimationFrame(flushStreamChunk);
            } else {
              chunkTimerId = window.setTimeout(() => {
                chunkTimerId = null;
                chunkRafId = window.requestAnimationFrame(flushStreamChunk);
              }, 45 - sinceLast);
            }
          }
        },
      });
    };

    try {
      try {
        await dispatchWithPlan(built);
      } catch (firstErr: any) {
        if (firstErr?.isContextOverflow && !abortController.signal.aborted) {
          // On context overflow: compact (Tier 1 + Tier 2) once, then retry with tighter recent turns
          const summarizerModelId = targetConv?.contextSettings?.summarizerModel || modelToUse;
          const expectedIds = priorMessages.map((m) => m.id).join(",");
          const compactRes = await compactConversationIncremental({
            conversation: {
              id: conversationId,
              messages: priorMessages,
              contextSettings: targetConv?.contextSettings,
            },
            settings,
            activeModel: modelToUse,
            summarizerModel: summarizerModelId,
            summarizerNumCtx: built.report.budget.numCtx,
            preserveRecentUserTurns: 1,
            previousSummary: activeSummary,
            signal: abortController.signal,
            openaiEndpoint: resolveSummarizerEndpoint(summarizerModelId),
            verifyCurrentState: () => {
              const latest = conversationsRef.current.find((c) => c.id === conversationId);
              if (!latest) return false;
              const currentPrefixIds = latest.messages.slice(0, priorMessages.length).map((m) => m.id).join(",");
              return currentPrefixIds === expectedIds;
            },
          });
          if (compactRes.committed && compactRes.summary) {
            activeSummary = compactRes.summary;
          }

          const retryPlan = runBuildContext(1, activeSummary);
          if (!retryPlan.report.isBlockedOverflow) {
            assistantText = "";
            thinkingText = "";
            built = retryPlan;
            await dispatchWithPlan(retryPlan);
          } else {
            throw firstErr;
          }
        } else {
          throw firstErr;
        }
      }

      // Flush any queued chunk before marking stream finished
      if (chunkTimerId !== null && typeof window !== "undefined") {
        window.clearTimeout(chunkTimerId);
        chunkTimerId = null;
      }
      if (chunkRafId !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(chunkRafId);
        chunkRafId = null;
      }
      if (assistantText || thinkingText) {
        flushStreamChunk();
      }

      // Stream successfully completed: ensure connected status
      setConnectionStatus((prev) => ({
        ...prev,
        isConnected: true,
        lastChecked: Date.now(),
        error: undefined,
      }));
      setGlobalError(null);

      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            messages: conv.messages.map((m) => {
              if (m.id !== assistantMessageId) return m;
              return {
                ...m,
                isStreaming: false,
              };
            }),
          };
        })
      );

      // Background Tier 2 compaction once threshold is crossed (non-blocking, guarded by lock & commit check)
      if (built.report.shouldCompact && targetConv?.contextSettings?.autoCompact !== false) {
        const summarizerModelId = targetConv?.contextSettings?.summarizerModel || modelToUse;
        const expectedSnapshot = conversationsRef.current.find((c) => c.id === conversationId);
        if (expectedSnapshot && expectedSnapshot.messages.length > 0) {
          const expectedIds = priorMessages.map((m) => m.id).join(",");
          void compactConversationIncremental({
            conversation: {
              id: conversationId,
              messages: expectedSnapshot.messages.filter((m) => !m.isStreaming),
              contextSettings: expectedSnapshot.contextSettings,
            },
            settings,
            activeModel: modelToUse,
            summarizerModel: summarizerModelId,
            summarizerNumCtx: built.report.budget.numCtx,
            preserveRecentUserTurns: preserveRecentTurns,
            previousSummary: activeSummary,
            openaiEndpoint: resolveSummarizerEndpoint(summarizerModelId),
            verifyCurrentState: () => {
              const latest = conversationsRef.current.find((c) => c.id === conversationId);
              if (!latest) return false;
              const currentPrefixIds = latest.messages.slice(0, priorMessages.length).map((m) => m.id).join(",");
              return currentPrefixIds === expectedIds;
            },
          });
        }
      }

      // Non-blocking background embedding indexing when an embedding model is selected
      const embeddingModel = targetConv?.contextSettings?.embeddingModel;
      if (embeddingModel && embeddingModel.trim()) {
        const latestConv = conversationsRef.current.find((c) => c.id === conversationId);
        if (latestConv && latestConv.messages.length > 0) {
          const finalizedMessages = latestConv.messages
            .map((m) =>
              m.id === assistantMessageId
                ? { ...m, content: assistantText, isStreaming: false }
                : m
            )
            .filter((m) => !m.isStreaming && !m.isError);
          void indexConversationEmbeddings({
            conversation: {
              id: latestConv.id,
              title: latestConv.title,
              messages: finalizedMessages,
            },
            settings,
            model: embeddingModel,
          }).catch(() => {});
        }
      }
    } catch (err: any) {
      if (err.name === "AbortError" || err.message?.includes("cancelled")) {
        // User aborted request
        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== conversationId) return conv;
            return {
              ...conv,
              messages: conv.messages.map((m) => {
                if (m.id !== assistantMessageId) return m;
                return {
                  ...m,
                  content: assistantText || "*(Generation stopped)*",
                  isInterrupted: true,
                  isStreaming: false,
                };
              }),
            };
          })
        );
      } else {
        // Handle Error gracefully without losing user input or conversation context
        const errorMsg = err?.isContextOverflow
          ? `خطای سرریز کانتکست: اندازه درخواست حتی پس از تلاش مجدد با تاریخچه کوتاه‌تر از ظرفیت مدل (${built.report.budget.numCtx} توکن) بیشتر است. لطفاً کانتکست را افزایش دهید یا گفتگو را فشرده کنید.`
          : err.message || "Failed to generate response from local Ollama.";
        const isNotRunning =
          errorMsg.includes("not running") ||
          errorMsg.includes("ECONNREFUSED") ||
          errorMsg.includes("unreachable") ||
          errorMsg.includes("Failed to communicate");

        if (isNotRunning) {
          setConnectionStatus({
            isConnected: false,
            endpoint: settings.endpoint,
            lastChecked: Date.now(),
            error: `Cannot connect to local Ollama at ${settings.endpoint}`,
            isChecking: false,
          });
        }

        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== conversationId) return conv;
            return {
              ...conv,
              messages: conv.messages.map((m) => {
                if (m.id !== assistantMessageId) return m;
                return {
                  ...m,
                  content: assistantText,
                  isError: true,
                  errorMessage: errorMsg,
                  isStreaming: false,
                };
              }),
            };
          })
        );
      }
    } finally {
      if (chunkRafId !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(chunkRafId);
        chunkRafId = null;
      }
      setIsGenerating(false);
      const idleState: AIActivityState = { phase: "idle", timestamp: Date.now() };
      setAiActivityState(idleState);
      setLiveMetrics((prev) => ({
        ...prev,
        isGenerating: false,
        activityState: idleState,
      }));
      abortControllerRef.current = null;
    }
  };

  // Send Message Handler
  const handleSendMessage = (content: string, attachments: FileAttachment[]) => {
    let currentConvId = activeConversationId;
    let targetConv = activeConversation;

    if (!currentConvId || !targetConv) {
      // Create new conversation
      const newConv: Conversation = {
        id: Math.random().toString(36).substring(2, 9),
        title: content.slice(0, 32) || (settings.language === "fa" ? "چت جدید" : "New Chat"),
        modelId: selectedModel || "ollama",
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(newConv.id);
      currentConvId = newConv.id;
      targetConv = newConv;
    } else if (
      (targetConv.title === "New Chat" || targetConv.title === "چت جدید") &&
      content.trim()
    ) {
      // Auto-rename conversation based on first query
      handleRenameConversation(currentConvId, content.slice(0, 36).trim());
    }

    const modelToUse = selectedModel || targetConv.modelId || "ollama";

    // User Message
    const userMsg: ChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      role: "user",
      content,
      attachments: attachments.length > 0 ? attachments : undefined,
      timestamp: Date.now(),
    };

    // Assistant Placeholder Message
    const assistantMsgId = Math.random().toString(36).substring(2, 9);
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      modelUsed: modelToUse,
      timestamp: Date.now(),
      isStreaming: true,
    };

    const updatedMessages = [...targetConv.messages, userMsg, assistantMsg];

    // Clear draft for this conversation and new draft
    const draftKey = currentConvId || "new";
    Storage.deleteDraft(draftKey);
    Storage.deleteDraft("new");
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[draftKey];
      delete copy["new"];
      Storage.saveDrafts(copy);
      return copy;
    });

    // Check if the user is explicitly requesting image generation
    const historyForApi = [...targetConv.messages, userMsg];
    const { isImageRequest } = detectImageIntent(content);

    if (isImageRequest) {
      const currentImageModel = selectedImageModel || (imageModels.length > 0 ? imageModels[0] : null);
      const imageAssistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        content: "",
        modelUsed: currentImageModel || "ComfyUI",
        timestamp: Date.now(),
        imageGeneration: {
          status: "prompting",
          originalRequest: content,
          modelUsed: currentImageModel || undefined,
          createdAt: Date.now(),
        },
      };

      const updatedMessagesWithImage = [...targetConv.messages, userMsg, imageAssistantMsg];
      setConversations((prev) =>
        prev.map((c) =>
          c.id === currentConvId
            ? {
                ...c,
                modelId: modelToUse,
                updatedAt: Date.now(),
                messages: updatedMessagesWithImage,
              }
            : c
        )
      );

      executeImageGeneration(currentConvId, historyForApi, assistantMsgId, content);
      return;
    }

    setConversations((prev) =>
      prev.map((c) =>
        c.id === currentConvId
          ? {
              ...c,
              modelId: modelToUse,
              updatedAt: Date.now(),
              messages: updatedMessages,
            }
          : c
      )
    );

    // Execute Stream Request with history up to user message
    executeChatRequest(currentConvId, historyForApi, assistantMsgId, modelToUse);
  };

  // Stop Generation Handler
  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  // Continue Interrupted Message Handler
  const handleContinueMessage = (messageId: string) => {
    if (!activeConversation) return;

    const msgIndex = activeConversation.messages.findIndex((m) => m.id === messageId);
    if (msgIndex === -1) return;

    const targetMsg = activeConversation.messages[msgIndex];
    const modelToUse = selectedModel || activeConversation.modelId || "ollama";

    // Create a continuation user prompt telling the model to resume
    const continuationUserMsg: ChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      role: "user",
      content: "Please continue your response from where you left off. Do not repeat what was already written.",
      timestamp: Date.now(),
    };

    const newAssistantMsgId = Math.random().toString(36).substring(2, 9);
    const newAssistantMsg: ChatMessage = {
      id: newAssistantMsgId,
      role: "assistant",
      content: targetMsg.content, // start with existing text
      thinkingContent: targetMsg.thinkingContent,
      modelUsed: modelToUse,
      timestamp: Date.now(),
      isStreaming: true,
    };

    const historyMessages = [
      ...activeConversation.messages.slice(0, msgIndex + 1),
      continuationUserMsg,
    ];

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              updatedAt: Date.now(),
              messages: [
                ...activeConversation.messages.map((m) =>
                  m.id === messageId ? { ...m, isInterrupted: false } : m
                ),
                continuationUserMsg,
                newAssistantMsg,
              ],
            }
          : c
      )
    );

    executeChatRequest(
      activeConversation.id,
      historyMessages,
      newAssistantMsgId,
      modelToUse
    );
  };

  // Finish / Mark Interrupted Message as Complete
  const handleFinishMessage = (messageId: string) => {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === messageId ? { ...m, isInterrupted: false } : m
              ),
            }
          : c
      )
    );
  };

  // Retry / Regenerate Assistant Response
  const handleRetryMessage = (messageId: string) => {
    if (!activeConversation) return;

    const msgIndex = activeConversation.messages.findIndex((m) => m.id === messageId);
    if (msgIndex === -1) return;

    // Remove the target assistant message and any subsequent messages
    const historyMessages = activeConversation.messages.slice(0, msgIndex);
    const modelToUse = selectedModel || activeConversation.modelId || "ollama";

    const newAssistantMsgId = Math.random().toString(36).substring(2, 9);
    const newAssistantMsg: ChatMessage = {
      id: newAssistantMsgId,
      role: "assistant",
      content: "",
      modelUsed: modelToUse,
      timestamp: Date.now(),
      isStreaming: true,
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              updatedAt: Date.now(),
              messages: [...historyMessages, newAssistantMsg],
            }
          : c
      )
    );

    // Invalidate any rolling summary covering the regenerated message or subsequent turns
    const affectedIds = activeConversation.messages.slice(msgIndex).map((m) => m.id);
    void invalidateSummaryForMessages(
      activeConversation.id,
      affectedIds,
      "Message was regenerated"
    ).catch(() => {});
    void contextStore.deleteEmbeddingsByMessageIds(activeConversation.id, affectedIds).catch(() => {});

    executeChatRequest(
      activeConversation.id,
      historyMessages,
      newAssistantMsgId,
      modelToUse
    );
  };

  // Edit User Message & Resend
  const handleEditMessage = (messageId: string, newContent: string) => {
    if (!activeConversation) return;

    const msgIndex = activeConversation.messages.findIndex((m) => m.id === messageId);
    if (msgIndex === -1) return;

    const targetUserMsg = activeConversation.messages[msgIndex];
    const updatedUserMsg: ChatMessage = {
      ...targetUserMsg,
      content: newContent,
      timestamp: Date.now(),
    };

    // Keep history up to this edited user message
    const historyUpToUser = [...activeConversation.messages.slice(0, msgIndex), updatedUserMsg];
    const modelToUse = selectedModel || activeConversation.modelId || "ollama";

    const newAssistantMsgId = Math.random().toString(36).substring(2, 9);
    const newAssistantMsg: ChatMessage = {
      id: newAssistantMsgId,
      role: "assistant",
      content: "",
      modelUsed: modelToUse,
      timestamp: Date.now(),
      isStreaming: true,
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              updatedAt: Date.now(),
              messages: [...historyUpToUser, newAssistantMsg],
            }
          : c
      )
    );

    // Invalidate any rolling summary covering the edited message or subsequent turns
    const affectedIds = activeConversation.messages.slice(msgIndex).map((m) => m.id);
    void invalidateSummaryForMessages(
      activeConversation.id,
      affectedIds,
      "Message was edited"
    ).catch(() => {});
    void contextStore.deleteEmbeddingsByMessageIds(activeConversation.id, affectedIds).catch(() => {});

    executeChatRequest(
      activeConversation.id,
      historyUpToUser,
      newAssistantMsgId,
      modelToUse
    );
  };

  // Delete Individual Message
  const handleDeleteMessage = (messageId: string) => {
    if (!activeConversation) return;
    void invalidateSummaryForMessages(
      activeConversation.id,
      [messageId],
      "Message was deleted"
    ).catch(() => {});
    void contextStore.deleteEmbeddingsByMessageIds(activeConversation.id, [messageId]).catch(() => {});
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              messages: c.messages.filter((m) => m.id !== messageId),
            }
          : c
      )
    );
  };

  // Image Generation Handlers
  const executeImageGeneration = async (
    conversationId: string,
    historyMessages: ChatMessage[],
    assistantMessageId: string,
    userPrompt: string,
    sizeOptions?: { width?: number; height?: number }
  ) => {
    setIsGenerating(true);
    setGlobalError(null);

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const currentChatModel = selectedModel || "ollama";
    let currentImageModel = selectedImageModel || (imageModels.length > 0 ? imageModels[0] : null);

    if (!currentImageModel && imageModels.length > 0) {
      currentImageModel = imageModels[0];
      setSelectedImageModel(currentImageModel);
      Storage.saveSelectedImageModel(currentImageModel);
    }

    if (!currentImageModel) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        imageGeneration: {
                          status: "failed",
                          originalRequest: userPrompt,
                          error: "No ComfyUI checkpoint selected. Please ensure ComfyUI is running with checkpoints and select a checkpoint.",
                          createdAt: Date.now(),
                          completedAt: Date.now(),
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );
      setIsGenerating(false);
      return;
    }

    try {
      // Resolve generation parameters (saved profile defaults + natural language overrides + hardware capability checking)
      const savedImageProfile =
        Storage.getImageModelProfile(currentImageModel) ||
        getDefaultImageModelProfile(currentImageModel);

      const resolvedParams = resolveImageParameters({
        prompt: userPrompt,
        ckptName: currentImageModel,
        savedProfile: savedImageProfile,
        language: settings.language,
        explicitWidth: sizeOptions?.width,
        explicitHeight: sizeOptions?.height,
      });

      // Phase 1: Synthesize Prompt using Chat Model and Context
      const enhancedPrompt = await synthesizeImagePrompt({
        userPrompt,
        conversationHistory: historyMessages,
        chatModel: currentChatModel,
        settings,
        imageModelName: currentImageModel,
        signal: abortController.signal,
      });

      // Update message state: Queued
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        imageGeneration: {
                          status: "queued",
                          originalRequest: userPrompt,
                          enhancedPrompt,
                          modelUsed: currentImageModel || undefined,
                          width: resolvedParams.width,
                          height: resolvedParams.height,
                          aspectRatio: resolvedParams.aspectRatio,
                          qualityPreset: resolvedParams.qualityPreset,
                          steps: resolvedParams.steps,
                          totalSteps: resolvedParams.steps,
                          warning: resolvedParams.warning,
                          createdAt: Date.now(),
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );

      // Phase 2: Pre-open WebSocket BEFORE submitting prompt so early progress frames are captured
      const comfyClientId = ComfyApi.generateClientId();
      const progressCallback = ({ step, totalSteps, percent }: { step: number; totalSteps: number; percent?: number }) => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMessageId
                      ? {
                          ...m,
                          imageGeneration: {
                            ...m.imageGeneration!,
                            status: "processing",
                            step,
                            totalSteps,
                            progress: percent,
                          },
                        }
                      : m
                  ),
                }
              : c
          )
        );
      };
      const comfySocket = ComfyApi.openProgressSocket({
        clientId: comfyClientId,
        endpoint: settings.comfyUiEndpoint,
        totalSteps: resolvedParams.steps,
        onProgress: progressCallback,
        onIntermediateImage: ({ nodeId, imageUrl }) => {
          if (nodeId === "10") {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === conversationId
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === assistantMessageId && m.imageGeneration
                          ? {
                              ...m,
                              imageGeneration: {
                                ...m.imageGeneration,
                                baseImageUrl: imageUrl,
                              },
                            }
                          : m
                      ),
                    }
                  : c
              )
            );
          }
        },
      });

      let promptRes;
      try {
        promptRes = await ComfyApi.queuePrompt({
          checkpoint: currentImageModel,
          prompt: enhancedPrompt,
          width: resolvedParams.width,
          height: resolvedParams.height,
          steps: resolvedParams.steps,
          cfg: resolvedParams.cfg,
          negativePrompt: savedImageProfile?.negativePrompt,
          endpoint: settings.comfyUiEndpoint,
          clientId: comfyClientId,
        });
      } catch (qErr) {
        comfySocket.close();
        throw qErr;
      }
      comfySocket.setPromptId(promptRes.prompt_id);

      // Update message state: Processing
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        imageGeneration: {
                          status: "processing",
                          promptId: promptRes.prompt_id,
                          originalRequest: userPrompt,
                          enhancedPrompt,
                          modelUsed: currentImageModel || undefined,
                          width: resolvedParams.width,
                          height: resolvedParams.height,
                          aspectRatio: resolvedParams.aspectRatio,
                          qualityPreset: resolvedParams.qualityPreset,
                          warning: resolvedParams.warning,
                          progress: undefined,
                          step: 0,
                          totalSteps: resolvedParams.steps,
                          createdAt: Date.now(),
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );

      // Phase 3: Track Progress & Download
      const result = await ComfyApi.trackPrompt({
        promptId: promptRes.prompt_id,
        clientId: comfyClientId,
        endpoint: settings.comfyUiEndpoint,
        totalSteps: resolvedParams.steps,
        signal: abortController.signal,
        existingSocket: comfySocket,
        onProgress: progressCallback,
      });

      // Phase 4: Completed
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        imageGeneration: {
                          ...m.imageGeneration!,
                          status: "completed",
                          imageUrl: result.imageUrl,
                          baseImageUrl: result.baseImageUrl || m.imageGeneration?.baseImageUrl,
                          width: resolvedParams.width,
                          height: resolvedParams.height,
                          aspectRatio: resolvedParams.aspectRatio,
                          qualityPreset: resolvedParams.qualityPreset,
                          warning: resolvedParams.warning,
                          completedAt: Date.now(),
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );
    } catch (err: any) {
      const isAborted = err.name === "AbortError" || err.message?.includes("aborted");
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        imageGeneration: {
                          ...m.imageGeneration!,
                          status: isAborted ? "interrupted" : "failed",
                          error: isAborted ? undefined : err.message || "Failed to generate image.",
                          completedAt: Date.now(),
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );
    } finally {
      setIsGenerating(false);
      abortControllerRef.current = null;
    }
  };

  const handleRetryImage = (messageId: string) => {
    if (!activeConversation) return;
    const msg = activeConversation.messages.find((m) => m.id === messageId);
    if (!msg || !msg.imageGeneration) return;

    const originalRequest = msg.imageGeneration.originalRequest || msg.content || "create an image";
    const msgIndex = activeConversation.messages.indexOf(msg);
    const historyUpToMsg = activeConversation.messages.slice(0, msgIndex);
    const currentImageModel = selectedImageModel || msg.imageGeneration.modelUsed || (imageModels.length > 0 ? imageModels[0] : null);

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      imageGeneration: {
                        status: "prompting",
                        originalRequest,
                        modelUsed: currentImageModel || undefined,
                        createdAt: Date.now(),
                      },
                    }
                  : m
              ),
            }
          : c
      )
    );

    executeImageGeneration(activeConversation.id, historyUpToMsg, messageId, originalRequest);
  };

  const handleStopImage = async (messageId: string) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    await ComfyApi.interrupt(settings.comfyUiEndpoint);
    if (activeConversation) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId && m.imageGeneration
                    ? {
                        ...m,
                        imageGeneration: {
                          ...m.imageGeneration,
                          status: "interrupted",
                          completedAt: Date.now(),
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );
    }
    setIsGenerating(false);
  };

  /**
   * Natural-Language Image Editing Workflow (through Chat Replies):
   * 1. Creates an edit request associated with the exact image being edited.
   * 2. Adds a new user chat message containing the edit instruction and a reply/reference to the source image.
   * 3. Adds an assistant response message to show progress and receive the edited output.
   * 4. Uploads source image to ComfyUI, translates/synthesizes prompt contextually.
   * 5. Runs ComfyUI img2img with calibrated denoise (preserving subject & structure).
   * 6. Tracks real-time generation progress and displays resulting image as assistant's response.
   * 7. Preserves source image and previous versions in version history.
   */
  const handleApplyImageEdit = async (params: {
    sourceMessageId?: string;
    sourceImageUrl: string;
    sourceVersionId?: string;
    sourceTitle?: string;
    editInstruction: string;
    referenceImages?: FileAttachment[];
  }): Promise<string | null> => {
    let currentImageModel = selectedImageModel || (imageModels.length > 0 ? imageModels[0] : null);
    if (!currentImageModel && imageModels.length > 0) {
      currentImageModel = imageModels[0];
      setSelectedImageModel(currentImageModel);
      Storage.saveSelectedImageModel(currentImageModel);
    }

    if (!currentImageModel) {
      throw new Error(
        settings.language === "fa"
          ? "هیچ مدلی برای ComfyUI انتخاب نشده است. لطفاً ابتدا از بخش مدیریت مدل‌ها، یک چک‌پوینت را انتخاب نمایید."
          : "No ComfyUI checkpoint selected. Please ensure ComfyUI is running and select a model checkpoint."
      );
    }

    const currentConv = conversations.find((c) => c.id === activeConversationId);
    const sourceMsg = currentConv?.messages.find((m) => m.id === params.sourceMessageId);
    const sourceContext =
      sourceMsg?.imageGeneration?.originalRequest ||
      sourceMsg?.imageGeneration?.enhancedPrompt ||
      sourceMsg?.content;

    // 1. Create User Message with Reply/Reference to Source Image
    const userMessageId = `msg-user-edit-${Date.now()}`;
    const userMessage: ChatMessage = {
      id: userMessageId,
      role: "user",
      content: params.editInstruction,
      imageEditReference: {
        sourceImageUrl: params.sourceImageUrl,
        sourceMessageId: params.sourceMessageId,
        sourceVersionId: params.sourceVersionId,
        sourceTitle: params.sourceTitle || "Source visual",
      },
      timestamp: Date.now(),
    };

    // 2. Create Assistant Message in Queued State
    const assistantMessageId = `msg-asst-edit-${Date.now() + 1}`;
    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: "assistant",
      content: "",
      imageGeneration: {
        status: "queued",
        originalRequest: params.editInstruction,
        modelUsed: currentImageModel,
        createdAt: Date.now(),
      },
      timestamp: Date.now() + 1,
    };

    // Append both messages to the active conversation immediately
    setConversations((prev) => {
      const updated = prev.map((c) =>
        c.id === activeConversationId
          ? {
              ...c,
              updatedAt: Date.now(),
              messages: [...c.messages, userMessage, assistantMessage],
            }
          : c
      );
      Storage.saveConversations(updated);
      return updated;
    });

    try {
      // 3. Upload source image to ComfyUI
      const sourceUpload = await ComfyApi.uploadImage({
        imageDataUrl: params.sourceImageUrl,
        endpoint: settings.comfyUiEndpoint,
      });

      // 4. Synthesize Prompt Contextually
      let finalPrompt = params.editInstruction.trim();
      if (params.referenceImages && params.referenceImages.length > 0) {
        const refNames = params.referenceImages.map((r) => r.name).join(", ");
        finalPrompt = `${finalPrompt}. Incorporate visual styling from reference (${refNames}).`;
      }

      const synthesized = await synthesizeImageEditPrompt({
        editInstruction: finalPrompt,
        chatModel: selectedModel || "llama3",
        settings,
        sourceContext,
      });
      if (synthesized && synthesized.trim()) {
        finalPrompt = synthesized.trim();
      }

      // Update state to processing
      setConversations((prev) => {
        const updated = prev.map((c) =>
          c.id === activeConversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        imageGeneration: m.imageGeneration
                          ? { ...m.imageGeneration, status: "processing" as const, enhancedPrompt: finalPrompt }
                          : undefined,
                      }
                    : m
                ),
              }
            : c
        );
        Storage.saveConversations(updated);
        return updated;
      });

      // 5. Submit to ComfyUI
      const comfyEditClientId = ComfyApi.generateClientId();
      const promptRes = await ComfyApi.queueImg2ImgPrompt({
        checkpoint: currentImageModel,
        prompt: finalPrompt,
        sourceImageFilename: sourceUpload.name,
        denoise: 0.52,
        endpoint: settings.comfyUiEndpoint,
        clientId: comfyEditClientId,
      });

      // 6. Track Prompt
      const result = await ComfyApi.trackPrompt({
        promptId: promptRes.prompt_id,
        clientId: comfyEditClientId,
        endpoint: settings.comfyUiEndpoint,
        onProgress: (p) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === activeConversationId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMessageId && m.imageGeneration
                        ? {
                            ...m,
                            imageGeneration: {
                              ...m.imageGeneration,
                              step: p.step,
                              totalSteps: p.totalSteps,
                              progress: p.percent ?? (p.totalSteps > 0 ? Math.round((p.step / p.totalSteps) * 100) : undefined),
                            },
                          }
                        : m
                    ),
                  }
                : c
            )
          );
        },
      });

      // 7. Persist Result to Media Storage
      const rootId = params.sourceMessageId || userMessageId;
      const saved = await mediaService.saveMedia(result.imageUrl, result.filename, {
        tool: "edit-prompt",
        sourceImageUrl: params.sourceImageUrl,
        sourceVersionId: params.sourceVersionId,
        editInstruction: params.editInstruction,
        model: currentImageModel,
        messageId: assistantMessageId,
        conversationId: activeConversationId,
      });

      // Update Version History
      mediaService.addVersion(rootId, {
        imageUrl: saved.url,
        editInstruction: params.editInstruction,
        parentVersionId: params.sourceVersionId,
        toolUsed: "edit-prompt",
      });

      // 8. Update Assistant Message to Completed
      setConversations((prev) => {
        const updated = prev.map((c) =>
          c.id === activeConversationId
            ? {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        imageGeneration: m.imageGeneration
                          ? {
                              ...m.imageGeneration,
                              status: "completed" as const,
                              imageUrl: saved.url,
                              completedAt: Date.now(),
                            }
                          : undefined,
                      }
                    : m
                ),
              }
            : c
        );
        Storage.saveConversations(updated);
        return updated;
      });

      return saved.url;
    } catch (err: any) {
      // Mark assistant message as failed with honest error
      setConversations((prev) => {
        const updated = prev.map((c) =>
          c.id === activeConversationId
            ? {
                ...c,
                updatedAt: Date.now(),
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        imageGeneration: m.imageGeneration
                          ? {
                              ...m.imageGeneration,
                              status: "failed" as const,
                              error: err.message || String(err),
                            }
                          : undefined,
                      }
                    : m
                ),
              }
            : c
        );
        Storage.saveConversations(updated);
        return updated;
      });
      throw err;
    }
  };

  /**
   * AI-Assisted Image Generation Workflow (/aimage):
   * Uses the chat LLM + configurable default instructions (settings.imagePromptInstructions)
   * and conversation context to synthesize an optimized prompt for the image model.
   */
  const handleAssistedImageGeneration = async (
    promptText: string,
    sizeOptions?: { width?: number; height?: number }
  ) => {
    if (!promptText.trim()) return;

    let currentConvId = activeConversationId;
    let historySnapshot: ChatMessage[] = activeConversation?.messages || [];

    if (!currentConvId) {
      const newConv: Conversation = {
        id: `conv_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        title: promptText.slice(0, 36).trim() || "AI Image",
        modelId: selectedModel || "ollama",
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      currentConvId = newConv.id;
      historySnapshot = [];
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(newConv.id);
    }

    const userMsgId = `user_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const assistantMsgId = `assistant_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const userMessage: ChatMessage = {
      id: userMsgId,
      role: "user",
      content: promptText,
      timestamp: Date.now(),
    };

    const assistantMessage: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      timestamp: Date.now(),
      imageGeneration: {
        status: "prompting",
        originalRequest: promptText,
        modelUsed: selectedImageModel || imageModels[0] || undefined,
        width: sizeOptions?.width,
        height: sizeOptions?.height,
        createdAt: Date.now(),
      },
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === currentConvId
          ? {
              ...c,
              updatedAt: Date.now(),
              messages: [...c.messages, userMessage, assistantMessage],
            }
          : c
      )
    );

    await executeImageGeneration(
      currentConvId,
      [...historySnapshot, userMessage],
      assistantMsgId,
      promptText,
      sizeOptions
    );
  };

  const handleClearActiveConversation = () => {
    if (!activeConversationId) return;
    const convId = activeConversationId;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              messages: [],
              updatedAt: Date.now(),
            }
          : c
      )
    );
    void contextStore.deleteEmbeddingsByConversation(convId).catch(() => {});
  };

  /**
   * Direct Image Generation Workflow:
   * Bypasses Ollama and any text LLM completely in application logic.
   * Directly sends the exact user input prompt to ComfyUI.
   */
  const executeDirectImageGeneration = async (
    promptText: string,
    sizeOptions?: { width?: number; height?: number }
  ) => {
    if (!promptText.trim()) return;

    let currentConvId = activeConversationId;
    if (!currentConvId) {
      const newConv: Conversation = {
        id: `conv_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        title: promptText.slice(0, 36).trim() || "Image Generation",
        modelId: selectedModel || "ollama",
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      currentConvId = newConv.id;
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(newConv.id);
    }

    const userMsgId = `user_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const assistantMsgId = `assistant_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    let currentImageModel = selectedImageModel || (imageModels.length > 0 ? imageModels[0] : null);
    if (!currentImageModel && imageModels.length > 0) {
      currentImageModel = imageModels[0];
      setSelectedImageModel(currentImageModel);
      Storage.saveSelectedImageModel(currentImageModel);
    }

    const userMessage: ChatMessage = {
      id: userMsgId,
      role: "user",
      content: promptText,
      timestamp: Date.now(),
    };

    // Load saved defaults and resolve one-time explicit overrides
    const savedImageProfile =
      Storage.getImageModelProfile(currentImageModel) ||
      getDefaultImageModelProfile(currentImageModel);

    const resolvedParams = resolveImageParameters({
      prompt: promptText,
      ckptName: currentImageModel,
      savedProfile: savedImageProfile,
      language: settings.language,
      explicitWidth: sizeOptions?.width,
      explicitHeight: sizeOptions?.height,
    });

    const assistantMessage: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      timestamp: Date.now(),
      imageGeneration: {
        status: "prompting",
        originalRequest: promptText,
        enhancedPrompt: promptText, // Exact raw prompt without LLM modification
        modelUsed: currentImageModel || undefined,
        width: resolvedParams.width,
        height: resolvedParams.height,
        aspectRatio: resolvedParams.aspectRatio,
        qualityPreset: resolvedParams.qualityPreset,
        steps: resolvedParams.steps,
        totalSteps: resolvedParams.steps,
        warning: resolvedParams.warning,
        createdAt: Date.now(),
      },
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === currentConvId
          ? {
              ...c,
              updatedAt: Date.now(),
              messages: [...c.messages, userMessage, assistantMessage],
            }
          : c
      )
    );

    setIsGenerating(true);
    setGlobalError(null);

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    if (!currentImageModel) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === currentConvId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        imageGeneration: {
                          status: "failed",
                          originalRequest: promptText,
                          enhancedPrompt: promptText,
                          error: "No ComfyUI checkpoint selected. Please ensure ComfyUI is running with checkpoints and select a checkpoint.",
                          createdAt: Date.now(),
                          completedAt: Date.now(),
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );
      setIsGenerating(false);
      return;
    }

    try {
      // NOTE: Direct Generation completely BYPASSES Ollama/LLM in application logic.
      // Submit exact promptText directly to ComfyUI workflow:
      setConversations((prev) =>
        prev.map((c) =>
          c.id === currentConvId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        imageGeneration: {
                          ...m.imageGeneration!,
                          status: "queued",
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );

      const comfyDirectClientId = ComfyApi.generateClientId();
      const directProgressCallback = ({ step, totalSteps, percent }: { step: number; totalSteps: number; percent?: number }) => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === currentConvId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          imageGeneration: {
                            ...m.imageGeneration!,
                            status: "processing",
                            step,
                            totalSteps,
                            progress: percent,
                          },
                        }
                      : m
                  ),
                }
              : c
          )
        );
      };
      const comfyDirectSocket = ComfyApi.openProgressSocket({
        clientId: comfyDirectClientId,
        endpoint: settings.comfyUiEndpoint,
        totalSteps: resolvedParams.steps,
        onProgress: directProgressCallback,
        onIntermediateImage: ({ nodeId, imageUrl }) => {
          if (nodeId === "10") {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === currentConvId
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === assistantMsgId && m.imageGeneration
                          ? {
                              ...m,
                              imageGeneration: {
                                ...m.imageGeneration,
                                baseImageUrl: imageUrl,
                              },
                            }
                          : m
                      ),
                    }
                  : c
              )
            );
          }
        },
      });

      let promptRes;
      try {
        promptRes = await ComfyApi.queuePrompt({
          checkpoint: currentImageModel,
          prompt: promptText, // Raw exact prompt without LLM modification
          width: resolvedParams.width,
          height: resolvedParams.height,
          steps: resolvedParams.steps,
          cfg: resolvedParams.cfg,
          negativePrompt: savedImageProfile?.negativePrompt,
          endpoint: settings.comfyUiEndpoint,
          clientId: comfyDirectClientId,
        });
      } catch (qErr) {
        comfyDirectSocket.close();
        throw qErr;
      }
      comfyDirectSocket.setPromptId(promptRes.prompt_id);

      setConversations((prev) =>
        prev.map((c) =>
          c.id === currentConvId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        imageGeneration: {
                          ...m.imageGeneration!,
                          status: "processing",
                          promptId: promptRes.prompt_id,
                          width: resolvedParams.width,
                          height: resolvedParams.height,
                          aspectRatio: resolvedParams.aspectRatio,
                          qualityPreset: resolvedParams.qualityPreset,
                          warning: resolvedParams.warning,
                          step: 0,
                          totalSteps: resolvedParams.steps,
                          progress: undefined,
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );

      // Track progress
      const result = await ComfyApi.trackPrompt({
        promptId: promptRes.prompt_id,
        clientId: comfyDirectClientId,
        endpoint: settings.comfyUiEndpoint,
        totalSteps: resolvedParams.steps,
        signal: abortController.signal,
        existingSocket: comfyDirectSocket,
        onProgress: directProgressCallback,
      });

      // Completed
      setConversations((prev) =>
        prev.map((c) =>
          c.id === currentConvId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        imageGeneration: {
                          ...m.imageGeneration!,
                          status: "completed",
                          imageUrl: result.imageUrl,
                          baseImageUrl: result.baseImageUrl || m.imageGeneration?.baseImageUrl,
                          width: resolvedParams.width,
                          height: resolvedParams.height,
                          aspectRatio: resolvedParams.aspectRatio,
                          qualityPreset: resolvedParams.qualityPreset,
                          warning: resolvedParams.warning,
                          completedAt: Date.now(),
                        },
                      }
                    : m
                ),
              }
            : c
        )
      );
    } catch (err: any) {
      if (err.name === "AbortError" || abortController.signal.aborted) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === currentConvId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          imageGeneration: {
                            ...m.imageGeneration!,
                            status: "interrupted",
                            completedAt: Date.now(),
                          },
                        }
                      : m
                  ),
                }
              : c
          )
        );
      } else {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === currentConvId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          imageGeneration: {
                            ...m.imageGeneration!,
                            status: "failed",
                            error: err.message || "Direct image generation failed.",
                            completedAt: Date.now(),
                          },
                        }
                      : m
                  ),
                }
              : c
          )
        );
      }
    } finally {
      setIsGenerating(false);
      abortControllerRef.current = null;
    }
  };

  // Clear All Data
  const handleClearAllData = () => {
    localStorage.clear();
    setConversations([]);
    setActiveConversationId(null);
    setSettings(DEFAULT_SETTINGS);
  };

  // Latest finished assistant speed fallback for top-left tok/s display
  const lastAssistantTokPerSec = useMemo(() => {
    if (!activeConversation) return null;
    for (let i = activeConversation.messages.length - 1; i >= 0; i--) {
      const m = activeConversation.messages[i];
      if (m.role === "assistant" && m.generationStats?.tokensPerSec && m.generationStats.tokensPerSec > 0) {
        return m.generationStats.tokensPerSec;
      }
    }
    return null;
  }, [activeConversation]);

  const buildCurrentAccountSnapshot = useCallback((): SyncedAccountData => ({
    conversations,
    folders,
    settings,
    customThemes: ThemeEngine.getCustomThemes(),
    backgroundSettings,
    backgroundImageDataUrl: backgroundImageUrl,
    selectedModel,
    selectedImageModel,
    providers,
  }), [conversations, folders, settings, backgroundSettings, backgroundImageUrl, selectedModel, selectedImageModel, providers]);

  const applySyncedAccountData = useCallback((data: SyncedAccountData | null) => {
    if (!data) return;
    skipNextAutoSyncRef.current = true;
    if (Array.isArray(data.conversations)) {
      setConversations(data.conversations);
      Storage.saveConversations(data.conversations);
      setActiveConversationId(data.conversations[0]?.id || null);
    }
    if (Array.isArray(data.folders)) {
      setFolders(data.folders);
      Storage.saveFolders(data.folders);
    }
    if (Array.isArray(data.customThemes)) {
      try {
        // ThemeEngine reads custom themes from "ollama_chat_custom_themes_v1"
        localStorage.setItem("ollama_chat_custom_themes_v1", JSON.stringify(data.customThemes));
        localStorage.setItem("ollama_chat_custom_themes_list", JSON.stringify(data.customThemes));
      } catch {}
    }
    if (data.settings) {
      setSettings(data.settings);
      Storage.saveSettings(data.settings);
      ThemeEngine.applyTheme(data.settings.theme || "dark");
    }
    if (data.backgroundSettings) {
      setBackgroundSettings(data.backgroundSettings);
      BackgroundStore.saveSettings(data.backgroundSettings);
    }
    if (data.backgroundImageDataUrl !== undefined) {
      setBackgroundImageUrl(data.backgroundImageDataUrl);
      if (data.backgroundImageDataUrl) {
        void BackgroundStore.saveImage(data.backgroundImageDataUrl);
      } else {
        void BackgroundStore.removeImage();
      }
    }
    if (data.selectedModel !== undefined) {
      setSelectedModel(data.selectedModel);
      if (data.selectedModel) Storage.saveSelectedModel(data.selectedModel);
    }
    if (data.selectedImageModel !== undefined) {
      setSelectedImageModel(data.selectedImageModel);
      Storage.saveSelectedImageModel(data.selectedImageModel);
    }
    if (Array.isArray(data.providers) && data.providers.length > 0) {
      setProviders(data.providers);
      ProviderService.saveProviders(data.providers);
    }
    if (data.syncedAt) setLastAccountSyncAt(data.syncedAt);
  }, []);

  const syncAccountNow = useCallback(async () => {
    if (!currentUser) return;
    setIsSyncingAccount(true);
    try {
      await AccountService.saveData(buildCurrentAccountSnapshot());
      setLastAccountSyncAt(Date.now());
    } catch (err) {
      console.warn("Account encrypted sync failed:", err);
    } finally {
      setIsSyncingAccount(false);
    }
  }, [currentUser, buildCurrentAccountSnapshot]);

  // Check existing HttpOnly session on startup and load encrypted account data
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const me = await AccountService.getMe();
        if (!active || !me.authenticated || !me.user) return;
        setCurrentUser(me.user);
        const data = await AccountService.loadData();
        if (active && data) {
          applySyncedAccountData(data);
        }
      } catch {
        // Offline or unauthenticated; continue using localStorage seamlessly
      }
    })();
    return () => {
      active = false;
    };
  }, [applySyncedAccountData]);

  // Debounced auto-sync to encrypted account file whenever state changes while signed in
  useEffect(() => {
    if (!currentUser) return;
    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void syncAccountNow();
    }, 1500);
    return () => clearTimeout(timer);
  }, [currentUser, conversations, folders, settings, backgroundSettings, backgroundImageUrl, selectedModel, selectedImageModel, providers, syncAccountNow]);

  const clearLocalWorkspaceState = useCallback(() => {
    skipNextAutoSyncRef.current = true;
    const keysToClear = [
      "ollama_chat_conversations",
      "ollama_chat_active_id",
      "ollama_chat_settings",
      "ollama_chat_selected_model",
      "ollama_chat_selected_image_model",
      "ollama_chat_folders",
      "ollama_chat_drafts",
      "ollama_chat_custom_themes_v1",
      "ollama_chat_custom_themes_list",
      "ollama_chat_providers_list",
      "ollama_chat_background_settings",
    ];
    for (const k of keysToClear) {
      try { localStorage.removeItem(k); } catch {}
    }

    setConversations([]);
    setFolders([]);
    setActiveConversationId(null);
    setDrafts({});
    setSettings(DEFAULT_SETTINGS);
    ThemeEngine.applyTheme(DEFAULT_SETTINGS.theme || "dark");
    setBackgroundImageUrl(null);
    setBackgroundSettings(DEFAULT_BACKGROUND_SETTINGS);
    BackgroundStore.saveSettings(DEFAULT_BACKGROUND_SETTINGS);
    void BackgroundStore.removeImage();
    setSelectedModel(null);
    setSelectedImageModel(null);
    setProviders(ProviderService.getProviders());
    setActiveView({ type: "chat" });
    setViewHistory([]);
  }, []);

  const handleAccountAuthenticated = useCallback(async (user: AccountUser, mode: "login" | "register") => {
    const switchingFromAnotherUser = Boolean(currentUser && currentUser.id !== user.id);
    setCurrentUser(user);
    if (mode === "login") {
      clearLocalWorkspaceState();
      const data = await AccountService.loadData();
      if (data) {
        applySyncedAccountData(data);
      }
    } else {
      if (switchingFromAnotherUser) {
        clearLocalWorkspaceState();
      }
      setLastAccountSyncAt(Date.now());
    }
  }, [currentUser, applySyncedAccountData, clearLocalWorkspaceState]);

  const handleAccountLogout = useCallback(async () => {
    // Flush latest changes encrypted to disk before wiping local browser state
    if (currentUser) {
      try {
        await AccountService.saveData(buildCurrentAccountSnapshot());
      } catch {}
    }
    await AccountService.logout();
    setCurrentUser(null);
    setLastAccountSyncAt(null);
    clearLocalWorkspaceState();
  }, [currentUser, buildCurrentAccountSnapshot, clearLocalWorkspaceState]);

  const accountDisplayLabel = currentUser
    ? [currentUser.firstName, currentUser.lastName].filter(Boolean).join(" ").trim() || currentUser.username
    : undefined;

  const activeImageProfile = useMemo(() => {
    const ckpt = selectedImageModel || (imageModels.length > 0 ? imageModels[0] : undefined);
    return Storage.getImageModelProfile(ckpt) || getDefaultImageModelProfile(ckpt);
  }, [selectedImageModel, imageModels]);

  const bgBlurPx = ((backgroundSettings.blurPercent ?? DEFAULT_BACKGROUND_SETTINGS.blurPercent) / 100) * 40;
  const bgDimAlpha = ((backgroundSettings.dimPercent ?? DEFAULT_BACKGROUND_SETTINGS.dimPercent) / 100) * 0.85;

  return (
    <div
      className="relative flex w-full h-[100dvh] overflow-hidden bg-[var(--canvas)] text-[var(--text)] font-sans-ui antialiased"
      style={{ height: "var(--app-height, 100dvh)", maxHeight: "var(--app-height, 100dvh)" }}
    >
      {/* Hidden SVG refraction filters for Liquid Glass */}
      <GlassFilterSvg enabled={isGlassActive} />

      {/* Persistent full-viewport background wallpaper or ambient liquid glass mesh */}
      {backgroundImageUrl ? (
        <>
          <div
            aria-hidden="true"
            className="fixed pointer-events-none select-none z-0"
            style={{
              inset: bgBlurPx > 0 ? "-24px" : "0px",
              backgroundImage: `url("${backgroundImageUrl}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              filter: bgBlurPx > 0 ? `blur(${bgBlurPx.toFixed(1)}px)` : "none",
              transform: bgBlurPx > 0 ? "scale(1.06)" : "none",
            }}
          />
          <div
            aria-hidden="true"
            className="fixed inset-0 pointer-events-none select-none z-0"
            style={
              isDarkActive
                ? isGlassActive
                  ? {
                      backgroundColor: `rgba(4, 18, 34, ${bgDimAlpha.toFixed(3)})`,
                      backgroundImage:
                        "linear-gradient(180deg, rgba(6, 22, 42, 0.48) 0%, rgba(6, 24, 46, 0.22) 42%, rgba(4, 15, 30, 0.16) 100%)",
                    }
                  : {
                      backgroundColor: `rgba(26, 26, 24, ${Math.min(0.92, 0.68 + bgDimAlpha * 0.4).toFixed(3)})`,
                    }
                : isGlassActive
                  ? {
                      backgroundColor: `rgba(244, 249, 255, ${(0.12 + bgDimAlpha * 0.35).toFixed(3)})`,
                      backgroundImage:
                        "linear-gradient(180deg, rgba(244, 249, 255, 0.62) 0%, rgba(242, 248, 255, 0.54) 50%, rgba(235, 244, 252, 0.70) 100%)",
                    }
                  : {
                      backgroundColor: `rgba(250, 252, 255, ${Math.min(0.94, 0.80 + (backgroundSettings.dimPercent ?? 0) * 0.0014).toFixed(3)})`,
                    }
            }
          />
        </>
      ) : isGlassActive ? (
        <div
          aria-hidden="true"
          className="liquid-glass-ambient fixed inset-0 pointer-events-none select-none z-0"
        />
      ) : null}

      {/* Sidebar */}
      <div className="app-sidebar-wrapper relative z-20 flex shrink-0 h-full">
      <Sidebar
        conversations={conversations}
        folders={folders}
        activeConversationId={activeConversationId}
        activeViewType={activeView.type}
        activeChatsTab={activeView.type === "chats" ? activeView.tab : undefined}
        onSelectConversation={handleSelectConversation}
        onNewConversation={handleNewConversation}
        onDeleteConversation={handleDeleteConversation}
        onRenameConversation={handleRenameConversation}
        onTogglePinConversation={handleTogglePinConversation}
        onToggleFavoriteConversation={handleToggleFavoriteConversation}
        onToggleArchiveConversation={handleToggleArchiveConversation}
        onDuplicateConversation={handleDuplicateConversation}
        onCreateFolder={handleCreateFolder}
        onRenameFolder={handleRenameFolder}
        onDeleteFolder={handleDeleteFolder}
        onToggleFolderCollapse={handleToggleFolderCollapse}
        onMoveConversationToFolder={handleMoveConversationToFolder}
        onExportConversation={handleExportConversation}
        selectedModel={selectedModel}
        models={models}
        onOpenModelPicker={() => navigateToView({ type: "model-selection" })}
        onOpenChats={(tab) => navigateToView({ type: "chats", tab: tab || "all" })}
        onOpenSettings={() => navigateToView({ type: "settings" })}
        onOpenAccount={() => setIsAccountModalOpen(true)}
        accountLabel={accountDisplayLabel}
        onOpenContextExplorer={() => navigateToView({ type: "context-explorer" })}
        onOpenTroubleshooter={() => navigateToView({ type: "troubleshooter" })}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        connectionStatus={connectionStatus}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        language={settings.language}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={handleCloseMobileSidebar}
      />
      </div>

      {/* Main Workspace Container */}
      <div className="app-workspace relative z-10 flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[var(--canvas)]">
        {activeView.type === "chats" && (
          <ChatsView
            initialTab={activeView.tab || "all"}
            conversations={conversations}
            folders={folders}
            activeConversationId={activeConversationId}
            onSelectConversation={handleSelectConversation}
            onNewConversation={handleNewConversation}
            onDeleteConversation={handleDeleteConversation}
            onRenameConversation={handleRenameConversation}
            onTogglePinConversation={handleTogglePinConversation}
            onToggleFavoriteConversation={handleToggleFavoriteConversation}
            onToggleArchiveConversation={handleToggleArchiveConversation}
            onDuplicateConversation={handleDuplicateConversation}
            onCreateFolder={handleCreateFolder}
            onRenameFolder={handleRenameFolder}
            onDeleteFolder={handleDeleteFolder}
            onToggleFolderCollapse={handleToggleFolderCollapse}
            onMoveConversationToFolder={handleMoveConversationToFolder}
            onOpenMobileSidebar={handleOpenMobileSidebar}
            language={settings.language}
          />
        )}
        {activeView.type === "chat" && (
          <>
            {/* Top Header */}
            <Header
              selectedModel={selectedModel}
              models={models}
              onOpenModelPicker={() => navigateToView({ type: "model-selection" })}
              isModelSpecsOpen={isModelSpecsOpen}
              onToggleModelSpecs={() => setIsModelSpecsOpen((prev) => !prev)}
              onOpenSettings={() => navigateToView({ type: "settings" })}
              onOpenMobileSidebar={handleOpenMobileSidebar}
              studioMode={studioMode}
              onToggleImageStudio={cycleStudioMode}
              language={settings.language}
              liveMetrics={liveMetrics}
              tokensPerSec={lastAssistantTokPerSec}
            />

            {/* Expandable Model Specs & Runtime Panel */}
            <ModelSpecsPanel
              isOpen={isModelSpecsOpen}
              onClose={() => setIsModelSpecsOpen(false)}
              selectedModel={selectedModel}
              modelObj={models.find((m) => m.name === selectedModel || m.model === selectedModel)}
              settings={settings}
              connectionStatus={connectionStatus}
              liveMetrics={liveMetrics}
              activeConversation={activeConversation}
              onOpenModelDetailsFull={(name) => navigateToView({ type: "model-details", modelName: name })}
              onOpenContextExplorer={() => navigateToView({ type: "context-explorer" })}
            />

            {/* Chat Messages Stream Area / New Chat Centered State */}
            {activeConversation && activeConversation.messages.length > 0 ? (
              <>
                <ChatArea
                  messages={activeConversation.messages}
                  selectedModel={selectedModel}
                  models={models}
                  onSelectPrompt={(promptText) => handleSendMessage(promptText, [])}
                  onOpenModelPicker={() => navigateToView({ type: "model-selection" })}
                  onRetryMessage={handleRetryMessage}
                  onContinueMessage={handleContinueMessage}
                  onFinishMessage={handleFinishMessage}
                  onRetryImage={handleRetryImage}
                  onStopImage={handleStopImage}
                  onEditMessage={handleEditMessage}
                  onDeleteMessage={handleDeleteMessage}
                  isGenerating={isGenerating}
                  activeActivityState={aiActivityState}
                  error={globalError}
                  onDismissError={() => setGlobalError(null)}
                  language={settings.language}
                  onApplyImageEdit={handleApplyImageEdit}
                  compactionMarkers={liveOverrides?.markers || []}
                  onOpenContextPanel={() => navigateToView({ type: "context-explorer" })}
                />

                {/* Chat Input Composer at bottom */}
                <ChatComposer
                  onSendMessage={handleSendMessage}
                  onDirectImageGeneration={executeDirectImageGeneration}
                  onAssistedImageGeneration={handleAssistedImageGeneration}
                  onNewConversation={handleNewConversation}
                  onClearConversation={handleClearActiveConversation}
                  onCompactContext={handleCompactNow}
                  onOpenImageStudio={() => setStudioMode((prev) => (prev === "closed" ? "half" : prev === "half" ? "full" : "closed"))}
                  defaultImageWidth={activeImageProfile.width}
                  defaultImageHeight={activeImageProfile.height}
                  onStopGeneration={handleStopGeneration}
                  isGenerating={isGenerating}
                  selectedModel={selectedModel}
                  onOpenModelPicker={() => navigateToView({ type: "model-selection" })}
                  enableThinking={settings.enableThinking}
                  thinkingMode={settings.thinkingMode || "auto"}
                  onSetThinkingMode={(mode) =>
                    setSettings((prev) => ({
                      ...prev,
                      thinkingMode: mode,
                      enableThinking: mode !== "off",
                    }))
                  }
                  onToggleThinking={() =>
                    setSettings((prev) => ({
                      ...prev,
                      enableThinking: !prev.enableThinking,
                      thinkingMode: !prev.enableThinking ? "on" : "off",
                    }))
                  }
                  enterToSend={settings.enterToSend}
                  supportsThinking={
                    detectModelCapabilities(
                      selectedModel || "",
                      null,
                      models.find((m) => m.name === selectedModel || m.model === selectedModel)
                    ).supportsThinking
                  }
                  language={settings.language}
                  draft={drafts[activeConversationId || "new"] || ""}
                  onDraftChange={handleDraftChange}
                  onOpenContextTool={(tool, initialQuery) =>
                    setContextToolModalState({ isOpen: true, mode: tool, initialQuery })
                  }
                  contextMeter={composerContextMeter}
                  onOpenContextInspector={() => navigateToView({ type: "context-explorer" })}
                  lastAssistantMessage={
                    [...(activeConversation?.messages || [])]
                      .reverse()
                      .find((m) => m.role === "assistant" && m.content?.trim())?.content || ""
                  }
                />
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pb-[10vh] overflow-y-auto custom-scrollbar">
                <div className="w-full max-w-[var(--chat-max-width)] flex flex-col items-center animate-fadeIn">
                  {/* Centered Source Serif 4 Greeting */}
                  <EmptyState language={settings.language} />

                  {/* Composer Directly Below Greeting */}
                  <div className="w-full mt-7">
                    <ChatComposer
                      onSendMessage={handleSendMessage}
                      onDirectImageGeneration={executeDirectImageGeneration}
                      onAssistedImageGeneration={handleAssistedImageGeneration}
                      onNewConversation={handleNewConversation}
                      onClearConversation={handleClearActiveConversation}
                      onCompactContext={handleCompactNow}
                      onOpenImageStudio={() => setStudioMode((prev) => (prev === "closed" ? "half" : prev === "half" ? "full" : "closed"))}
                      defaultImageWidth={activeImageProfile.width}
                      defaultImageHeight={activeImageProfile.height}
                      onStopGeneration={handleStopGeneration}
                      isGenerating={isGenerating}
                      selectedModel={selectedModel}
                      onOpenModelPicker={() => navigateToView({ type: "model-selection" })}
                      enableThinking={settings.enableThinking}
                      thinkingMode={settings.thinkingMode || "auto"}
                      onSetThinkingMode={(mode) =>
                        setSettings((prev) => ({
                          ...prev,
                          thinkingMode: mode,
                          enableThinking: mode !== "off",
                        }))
                      }
                      onToggleThinking={() =>
                        setSettings((prev) => ({
                          ...prev,
                          enableThinking: !prev.enableThinking,
                          thinkingMode: !prev.enableThinking ? "on" : "off",
                        }))
                      }
                      enterToSend={settings.enterToSend}
                      supportsThinking={
                        detectModelCapabilities(
                          selectedModel || "",
                          null,
                          models.find((m) => m.name === selectedModel || m.model === selectedModel)
                        ).supportsThinking
                      }
                      language={settings.language}
                      draft={drafts[activeConversationId || "new"] || ""}
                      onDraftChange={handleDraftChange}
                      onOpenContextTool={(tool, initialQuery) =>
                        setContextToolModalState({ isOpen: true, mode: tool, initialQuery })
                      }
                      onOpenContextInspector={() => navigateToView({ type: "context-explorer" })}
                      className="w-full shrink-0"
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {activeView.type === "settings" && (
          <SettingsView
            initialTab={activeView.tab || "general"}
            onBack={handleBack}
            settings={settings}
            onSaveSettings={(newSettings) => {
              setSettings(newSettings);
              checkHealthAndModels();
            }}
            models={models}
            unifiedModels={unifiedModels}
            providers={providers}
            onProvidersChange={(nextProviders) => setProviders(nextProviders)}
            onSelectModel={handleSelectModel}
            isLoadingModels={isLoadingModels}
            selectedModel={selectedModel}
            connectionStatus={connectionStatus}
            onRefreshConnection={checkHealthAndModels}
            onOpenModelDetails={(name) => navigateToView({ type: "model-details", modelName: name })}
            onOpenModelProfile={(name) => navigateToView({ type: "model-profile", modelName: name })}
            onClearAllData={handleClearAllData}
            conversations={conversations}
            activeConversationId={activeConversationId}
            backgroundImageUrl={backgroundImageUrl}
            backgroundSettings={backgroundSettings}
            onChangeBackgroundSettings={handleChangeBackgroundSettings}
            onUploadBackgroundImage={handleUploadBackgroundImage}
            onRemoveBackgroundImage={handleRemoveBackgroundImage}
          />
        )}

        {activeView.type === "model-selection" && (
          <ModelSelectionView
            models={models}
            selectedModel={selectedModel}
            onSelectModel={handleSelectModel}
            onRefreshModels={checkHealthAndModels}
            isLoadingModels={isLoadingModels}
            settings={settings}
            onBack={handleBack}
            onOpenModelDetails={(name) => navigateToView({ type: "model-details", modelName: name })}
            onOpenModelProfile={(name) => navigateToView({ type: "model-profile", modelName: name })}
            selectedImageModel={selectedImageModel}
            imageModels={imageModels}
            isLoadingImageModels={isLoadingImageModels}
            onSelectImageModel={handleSelectImageModel}
            onRefreshImageModels={checkServicesAndImageModels}
            ollamaServiceState={servicesStatus.ollama?.state || (connectionStatus.isConnected ? "Running" : "Stopped")}
            onStartOllama={handleStartOllama}
            onStopOllama={handleStopOllama}
            comfyServiceState={servicesStatus.comfyui?.state || "Stopped"}
            onStartComfy={handleStartComfy}
            onStopComfy={handleStopComfy}
          />
        )}

        {activeView.type === "model-details" && (
          <ModelDetailsView
            modelName={activeView.modelName}
            models={models}
            settings={settings}
            onBack={handleBack}
            onSelectModel={handleSelectModel}
            isSelected={selectedModel === activeView.modelName}
            onOpenModelProfile={(name) => navigateToView({ type: "model-profile", modelName: name })}
          />
        )}

        {activeView.type === "model-profile" && (
          <ModelProfileView
            modelName={activeView.modelName}
            models={models}
            imageModels={imageModels}
            settings={settings}
            onBack={handleBack}
            onSaveProfile={handleSaveModelProfile}
            onSaveImageProfile={handleSaveImageModelProfile}
            onOpenModelDetails={(name) => navigateToView({ type: "model-details", modelName: name })}
          />
        )}

        {activeView.type === "troubleshooter" && (
          <TroubleshooterView
            settings={settings}
            connectionStatus={connectionStatus}
            onRefreshConnection={checkHealthAndModels}
            onBack={handleBack}
          />
        )}

        {activeView.type === "context-explorer" && (
          <ContextExplorerView
            conversations={conversations}
            activeConversationId={activeConversationId}
            selectedModel={selectedModel}
            models={models}
            settings={settings}
            onBack={handleBack}
            language={settings.language}
            liveBuildResult={liveBuildResult}
            liveSummaryHistory={liveSummaryHistory}
            liveOverrides={liveOverrides}
            isCompactingLive={isCompactingLive}
            onTogglePinMessage={handleTogglePinMessage}
            onToggleExcludeMessage={handleToggleExcludeMessage}
            onJumpToMessage={handleJumpToMessage}
            onSaveSummaryEdit={handleSaveSummaryEdit}
            onRestoreSummaryVersion={handleRestoreSummaryVersion}
            onCompactNow={handleCompactNow}
            onCancelCompaction={handleCancelCompaction}
            onSaveConversationSettings={handleSaveConversationContextSettings}
            onNewChatWithSummary={handleNewChatWithSummary}
          />
        )}
      </div>

      {/* Right-Side Image Studio Drawer (closed -> half -> full -> closed) */}
      <ImageStudioDrawer
        mode={studioMode}
        onSetMode={setStudioMode}
        onClose={() => setStudioMode("closed")}
        settings={settings}
        imageModels={imageModels}
        selectedImageModel={selectedImageModel}
        chatModel={selectedModel}
        conversationHistory={activeConversation?.messages || []}
        lastGeneratedImageUrl={
          [...(activeConversation?.messages || [])]
            .reverse()
            .find((m) => m.imageGeneration?.imageUrl)?.imageGeneration?.imageUrl || null
        }
      />

      {/* Auxiliary Overlays (Ctrl+K Command Palette and Debug Inspector) */}
      <DebugInspectorModal
        isOpen={isDebugOpen}
        onClose={() => setIsDebugOpen(false)}
        debugInfo={lastDebugInfo}
        language={settings.language}
      />

      <QuickCommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        conversations={conversations}
        models={models}
        onSelectConversation={handleSelectConversation}
        onSelectModel={handleSelectModel}
        onNewConversation={handleNewConversation}
        onOpenContextExplorer={() => navigateToView({ type: "context-explorer" })}
        language={settings.language}
      />

      {/* Context & Memory Tools Modal (+ Menu Tools) */}
      <ContextToolsModal
        isOpen={contextToolModalState.isOpen}
        onClose={() => setContextToolModalState((prev) => ({ ...prev, isOpen: false, initialQuery: "" }))}
        initialMode={contextToolModalState.mode}
        initialQuery={contextToolModalState.initialQuery}
        conversations={conversations}
        activeConversation={activeConversation}
        onInsertText={handleInsertContextText}
        onSwitchConversation={handleSelectConversation}
        onOpenContextExplorer={() => navigateToView({ type: "context-explorer" })}
        activeContextReport={liveBuildResult?.report || null}
        language={settings.language}
      />

      {/* Local LAN Encrypted Account Modal */}
      <AccountModal
        isOpen={isAccountModalOpen}
        onClose={() => setIsAccountModalOpen(false)}
        currentUser={currentUser}
        onAuthenticated={handleAccountAuthenticated}
        onLogout={handleAccountLogout}
        onSyncNow={syncAccountNow}
        buildCurrentSnapshot={buildCurrentAccountSnapshot}
        isSyncing={isSyncingAccount}
        lastSyncedAt={lastAccountSyncAt}
        language={settings.language}
      />
    </div>
  );
}

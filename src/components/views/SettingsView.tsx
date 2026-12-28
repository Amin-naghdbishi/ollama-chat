import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  ChevronDown,
  Palette,
  Terminal,
  Server,
  Sliders,
  Check,
  Trash2,
  Cpu,
  Info,
  Globe,
  Brain,
} from "lucide-react";
import {
  AIProvider,
  AppSettings,
  ConnectionStatus,
  Conversation,
  OllamaModel,
  UnifiedModel,
} from "../../types";
import { ThemeEngine } from "../../lib/themeEngine";
import { BackgroundSettings, DEFAULT_BACKGROUND_SETTINGS } from "../../lib/backgroundStore";
import { Language, getTranslation } from "../../lib/i18n";
import { DEFAULT_IMAGE_PROMPT_INSTRUCTIONS } from "../../lib/storage";
import { ModelManagementTab } from "../settings/ModelManagementTab";
import { ProviderManagementTab } from "../settings/ProviderManagementTab";
import { AppearanceTab } from "../settings/AppearanceTab";
import { ContextExplorerView } from "./ContextExplorerView";

export type SettingsTabId =
  | "general"
  | "appearance"
  | "chat"
  | "models"
  | "providers"
  | "context-explorer"
  | "advanced"
  | "about";

interface SettingsViewProps {
  initialTab?: SettingsTabId;
  onBack: () => void;
  settings: AppSettings;
  onSaveSettings: (newSettings: AppSettings) => void;
  models: OllamaModel[];
  unifiedModels?: UnifiedModel[];
  providers?: AIProvider[];
  onProvidersChange?: (providers: AIProvider[]) => void;
  onSelectModel?: (modelId: string) => void;
  isLoadingModels?: boolean;
  selectedModel: string | null;
  connectionStatus: ConnectionStatus;
  onRefreshConnection: () => void;
  onOpenModelDetails: (modelName: string) => void;
  onOpenModelProfile: (modelName: string) => void;
  onOpenThemeBuilder?: (themeId?: string, baseThemeId?: string) => void;
  onClearAllData: () => void;
  conversations?: Conversation[];
  activeConversationId?: string | null;
  backgroundImageUrl?: string | null;
  backgroundSettings?: BackgroundSettings;
  onChangeBackgroundSettings?: (next: BackgroundSettings) => void;
  onUploadBackgroundImage?: (dataUrl: string) => Promise<void>;
  onRemoveBackgroundImage?: () => Promise<void>;
}

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
      checked
        ? "bg-[var(--accent)] border-[var(--accent)]"
        : "bg-[var(--surface-raised)] border-[var(--border-strong-token)]"
    }`}
  >
    <span
      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
        checked
          ? "translate-x-[18px] rtl:-translate-x-[18px] bg-[var(--accent-ink)]"
          : "translate-x-[2px] rtl:-translate-x-[2px] bg-[var(--text-2)]"
      }`}
    />
  </button>
);

const SettingRow: React.FC<{
  label: string;
  description?: string;
  control: React.ReactNode;
  noBorder?: boolean;
}> = ({ label, description, control, noBorder }) => (
  <div
    className={`flex items-center justify-between gap-6 py-4 ${
      noBorder ? "" : "border-b border-[var(--border-subtle-token)]"
    }`}
  >
    <div className="min-w-0 space-y-0.5">
      <div className="text-[14px] font-medium text-[var(--text)] leading-snug">{label}</div>
      {description && (
        <p className="text-[13px] text-[var(--text-3)] leading-relaxed">{description}</p>
      )}
    </div>
    <div className="shrink-0">{control}</div>
  </div>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialTab = "general",
  onBack,
  settings,
  onSaveSettings,
  models,
  unifiedModels = [],
  providers = [],
  onProvidersChange = () => {},
  onSelectModel = () => {},
  isLoadingModels = false,
  selectedModel,
  connectionStatus,
  onRefreshConnection,
  onOpenModelDetails,
  onOpenModelProfile,
  onClearAllData,
  conversations = [],
  activeConversationId = null,
  backgroundImageUrl = null,
  backgroundSettings = DEFAULT_BACKGROUND_SETTINGS,
  onChangeBackgroundSettings = () => {},
  onUploadBackgroundImage = async () => {},
  onRemoveBackgroundImage = async () => {},
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [formData, setFormData] = useState<AppSettings>({ ...settings });
  const [showChatAdvanced, setShowChatAdvanced] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [saveToast, setSaveToast] = useState(false);

  useEffect(() => {
    setFormData({ ...settings });
  }, [settings]);

  const handleAutoSave = (updated: AppSettings) => {
    setFormData(updated);
    onSaveSettings(updated);
    setSaveToast(true);
    setTimeout(() => setSaveToast(false), 1800);
  };

  const handleSelectTheme = (themeId: string) => {
    const updated = { ...formData, theme: themeId };
    setFormData(updated);
    ThemeEngine.applyTheme(themeId);
    onSaveSettings(updated);
    setSaveToast(true);
    setTimeout(() => setSaveToast(false), 1800);
  };

  const lang: Language = formData.language || "en";
  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(lang, key);

  const navItems: Array<{ id: SettingsTabId; label: string; icon: React.ReactNode }> = [
    { id: "general", label: t("tabGeneral"), icon: <Globe className="w-4 h-4" strokeWidth={1.6} /> },
    { id: "appearance", label: t("tabAppearance"), icon: <Palette className="w-4 h-4" strokeWidth={1.6} /> },
    { id: "chat", label: t("tabChat"), icon: <Terminal className="w-4 h-4" strokeWidth={1.6} /> },
    { id: "models", label: t("tabModelManagement"), icon: <Cpu className="w-4 h-4" strokeWidth={1.6} /> },
    { id: "providers", label: t("tabProviderManagement"), icon: <Server className="w-4 h-4" strokeWidth={1.6} /> },
    { id: "context-explorer", label: t("tabContextExplorer"), icon: <Brain className="w-4 h-4" strokeWidth={1.6} /> },
    { id: "advanced", label: t("tabAdvanced"), icon: <Sliders className="w-4 h-4" strokeWidth={1.6} /> },
    { id: "about", label: t("tabAbout"), icon: <Info className="w-4 h-4" strokeWidth={1.6} /> },
  ];

  const isWideTab =
    activeTab === "context-explorer" || activeTab === "models" || activeTab === "providers";

  return (
    <div className="settings-canvas flex-1 flex flex-col h-full overflow-hidden bg-[var(--canvas)] text-[var(--text)] font-sans-ui">
      {/* Calm Top Bar */}
      <header className="settings-header h-14 border-b border-[var(--border-subtle-token)] px-4 sm:px-6 flex items-center justify-between shrink-0 bg-[var(--canvas)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-control)] text-sm sm:text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            title={t("backToChat")}
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" strokeWidth={1.6} />
            <span>{t("backToChat")}</span>
          </button>

          <span className="h-4 w-px bg-[var(--border-subtle-token)]" />

          <h1 className="font-serif-display text-[19px] font-medium text-[var(--text)] tracking-[-0.01em] truncate">
            {t("settings")}
          </h1>
        </div>

        {saveToast && (
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-2)] animate-fadeIn">
            <Check className="w-3.5 h-3.5 text-[var(--success-token)]" strokeWidth={1.8} />
            <span>{t("saved")}</span>
          </div>
        )}
      </header>

      {/* Main Layout: Narrow Left Nav + Centered Content Column */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Navigation (horizontal strip on narrow screens) */}
        <aside className="md:w-[220px] shrink-0 border-b md:border-b-0 md:border-e border-[var(--border-subtle-token)] bg-[var(--sidebar-bg)] overflow-x-auto md:overflow-y-auto custom-scrollbar">
          <nav className="flex md:flex-col gap-0.5 p-2 md:p-3 min-w-max md:min-w-0" aria-label={t("settings")}>
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-[var(--radius-control)] text-[13.5px] whitespace-nowrap transition-colors text-start cursor-pointer ${
                    isActive
                      ? "bg-[var(--surface-active)] text-[var(--text)] font-medium"
                      : "text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] font-normal"
                  }`}
                >
                  <span className={isActive ? "text-[var(--text)]" : "text-[var(--text-3)]"}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Content Pane */}
        <main
          className={`settings-canvas flex-1 bg-[var(--canvas)] ${
            activeTab === "context-explorer"
              ? "overflow-hidden flex flex-col"
              : "overflow-y-auto px-5 py-7 sm:px-10 sm:py-10 custom-scrollbar"
          }`}
        >
          {activeTab === "context-explorer" ? (
            <ContextExplorerView
              conversations={conversations}
              activeConversationId={activeConversationId}
              selectedModel={selectedModel}
              models={models}
              settings={formData}
              onBack={onBack}
              language={lang}
              isEmbeddedInSettings={true}
            />
          ) : (
            <div
              className={`mx-auto w-full ${
                isWideTab ? "max-w-[820px]" : "max-w-[var(--settings-max-width)]"
              }`}
            >
              {/* TAB 1: GENERAL */}
              {activeTab === "general" && (
                <div className="space-y-8 animate-fadeIn">
                  <header className="space-y-1 pb-4 border-b border-[var(--border-subtle-token)]">
                    <h2 className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em]">
                      {t("generalHeading")}
                    </h2>
                    <p className="text-[14px] text-[var(--text-3)]">
                      {lang === "fa"
                        ? "زبان، جهت نمایش و رفتار ورودی گفتگو."
                        : "Language, text direction, and chat input preferences."}
                    </p>
                  </header>

                  <section>
                    <SettingRow
                      label={t("languageAndDirection")}
                      description={
                        lang === "fa"
                          ? "تغییر زبان رابط کاربری و جهت چیدمان."
                          : "Choose interface language and layout direction."
                      }
                      control={
                        <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5">
                          <button
                            type="button"
                            onClick={() => handleAutoSave({ ...formData, language: "en" })}
                            className={`px-3 py-1.5 rounded-[6px] text-[13px] transition-colors cursor-pointer ${
                              formData.language === "en"
                                ? "bg-[var(--surface-raised)] text-[var(--text)] font-medium border border-[var(--border)]"
                                : "text-[var(--text-3)] hover:text-[var(--text)] border border-transparent"
                            }`}
                          >
                            {t("languageEnglish")}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAutoSave({ ...formData, language: "fa" })}
                            className={`px-3 py-1.5 rounded-[6px] text-[13px] font-vazir transition-colors cursor-pointer ${
                              formData.language === "fa"
                                ? "bg-[var(--surface-raised)] text-[var(--text)] font-medium border border-[var(--border)]"
                                : "text-[var(--text-3)] hover:text-[var(--text)] border border-transparent"
                            }`}
                          >
                            {t("languagePersian")}
                          </button>
                        </div>
                      }
                    />

                    <SettingRow
                      label={t("enterKeySends")}
                      description={
                        lang === "fa"
                          ? "با زدن Enter پیام ارسال شود؛ برای خط جدید از Shift+Enter استفاده کنید."
                          : "Press Enter to send messages. Use Shift+Enter for a new line."
                      }
                      control={
                        <ToggleSwitch
                          checked={formData.enterToSend}
                          onChange={(checked) => handleAutoSave({ ...formData, enterToSend: checked })}
                          label={t("enterKeySends")}
                        />
                      }
                    />

                    <SettingRow
                      label={t("autoScrollTitle")}
                      description={
                        lang === "fa"
                          ? "هنگام تولید پاسخ، صفحه به‌صورت خودکار به پایین اسکرول شود."
                          : "Automatically follow new tokens as responses stream in."
                      }
                      control={
                        <ToggleSwitch
                          checked={formData.autoScroll}
                          onChange={(checked) => handleAutoSave({ ...formData, autoScroll: checked })}
                          label={t("autoScrollTitle")}
                        />
                      }
                    />

                    <div className="py-4 space-y-2">
                      <div className="space-y-0.5">
                        <div className="text-[14px] font-medium text-[var(--text)]">
                          {lang === "fa" ? "پراکسی HTTP (برای Gemini و سرویس‌های ابری)" : "HTTP Proxy (for cloud providers)"}
                        </div>
                        <p className="text-[13px] text-[var(--text-3)] leading-relaxed">
                          {lang === "fa"
                            ? "اگر از پراکسی محلی (مثل پراکسی فایرفاکس) استفاده می‌کنید، آدرس آن را اینجا وارد کنید. برای غیرفعال‌کردن، خالی بگذارید."
                            : "Enter a local HTTP proxy URL (such as your Firefox proxy). Leave empty to connect directly."}
                        </p>
                      </div>
                      <input
                        type="text"
                        dir="ltr"
                        value={formData.proxyUrl || ""}
                        onChange={(e) => setFormData({ ...formData, proxyUrl: e.target.value })}
                        onBlur={() => handleAutoSave({ ...formData, proxyUrl: (formData.proxyUrl || "").trim() || undefined })}
                        placeholder="http://127.0.0.1:12334"
                        className="w-full max-w-sm rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 font-mono text-[13px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)]"
                      />
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 2: APPEARANCE */}
              {activeTab === "appearance" && (
                <AppearanceTab
                  currentThemeId={formData.theme || "dark"}
                  onSelectTheme={handleSelectTheme}
                  language={lang}
                  backgroundImageUrl={backgroundImageUrl}
                  backgroundSettings={backgroundSettings}
                  onChangeBackgroundSettings={onChangeBackgroundSettings}
                  onUploadBackgroundImage={onUploadBackgroundImage}
                  onRemoveBackgroundImage={onRemoveBackgroundImage}
                />
              )}

              {/* TAB 3: CHAT & PROMPTS */}
              {activeTab === "chat" && (
                <div className="space-y-8 animate-fadeIn">
                  <header className="space-y-1 pb-4 border-b border-[var(--border-subtle-token)]">
                    <h2 className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em]">
                      {t("chatParametersHeading")}
                    </h2>
                    <p className="text-[14px] text-[var(--text-3)]">
                      {lang === "fa"
                        ? "دستورالعمل‌های پیش‌فرض و پارامترهای تولید متن."
                        : "Default system instructions and sampling parameters."}
                    </p>
                  </header>

                  <section>
                    <SettingRow
                      label={t("enableGlobalSystemPrompt")}
                      description={
                        lang === "fa"
                          ? "به‌طور پیش‌فرض به ابتدای تمام گفتگوها اضافه می‌شود."
                          : "Applied to new conversations unless overridden per model."
                      }
                      control={
                        <ToggleSwitch
                          checked={formData.enableGlobalSystemPrompt}
                          onChange={(checked) =>
                            handleAutoSave({ ...formData, enableGlobalSystemPrompt: checked })
                          }
                          label={t("enableGlobalSystemPrompt")}
                        />
                      }
                    />

                    {formData.enableGlobalSystemPrompt && (
                      <div className="py-4 border-b border-[var(--border-subtle-token)]">
                        <textarea
                          dir="auto"
                          value={formData.globalSystemPrompt}
                          onChange={(e) => setFormData({ ...formData, globalSystemPrompt: e.target.value })}
                          onBlur={() => handleAutoSave(formData)}
                          placeholder={t("systemPromptPlaceholder")}
                          rows={4}
                          className="w-full rounded-[var(--radius-card)] bg-[var(--surface)] border border-[var(--border)] px-3.5 py-2.5 text-[14px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)] leading-relaxed"
                        />
                      </div>
                    )}

                    <SettingRow
                      label={t("temperature")}
                      description={lang === "fa" ? "کنترل خلاقیت در برابر دقت پاسخ‌ها." : "Lower values are more focused; higher values are more varied."}
                      control={
                        <div className="flex items-center gap-3">
                          <input
                            type="range"
                            min="0"
                            max="2"
                            step="0.05"
                            value={formData.temperature}
                            onChange={(e) =>
                              handleAutoSave({ ...formData, temperature: parseFloat(e.target.value) })
                            }
                            className="w-32 sm:w-40 accent-[var(--accent)] cursor-pointer"
                          />
                          <span className="font-mono text-[13px] text-[var(--text-2)] tabular-nums w-9 text-end">
                            {formData.temperature.toFixed(2)}
                          </span>
                        </div>
                      }
                    />

                    <SettingRow
                      label={t("topP")}
                      description={lang === "fa" ? "محدودسازی نمونه‌برداری به توکن‌های محتمل‌تر." : "Nucleus sampling cutoff threshold."}
                      control={
                        <div className="flex items-center gap-3">
                          <input
                            type="range"
                            min="0.1"
                            max="1.0"
                            step="0.05"
                            value={formData.topP}
                            onChange={(e) =>
                              handleAutoSave({ ...formData, topP: parseFloat(e.target.value) })
                            }
                            className="w-32 sm:w-40 accent-[var(--accent)] cursor-pointer"
                          />
                          <span className="font-mono text-[13px] text-[var(--text-2)] tabular-nums w-9 text-end">
                            {formData.topP.toFixed(2)}
                          </span>
                        </div>
                      }
                    />

                    <SettingRow
                      label={t("numCtx")}
                      description={lang === "fa" ? "حداکثر تعداد توکن در پنجره حافظه گفتگو." : "Default context window allocated for local models."}
                      control={
                        <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5">
                          {[2048, 4096, 8192, 16384].map((size) => (
                            <button
                              key={size}
                              type="button"
                              onClick={() => handleAutoSave({ ...formData, numCtx: size })}
                              className={`px-2.5 py-1 rounded-[6px] font-mono text-[12px] tabular-nums transition-colors cursor-pointer ${
                                formData.numCtx === size
                                  ? "bg-[var(--surface-raised)] text-[var(--text)] font-medium border border-[var(--border)]"
                                  : "text-[var(--text-3)] hover:text-[var(--text)] border border-transparent"
                              }`}
                            >
                              {size / 1024}K
                            </button>
                          ))}
                        </div>
                      }
                      noBorder
                    />
                  </section>

                  {/* Collapsed Advanced Prompt Instructions */}
                  <section className="border-t border-[var(--border-subtle-token)] pt-5">
                    <button
                      type="button"
                      onClick={() => setShowChatAdvanced((v) => !v)}
                      className="flex items-center justify-between w-full py-1 text-[14px] font-medium text-[var(--text-2)] hover:text-[var(--text)] transition-colors cursor-pointer"
                    >
                      <span>{lang === "fa" ? "تنظیمات پیشرفته تولید تصویر" : "Advanced image prompt instructions"}</span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-150 ${showChatAdvanced ? "rotate-180" : ""}`}
                        strokeWidth={1.6}
                      />
                    </button>

                    {showChatAdvanced && (
                      <div className="mt-4 space-y-3 animate-fadeIn">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-[13px] font-medium text-[var(--text)]">
                            {t("imagePromptInstructionsHeading")}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleAutoSave({
                                ...formData,
                                imagePromptInstructions: DEFAULT_IMAGE_PROMPT_INSTRUCTIONS,
                              })
                            }
                            className="text-[12.5px] text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            {lang === "fa" ? "بازنشانی پیش‌فرض" : "Reset default"}
                          </button>
                        </div>
                        <textarea
                          dir="auto"
                          value={formData.imagePromptInstructions ?? DEFAULT_IMAGE_PROMPT_INSTRUCTIONS}
                          onChange={(e) =>
                            setFormData({ ...formData, imagePromptInstructions: e.target.value })
                          }
                          onBlur={() => handleAutoSave(formData)}
                          rows={8}
                          className="w-full rounded-[var(--radius-card)] bg-[var(--surface)] border border-[var(--border)] p-3.5 text-[12.5px] font-mono text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)] leading-relaxed"
                          placeholder="Instructions for converting requests into ComfyUI prompts..."
                        />
                        <p className="text-[12px] text-[var(--text-3)] leading-relaxed">
                          {lang === "fa"
                            ? "این دستورالعمل‌ها فقط برای تولید تصویر گفتگو-محور اعمال می‌شوند."
                            : "Applies only to chat-assisted image generation. Direct generation from (+) bypasses the LLM."}
                        </p>
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* TAB 4: MODEL MANAGEMENT */}
              {activeTab === "models" && (
                <ModelManagementTab
                  settings={formData}
                  models={unifiedModels}
                  providers={providers}
                  selectedModel={selectedModel}
                  onSelectModel={onSelectModel}
                  onRefreshModels={onRefreshConnection}
                  onOpenModelDetails={onOpenModelDetails}
                  onOpenModelProfile={onOpenModelProfile}
                  isLoadingModels={isLoadingModels}
                />
              )}

              {/* TAB 5: PROVIDER MANAGEMENT */}
              {activeTab === "providers" && (
                <ProviderManagementTab
                  settings={formData}
                  providers={providers}
                  onProvidersChange={onProvidersChange}
                  onRefreshModels={onRefreshConnection}
                />
              )}

              {/* TAB 6: ADVANCED & DATA */}
              {activeTab === "advanced" && (
                <div className="space-y-8 animate-fadeIn">
                  <header className="space-y-1 pb-4 border-b border-[var(--border-subtle-token)]">
                    <h2 className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em]">
                      {t("advancedHeading")}
                    </h2>
                    <p className="text-[14px] text-[var(--text-3)]">
                      {lang === "fa"
                        ? "مدیریت داده‌های محلی و بازنشانی برنامه."
                        : "Local storage management and destructive actions."}
                    </p>
                  </header>

                  <section className="space-y-4">
                    <h3 className="text-[13px] font-medium text-[var(--danger)]">
                      {lang === "fa" ? "منطقه خطر" : "Danger zone"}
                    </h3>

                    <div className="rounded-[var(--radius-card)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] p-4 sm:p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-0.5">
                          <div className="text-[14px] font-medium text-[var(--text)]">
                            {t("clientLocalStorage")}
                          </div>
                          <p className="text-[13px] text-[var(--text-2)]">
                            {t("confirmClearAllDesc")}
                          </p>
                        </div>

                        {!showClearConfirm && (
                          <button
                            type="button"
                            onClick={() => setShowClearConfirm(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[var(--radius-control)] border border-[var(--danger)]/50 text-[var(--danger)] hover:bg-[var(--danger)] hover:text-[var(--danger-ink)] text-[13px] font-medium transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                            <span>{t("clearAllData")}</span>
                          </button>
                        )}
                      </div>

                      {showClearConfirm && (
                        <div className="pt-4 border-t border-[var(--danger)]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn">
                          <span className="text-[13px] font-medium text-[var(--danger)]">
                            {t("confirmClearAllTitle")}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setShowClearConfirm(false)}
                              className="px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                            >
                              {t("cancel")}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onClearAllData();
                                setShowClearConfirm(false);
                                onBack();
                              }}
                              className="px-3.5 py-1.5 rounded-[var(--radius-control)] bg-[var(--danger)] text-[var(--danger-ink)] text-[13px] font-medium hover:brightness-105 cursor-pointer"
                            >
                              {t("yesWipeEverything")}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 7: ABOUT */}
              {activeTab === "about" && (
                <div className="space-y-8 animate-fadeIn">
                  <header className="space-y-1 pb-4 border-b border-[var(--border-subtle-token)]">
                    <h2 className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em]">
                      {t("aboutHeading")}
                    </h2>
                    <p className="text-[14px] text-[var(--text-3)]">
                      {lang === "fa"
                        ? "وضعیت اتصال و میانبرهای صفحه‌کلید."
                        : "Application status, endpoint details, and keyboard shortcuts."}
                    </p>
                  </header>

                  <section>
                    <SettingRow
                      label={t("clientAppLabel")}
                      control={<span className="text-[13.5px] font-medium text-[var(--text)]">Ollama Chat Desktop</span>}
                    />
                    <SettingRow
                      label={t("ollamaServerLabel")}
                      control={<span dir="ltr" className="font-mono text-[13px] text-[var(--text-2)]">{formData.endpoint}</span>}
                    />
                    <SettingRow
                      label={t("connectionStatusLabel")}
                      control={
                        <span
                          className={`text-[13px] font-medium ${
                            connectionStatus.isConnected ? "text-[var(--success-token)]" : "text-[var(--danger)]"
                          }`}
                        >
                          {connectionStatus.isConnected ? t("onlineStatus") : t("offlineStatus")}
                        </span>
                      }
                    />
                    <SettingRow
                      label={t("installedModelsLabel")}
                      control={<span className="font-mono text-[13px] tabular-nums text-[var(--text-2)]">{models.length}</span>}
                      noBorder
                    />
                  </section>

                  <section className="space-y-2 pt-4 border-t border-[var(--border-subtle-token)]">
                    <h3 className="text-[13px] font-medium text-[var(--text-3)] pb-2">
                      {t("keyboardShortcuts")}
                    </h3>
                    <div className="divide-y divide-[var(--border-subtle-token)]">
                      {[
                        { label: t("newChat"), keys: "Ctrl+N" },
                        { label: t("quickPaletteShortcut"), keys: "Ctrl+K" },
                        { label: t("toggleSidebarShortcut"), keys: "Ctrl+Shift+S" },
                      ].map((item) => (
                        <div key={item.keys} className="flex items-center justify-between py-3">
                          <span className="text-[14px] text-[var(--text-2)]">{item.label}</span>
                          <kbd
                            dir="ltr"
                            className="px-2 py-0.5 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] font-mono text-[12px] text-[var(--text-2)]"
                          >
                            {item.keys}
                          </kbd>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

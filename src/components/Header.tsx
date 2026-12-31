import React from "react";
import { Menu, Settings, PanelRight, PanelRightClose } from "lucide-react";
import { OllamaModel, ConnectionStatus, LiveGenerationMetrics } from "../types";
import { Language, getTranslation } from "../lib/i18n";

export interface HeaderProps {
  selectedModel?: string | null;
  models?: OllamaModel[];
  onOpenModelPicker?: () => void;
  isModelSpecsOpen?: boolean;
  onToggleModelSpecs?: () => void;
  onOpenModelSpecs?: () => void;
  onOpenSettings?: () => void;
  onOpenMobileSidebar?: () => void;
  isImageStudioOpen?: boolean;
  onToggleImageStudio?: () => void;
  language?: Language;
  tokensPerSec?: number | null;
  // Optional props retained for backward compatibility
  connectionStatus?: ConnectionStatus;
  onRefreshConnection?: () => void;
  onOpenContextExplorer?: () => void;
  onOpenTroubleshooter?: () => void;
  onOpenDebugInspector?: () => void;
  onExportConversation?: (format: "json" | "md") => void;
  selectedImageModel?: string | null;
  imageModels?: string[];
  isLoadingImageModels?: boolean;
  onSelectImageModel?: (modelName: string) => void;
  onRefreshImageModels?: () => void;
  ollamaServiceState?: any;
  ollamaServiceError?: string;
  onStartOllama?: () => void;
  onStopOllama?: () => void;
  isStartingOllama?: boolean;
  comfyServiceState?: any;
  comfyServiceError?: string;
  onStartComfy?: () => void;
  onStopComfy?: () => void;
  isStartingComfy?: boolean;
  liveMetrics?: LiveGenerationMetrics;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenSettings,
  onOpenMobileSidebar,
  isImageStudioOpen = false,
  onToggleImageStudio,
  language = "en",
  tokensPerSec,
  liveMetrics,
}) => {
  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(language, key);
  const speed =
    typeof liveMetrics?.tokensPerSec === "number" && liveMetrics.tokensPerSec > 0
      ? liveMetrics.tokensPerSec
      : typeof tokensPerSec === "number" && tokensPerSec > 0
      ? tokensPerSec
      : null;

  return (
    <header
      dir="ltr"
      className="w-full bg-transparent border-0 px-3 sm:px-5 pt-2.5 pb-1 flex items-center justify-between z-10 shrink-0 select-none min-h-[38px]"
    >
      {/* Top-left corner: Mobile menu + subtle model speed (tok/s) */}
      <div className="flex items-center gap-2 min-w-0">
        {onOpenMobileSidebar && (
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="md:hidden p-2 -ms-1 rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
            aria-label={language === "fa" ? "باز کردن منو" : "Open sidebar menu"}
            title={language === "fa" ? "باز کردن منو" : "Open sidebar menu"}
          >
            <Menu className="w-5 h-5" strokeWidth={1.6} />
          </button>
        )}

        {speed !== null && (
          <span
            dir="ltr"
            className="font-mono text-[11px] tabular-nums text-[var(--text-3)] opacity-75 px-1.5 py-0.5 md:ms-10 rounded-[var(--radius-control)] select-none"
            title={t("speed")}
          >
            {speed.toFixed(1)} tok/s
          </span>
        )}
      </div>

      {/* Top-right: Persistent Image Studio toggle (like sidebar) + Mobile Settings */}
      <div className="flex items-center gap-1 shrink-0">
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="md:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer"
            aria-label={t("settings")}
            title={t("settings")}
          >
            <Settings className="w-5 h-5" strokeWidth={1.6} />
          </button>
        )}
        {onToggleImageStudio && (
          <button
            type="button"
            onClick={onToggleImageStudio}
            aria-expanded={isImageStudioOpen}
            className={`min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] flex items-center justify-center rounded-[var(--radius-control)] transition-colors duration-[150ms] cursor-pointer ${
              isImageStudioOpen
                ? "text-[var(--accent)] bg-[var(--sidebar-active)]"
                : "text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)]"
            }`}
            aria-label={language === "fa" ? "باز و بسته کردن پنل عکس" : "Toggle Image Studio panel"}
            title={language === "fa" ? "پنل تولید تصویر (Pony / BigLust)" : "Image Studio panel (Pony / BigLust)"}
          >
            {isImageStudioOpen ? (
              <PanelRightClose className="w-[18px] h-[18px]" strokeWidth={1.7} />
            ) : (
              <PanelRight className="w-[18px] h-[18px]" strokeWidth={1.7} />
            )}
          </button>
        )}
      </div>
    </header>
  );
};

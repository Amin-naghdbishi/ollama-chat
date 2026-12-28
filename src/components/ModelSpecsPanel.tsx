import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, ExternalLink } from "lucide-react";
import {
  OllamaModel,
  ConnectionStatus,
  LiveGenerationMetrics,
  AppSettings,
  Conversation,
  OllamaModelShowInfo,
} from "../types";
import { OllamaApi, detectModelCapabilities } from "../services/ollamaApi";

interface ModelSpecsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  selectedModel: string | null;
  modelObj?: OllamaModel;
  settings: AppSettings;
  connectionStatus: ConnectionStatus;
  liveMetrics?: LiveGenerationMetrics;
  activeConversation?: Conversation;
  onOpenModelDetailsFull?: (modelName: string) => void;
  onOpenContextExplorer?: () => void;
}

export const ModelSpecsPanel: React.FC<ModelSpecsPanelProps> = ({
  isOpen,
  onClose,
  selectedModel,
  modelObj,
  settings,
  connectionStatus,
  liveMetrics,
  activeConversation,
  onOpenModelDetailsFull,
  onOpenContextExplorer,
}) => {
  const [showInfo, setShowInfo] = useState<OllamaModelShowInfo | null>(null);

  useEffect(() => {
    if (!isOpen || !selectedModel || !connectionStatus.isConnected) {
      return;
    }

    let isMounted = true;
    OllamaApi.fetchModelInfo(settings, selectedModel)
      .then((info) => {
        if (isMounted) {
          setShowInfo(info);
        }
      })
      .catch(() => {
        // Rely on existing modelObj metadata
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, selectedModel, connectionStatus.isConnected, settings.endpoint]);

  if (!selectedModel) {
    return null;
  }

  const capabilities = detectModelCapabilities(selectedModel, showInfo, modelObj);
  const parameterSize =
    modelObj?.details?.parameter_size ||
    showInfo?.details?.parameter_size ||
    capabilities.parameterSize ||
    "—";
  const quantization =
    modelObj?.details?.quantization_level ||
    showInfo?.details?.quantization_level ||
    capabilities.quantization ||
    "—";
  const format =
    modelObj?.details?.format || showInfo?.details?.format || "GGUF";

  const formattedFileSize = modelObj?.size
    ? modelObj.size > 1024 * 1024 * 1024
      ? `${(modelObj.size / (1024 * 1024 * 1024)).toFixed(1)} GB`
      : `${(modelObj.size / (1024 * 1024)).toFixed(0)} MB`
    : "—";

  const isGenerating = Boolean(liveMetrics?.isGenerating);
  const tokPerSec = liveMetrics?.tokensPerSec;
  const hasTokPerSec = typeof tokPerSec === "number" && tokPerSec > 0;
  const generatedTokens = liveMetrics?.generatedTokens;
  const elapsedMs = liveMetrics?.elapsedMs;

  const currentCtxLimit = settings.numCtx || 8192;
  const currentUsedTokens = (activeConversation?.messages || []).reduce(
    (acc, m) =>
      acc + Math.ceil((m.content.length + (m.thinkingContent?.length || 0)) / 3.8),
    0
  );
  const contextPercentage = Math.min(
    100,
    Math.round((currentUsedTokens / currentCtxLimit) * 100)
  );

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          id="model-specs-panel"
          key="model-specs-panel"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="overflow-hidden border-b border-[var(--border)] bg-[var(--sidebar-bg)] shrink-0 select-none z-10"
        >
          <div
            dir="ltr"
            className="max-w-7xl mx-auto px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 text-[11.5px] font-mono tabular-nums text-[var(--text-3)]"
          >
            {/* Model Identity & Specs */}
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1 min-w-0">
              <span
                className="font-medium text-[var(--text)] truncate max-w-[160px] sm:max-w-[220px]"
                title={selectedModel}
              >
                {selectedModel}
              </span>
              <span className="uppercase">{format}</span>
              <span>
                Params{" "}
                <strong className="font-medium text-[var(--text-2)]">
                  {parameterSize}
                </strong>
              </span>
              <span>
                Quant{" "}
                <strong className="font-medium text-[var(--text-2)]">
                  {quantization}
                </strong>
              </span>
              {formattedFileSize !== "—" && (
                <span className="hidden md:inline">
                  Size{" "}
                  <strong className="font-medium text-[var(--text-2)]">
                    {formattedFileSize}
                  </strong>
                </span>
              )}
              {(capabilities.supportsVision ||
                capabilities.supportsThinking === "supported") && (
                <span className="hidden lg:inline text-[var(--text-3)]">
                  {[
                    capabilities.supportsVision ? "Vision" : null,
                    capabilities.supportsThinking === "supported"
                      ? "Reasoning"
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </div>

            {/* Runtime Metrics */}
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
              <span
                className={
                  isGenerating ? "text-[var(--accent)]" : "text-[var(--text-3)]"
                }
              >
                {isGenerating ? "Generating" : "Idle"}
              </span>

              <span>
                Speed{" "}
                <strong className="font-medium text-[var(--text-2)]">
                  {hasTokPerSec ? `${tokPerSec!.toFixed(1)} tok/s` : "—"}
                </strong>
              </span>

              {typeof generatedTokens === "number" && generatedTokens > 0 && (
                <span className="hidden sm:inline">
                  Gen{" "}
                  <strong className="font-medium text-[var(--text-2)]">
                    {generatedTokens} tok
                  </strong>
                </span>
              )}

              {typeof elapsedMs === "number" && elapsedMs > 0 && (
                <span className="hidden sm:inline">
                  {(elapsedMs / 1000).toFixed(1)}s
                </span>
              )}

              <button
                type="button"
                onClick={onOpenContextExplorer}
                disabled={!onOpenContextExplorer}
                className={`flex items-center gap-1.5 ${
                  onOpenContextExplorer
                    ? "cursor-pointer hover:text-[var(--text)] transition-colors"
                    : "cursor-default"
                }`}
                title={
                  onOpenContextExplorer ? "Open Context Explorer" : undefined
                }
              >
                <span className="hidden md:inline">Ctx</span>
                <span className="text-[var(--text-2)]">
                  {currentUsedTokens.toLocaleString()} /{" "}
                  {(currentCtxLimit / 1024).toFixed(0)}k
                </span>
                <span className="w-12 h-1 bg-[var(--surface-active)] rounded-full overflow-hidden inline-block">
                  <span
                    className={`block h-full transition-all duration-200 ${
                      contextPercentage > 85
                        ? "bg-[var(--danger)]"
                        : contextPercentage > 60
                        ? "bg-[var(--warning-token)]"
                        : "bg-[var(--accent)]"
                    }`}
                    style={{ width: `${contextPercentage}%` }}
                  />
                </span>
              </button>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1.5 shrink-0 ms-auto sm:ms-0">
              {onOpenModelDetailsFull && (
                <button
                  type="button"
                  onClick={() => onOpenModelDetailsFull(selectedModel)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  title="View full model details and Modelfile"
                >
                  <span className="hidden xl:inline font-sans-ui text-[12px]">
                    {settings.language === "fa" ? "جزئیات" : "Details"}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.6} />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                title={settings.language === "fa" ? "بستن مشخصات مدل" : "Close model specs"}
                aria-label={settings.language === "fa" ? "بستن مشخصات مدل" : "Close Model Specs"}
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

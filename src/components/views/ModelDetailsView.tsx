import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  Copy,
  Check,
  Play,
  CheckCircle2,
  XCircle,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import { OllamaModel, OllamaModelShowInfo, AppSettings, ModelTestResult } from "../../types";
import { formatBytes } from "../../lib/formatters";
import { OllamaApi, detectModelCapabilities } from "../../services/ollamaApi";

interface ModelDetailsViewProps {
  modelName: string;
  models: OllamaModel[];
  settings: AppSettings;
  onBack: () => void;
  onSelectModel: (modelName: string) => void;
  isSelected: boolean;
  onOpenModelProfile: (modelName: string) => void;
}

export const ModelDetailsView: React.FC<ModelDetailsViewProps> = ({
  modelName,
  models,
  settings,
  onBack,
  onSelectModel,
  isSelected,
  onOpenModelProfile,
}) => {
  const [modelDetails, setModelDetails] = useState<OllamaModelShowInfo | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(true);
  const [testResult, setTestResult] = useState<ModelTestResult | null>(null);
  const [isTestingModel, setIsTestingModel] = useState(false);
  const [copiedModelfile, setCopiedModelfile] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "modelfile" | "template" | "tests">("overview");

  const currentModelObj = models.find((m) => m.name === modelName || m.model === modelName);

  useEffect(() => {
    setIsLoadingDetails(true);
    setTestResult(null);
    setCopiedModelfile(false);

    OllamaApi.fetchModelInfo(settings, modelName)
      .then((info) => setModelDetails(info))
      .catch((err) => {
        console.warn("Could not fetch detailed model info from Ollama:", err);
      })
      .finally(() => setIsLoadingDetails(false));
  }, [modelName, settings]);

  const capabilities = detectModelCapabilities(modelName, modelDetails, currentModelObj);

  const handleCopyModelfile = () => {
    if (modelDetails?.modelfile) {
      navigator.clipboard.writeText(modelDetails.modelfile);
      setCopiedModelfile(true);
      setTimeout(() => setCopiedModelfile(false), 2000);
    }
  };

  const handleRunDiagnosticTest = async () => {
    setIsTestingModel(true);
    try {
      const res = await OllamaApi.testModel(settings, modelName, modelDetails, currentModelObj);
      setTestResult(res);
    } catch (err) {
      console.error("Test model failed:", err);
    } finally {
      setIsTestingModel(false);
    }
  };

  const paramSize = currentModelObj?.details?.parameter_size || modelDetails?.details?.parameter_size || "Not specified";
  const quantLevel = currentModelObj?.details?.quantization_level || modelDetails?.details?.quantization_level || "Not specified";
  const family = currentModelObj?.details?.family || modelDetails?.details?.family || "Not specified";
  const families = currentModelObj?.details?.families || modelDetails?.details?.families || [];
  const format = currentModelObj?.details?.format || modelDetails?.details?.format || "GGUF";
  const fileSize = currentModelObj?.size ? formatBytes(currentModelObj.size) : "Not available";
  const digest = currentModelObj?.digest || "Not available";

  return (
    <div className="settings-canvas flex-1 flex flex-col h-full overflow-hidden bg-[var(--canvas)] text-[var(--text)] font-sans-ui">
      <header className="settings-header h-14 border-b border-[var(--border-subtle-token)] px-4 sm:px-6 flex items-center justify-between shrink-0 bg-[var(--canvas)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-control)] text-[13px] font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" strokeWidth={1.6} />
            <span>Back</span>
          </button>

          <span className="h-4 w-px bg-[var(--border-subtle-token)] hidden sm:block" />

          <h1 dir="ltr" className="font-mono text-[14px] font-medium text-[var(--text)] truncate">
            {modelName}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenModelProfile(modelName)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.6} />
            <span className="hidden sm:inline">Parameters</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectModel(modelName);
              onBack();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 transition-all cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" strokeWidth={1.8} />
            <span>{isSelected ? "Active" : "Use model"}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-7 sm:px-10 sm:py-10 custom-scrollbar">
        <div className="max-w-[var(--settings-max-width)] mx-auto space-y-8">
          {/* Summary Heading */}
          <header className="space-y-1">
            <h2 dir="ltr" className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em] break-all">
              {modelName}
            </h2>
            <p className="text-[13.5px] text-[var(--text-3)] tabular-nums">
              {paramSize} · {quantLevel} · {fileSize} · <span className="capitalize">{family}</span>
            </p>
          </header>

          {/* Underline Tabs */}
          <div className="flex items-center gap-6 border-b border-[var(--border-subtle-token)] overflow-x-auto">
            {(
              [
                { id: "overview", label: "Specifications" },
                { id: "modelfile", label: "Modelfile" },
                { id: "template", label: "Template" },
                { id: "tests", label: "Diagnostics" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`pb-2.5 -mb-px border-b text-[14px] whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? "border-[var(--text)] text-[var(--text)] font-medium"
                    : "border-transparent text-[var(--text-3)] hover:text-[var(--text)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "overview" && (
            <div className="divide-y divide-[var(--border-subtle-token)] text-[14px]">
              {[
                { label: "Model ID", value: modelName, mono: true },
                { label: "Format", value: format },
                { label: "Architecture", value: family, cap: true },
                ...(families.length > 1 ? [{ label: "Related families", value: families.join(", ") }] : []),
                { label: "Parameters", value: paramSize },
                { label: "Quantization", value: quantLevel },
                { label: "File size", value: fileSize },
                {
                  label: "Vision",
                  value: capabilities.supportsVision ? "Supported" : "Text only",
                },
                {
                  label: "Reasoning (<think>)",
                  value: capabilities.supportsThinking === "supported" ? "Supported" : "Standard output",
                },
                { label: "Digest", value: digest, mono: true, breakAll: true },
              ].map((row) => (
                <div key={row.label} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 py-3.5">
                  <span className="text-[var(--text-3)] shrink-0">{row.label}</span>
                  <span
                    dir="ltr"
                    className={`text-[var(--text)] ${row.mono ? "font-mono text-[12.5px]" : ""} ${
                      row.cap ? "capitalize" : ""
                    } ${row.breakAll ? "break-all sm:max-w-[65%] sm:text-end" : ""}`}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {activeTab === "modelfile" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[13.5px] font-medium text-[var(--text-2)]">Ollama Modelfile</span>
                {modelDetails?.modelfile && (
                  <button
                    type="button"
                    onClick={handleCopyModelfile}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[12.5px] text-[var(--text-2)] hover:text-[var(--text)] transition-colors cursor-pointer"
                  >
                    {copiedModelfile ? (
                      <Check className="w-3.5 h-3.5 text-[var(--success-token)]" strokeWidth={1.8} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.6} />
                    )}
                    <span>{copiedModelfile ? "Copied" : "Copy"}</span>
                  </button>
                )}
              </div>

              {isLoadingDetails ? (
                <div className="py-10 flex items-center justify-center gap-2 text-[13px] text-[var(--text-3)]">
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} />
                  <span>Loading modelfile...</span>
                </div>
              ) : modelDetails?.modelfile ? (
                <pre
                  dir="ltr"
                  className="force-ltr p-4 rounded-[var(--radius-card)] bg-[var(--code-bg)] border border-[var(--code-border)] text-[12.5px] font-mono text-[var(--code-text)] overflow-x-auto whitespace-pre-wrap leading-relaxed max-h-96 custom-scrollbar"
                >
                  {modelDetails.modelfile}
                </pre>
              ) : (
                <p className="py-8 text-center text-[13.5px] text-[var(--text-3)]">
                  Modelfile content not returned by the server.
                </p>
              )}
            </div>
          )}

          {activeTab === "template" && (
            <div className="space-y-3">
              <span className="text-[13.5px] font-medium text-[var(--text-2)] block">
                Prompt formatting template
              </span>
              {isLoadingDetails ? (
                <div className="py-10 flex items-center justify-center gap-2 text-[13px] text-[var(--text-3)]">
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} />
                  <span>Loading template...</span>
                </div>
              ) : modelDetails?.template ? (
                <pre
                  dir="ltr"
                  className="force-ltr p-4 rounded-[var(--radius-card)] bg-[var(--code-bg)] border border-[var(--code-border)] text-[12.5px] font-mono text-[var(--code-text)] overflow-x-auto whitespace-pre-wrap leading-relaxed max-h-96 custom-scrollbar"
                >
                  {modelDetails.template}
                </pre>
              ) : (
                <p className="py-8 text-center text-[13.5px] text-[var(--text-3)]">
                  Default Ollama template is used.
                </p>
              )}
            </div>
          )}

          {activeTab === "tests" && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[13.5px] text-[var(--text-3)]">
                  Check basic response, streaming latency, reasoning blocks, and vision.
                </p>
                <button
                  type="button"
                  onClick={handleRunDiagnosticTest}
                  disabled={isTestingModel}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 disabled:opacity-50 transition-all cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  {isTestingModel ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.6} />
                  ) : (
                    <Play className="w-3.5 h-3.5" strokeWidth={1.6} />
                  )}
                  <span>{isTestingModel ? "Running..." : "Run tests"}</span>
                </button>
              </div>

              {testResult ? (
                <div className="divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)] text-[13.5px]">
                  <div className="flex items-center justify-between py-3.5">
                    <div className="flex items-center gap-2.5">
                      {testResult.basicChat.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--success-token)]" strokeWidth={1.6} />
                      ) : (
                        <XCircle className="w-4 h-4 text-[var(--danger)]" strokeWidth={1.6} />
                      )}
                      <span>Basic generation</span>
                    </div>
                    <span className="font-mono text-[12.5px] tabular-nums text-[var(--text-3)]">
                      {testResult.basicChat.durationMs ? `${testResult.basicChat.durationMs} ms` : "—"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-3.5">
                    <div className="flex items-center gap-2.5">
                      {testResult.streaming.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--success-token)]" strokeWidth={1.6} />
                      ) : (
                        <XCircle className="w-4 h-4 text-[var(--danger)]" strokeWidth={1.6} />
                      )}
                      <span>Token streaming</span>
                    </div>
                    <span className="font-mono text-[12.5px] tabular-nums text-[var(--text-3)]">
                      {testResult.streaming.durationMs ? `${testResult.streaming.durationMs} ms` : "—"}
                    </span>
                  </div>

                  {testResult.thinkingOn && (
                    <div className="flex items-center justify-between py-3.5">
                      <span>Reasoning block</span>
                      <span className="text-[13px] text-[var(--text-3)]">
                        {testResult.thinkingOn.producedThinking ? "Verified" : "Skipped"}
                      </span>
                    </div>
                  )}

                  {testResult.vision && (
                    <div className="flex items-center justify-between py-3.5">
                      <div className="flex items-center gap-2.5">
                        {testResult.vision.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-[var(--success-token)]" strokeWidth={1.6} />
                        ) : (
                          <XCircle className="w-4 h-4 text-[var(--danger)]" strokeWidth={1.6} />
                        )}
                        <span>Vision encoder</span>
                      </div>
                      <span className="text-[13px] text-[var(--text-3)]">
                        {testResult.vision.passed ? "Passed" : "Failed"}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="py-10 text-center text-[13.5px] text-[var(--text-3)] border-t border-[var(--border-subtle-token)]">
                  Click &ldquo;Run tests&rdquo; to verify latency and capabilities for {modelName}.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

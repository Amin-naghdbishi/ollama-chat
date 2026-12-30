import React, { useState } from "react";
import { ArrowLeft, AlertCircle, Copy, Check, RefreshCw, CheckCircle2 } from "lucide-react";
import { AppSettings, ConnectionStatus } from "../../types";

interface TroubleshooterViewProps {
  settings: AppSettings;
  connectionStatus: ConnectionStatus;
  onRefreshConnection: () => void;
  onBack: () => void;
}

export const TroubleshooterView: React.FC<TroubleshooterViewProps> = ({
  connectionStatus,
  onRefreshConnection,
  onBack,
}) => {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const troubleshootingSteps = [
    {
      title: "Start Ollama",
      description: "Open your terminal and run the following command to launch the local server:",
      command: "ollama serve",
    },
    {
      title: "Allow browser access (CORS)",
      description: "If requests from the web client are blocked, start Ollama with CORS enabled:",
      command: 'OLLAMA_ORIGINS="*" ollama serve',
    },
    {
      title: "Install a model",
      description: "If no models are installed yet, pull a lightweight model to get started:",
      command: "ollama run llama3.2",
    },
  ];

  return (
    <div className="settings-canvas flex-1 flex flex-col h-full overflow-hidden bg-[var(--canvas)] text-[var(--text)] font-sans-ui">
      <header className="settings-header h-14 border-b border-[var(--border-subtle-token)] px-4 sm:px-6 flex items-center justify-between shrink-0 bg-[var(--canvas)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-control)] text-[13px] font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            title="Return to previous view"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" strokeWidth={1.6} />
            <span>Back</span>
          </button>

          <span className="h-4 w-px bg-[var(--border-subtle-token)]" />

          <h1 className="font-serif-display text-[19px] font-medium text-[var(--text)] truncate">
            Connection troubleshooter
          </h1>
        </div>

        <button
          type="button"
          onClick={onRefreshConnection}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text)] transition-colors cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${connectionStatus.isChecking ? "animate-spin" : ""}`}
            strokeWidth={1.6}
          />
          <span>Retry</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-8 sm:px-10 sm:py-10 custom-scrollbar">
        <div className="max-w-[var(--settings-max-width)] mx-auto space-y-8">
          <header className="space-y-1">
            <h2 className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em]">
              {connectionStatus.isConnected ? "Ollama is connected" : "Ollama is not running"}
            </h2>
            <p className="text-[14px] text-[var(--text-3)]">
              {connectionStatus.isConnected
                ? "Your local server is reachable and ready to chat."
                : "Follow the steps below to start the server or check your connection settings."}
            </p>
          </header>

          {/* Calm status summary */}
          <div
            className={`flex items-start gap-3 p-4 rounded-[var(--radius-card)] border ${
              connectionStatus.isConnected
                ? "border-[var(--border)] bg-[var(--surface)]"
                : "border-[var(--danger)]/35 bg-[var(--danger-soft)]"
            }`}
          >
            {connectionStatus.isConnected ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[var(--success-token)]" strokeWidth={1.6} />
            ) : (
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[var(--danger)]" strokeWidth={1.6} />
            )}
            <div className="min-w-0 space-y-0.5">
              <div className="text-[14px] font-medium text-[var(--text)] break-all" dir="ltr">
                {connectionStatus.endpoint}
              </div>
              <p className="text-[13px] text-[var(--text-2)]">
                {connectionStatus.isConnected
                  ? "Service responded normally."
                  : connectionStatus.error || "The server is offline or refusing connections."}
              </p>
            </div>
          </div>

          {/* Setup steps with hairline dividers */}
          <section className="divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
            {troubleshootingSteps.map((step, idx) => (
              <div key={idx} className="py-5 space-y-2.5">
                <div className="space-y-0.5">
                  <h3 className="text-[14.5px] font-medium text-[var(--text)]">
                    {idx + 1}. {step.title}
                  </h3>
                  <p className="text-[13.5px] text-[var(--text-3)]">{step.description}</p>
                </div>

                <div
                  dir="ltr"
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] font-mono text-[13px] text-[var(--text)]"
                >
                  <code className="truncate">{step.command}</code>
                  <button
                    type="button"
                    onClick={() => handleCopy(step.command, idx)}
                    className="p-1.5 rounded-[6px] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
                    title="Copy command"
                    aria-label={`Copy ${step.command}`}
                  >
                    {copiedIndex === idx ? (
                      <Check className="w-3.5 h-3.5 text-[var(--success-token)]" strokeWidth={1.8} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.6} />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
};

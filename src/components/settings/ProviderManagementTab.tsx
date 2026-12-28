import React, { useState } from "react";
import {
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Eye,
  EyeOff,
  X,
} from "lucide-react";
import { AIProvider, AppSettings, ConnectionStatus, ProviderType } from "../../types";
import { ProviderService } from "../../services/providerService";

interface ProviderManagementTabProps {
  settings: AppSettings;
  providers: AIProvider[];
  onProvidersChange: (providers: AIProvider[]) => void;
  onRefreshModels: () => void;
}

export const ProviderManagementTab: React.FC<ProviderManagementTabProps> = ({
  settings,
  providers,
  onProvidersChange,
  onRefreshModels,
}) => {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<AIProvider | null>(null);
  const [providerToDelete, setProviderToDelete] = useState<AIProvider | null>(null);

  const [testingStatus, setTestingStatus] = useState<Record<string, ConnectionStatus | "loading">>({});

  const [formType, setFormType] = useState<ProviderType>("ollama");
  const [formName, setFormName] = useState("");
  const [formEndpoint, setFormEndpoint] = useState("");
  const [formApiKey, setFormApiKey] = useState("");
  const [formOrgId, setFormOrgId] = useState("");
  const [formConnectionMode, setFormConnectionMode] = useState<"proxy" | "direct">("proxy");
  const [showApiKey, setShowApiKey] = useState(false);
  const [formTestResult, setFormTestResult] = useState<ConnectionStatus | null>(null);
  const [isTestingForm, setIsTestingForm] = useState(false);

  const resetForm = (type: ProviderType = "ollama") => {
    setFormType(type);
    setFormTestResult(null);
    setShowApiKey(false);

    if (type === "ollama") {
      setFormName("Ollama Server");
      setFormEndpoint("http://127.0.0.1:11434");
    } else if (type === "gemini") {
      setFormName("Google Gemini (AI Studio)");
      setFormEndpoint("https://generativelanguage.googleapis.com/v1beta/openai");
    } else if (type === "openrouter") {
      setFormName("OpenRouter");
      setFormEndpoint("https://openrouter.ai/api/v1");
    } else if (type === "openai") {
      setFormName("OpenAI-Compatible Server");
      setFormEndpoint("https://api.openai.com/v1");
    } else {
      setFormName("Custom LLM Gateway");
      setFormEndpoint("http://127.0.0.1:1234/v1");
    }
    setFormApiKey("");
    setFormOrgId("");
    setFormConnectionMode("proxy");
  };

  const handleOpenAddModal = (type: ProviderType = "ollama") => {
    resetForm(type);
    setIsAddModalOpen(true);
  };

  const handleOpenEditModal = (provider: AIProvider) => {
    setEditingProvider(provider);
    setFormType(provider.type);
    setFormName(provider.name);
    setFormEndpoint(provider.endpoint);
    setFormApiKey(provider.apiKey || "");
    setFormOrgId(provider.organizationId || "");
    setFormConnectionMode(provider.connectionMode || "proxy");
    setShowApiKey(false);
    setFormTestResult(null);
  };

  const handleTestSpecificProvider = async (provider: AIProvider) => {
    setTestingStatus((prev) => ({ ...prev, [provider.id]: "loading" }));
    const result = await ProviderService.testConnection(provider, settings);
    setTestingStatus((prev) => ({ ...prev, [provider.id]: result }));

    ProviderService.updateProvider(provider.id, {
      status: result.isConnected ? "connected" : "error",
      lastChecked: Date.now(),
      lastError: result.error,
    });
    onProvidersChange(ProviderService.getProviders());
  };

  const handleTestModalForm = async () => {
    setIsTestingForm(true);
    setFormTestResult(null);

    const tempProvider: AIProvider = {
      id: "temp-test",
      name: formName || "Test Provider",
      type: formType,
      endpoint: formEndpoint.trim(),
      apiKey: formApiKey.trim() || undefined,
      organizationId: formOrgId.trim() || undefined,
      isEnabled: true,
      connectionMode: formConnectionMode,
      capabilities: {
        chat: true,
        streaming: true,
        modelListing: true,
        modelDiscovery: formType === "ollama",
        modelDownload: formType === "ollama",
        modelDeletion: formType === "ollama",
        vision: true,
        thinking: true,
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const result = await ProviderService.testConnection(tempProvider, settings);
    setIsTestingForm(false);
    setFormTestResult(result);
  };

  const handleSaveAddProvider = () => {
    if (!formEndpoint.trim()) return;

    ProviderService.addProvider({
      name: formName.trim() || `${formType.toUpperCase()} Provider`,
      type: formType,
      endpoint: formEndpoint.trim(),
      apiKey: formApiKey.trim() || undefined,
      organizationId: formOrgId.trim() || undefined,
      isEnabled: true,
      connectionMode: formConnectionMode,
      capabilities: {
        chat: true,
        streaming: true,
        modelListing: true,
        modelDiscovery: formType === "ollama",
        modelDownload: formType === "ollama",
        modelDeletion: formType === "ollama",
        vision: true,
        thinking: true,
      },
      status: formTestResult
        ? formTestResult.isConnected
          ? "connected"
          : "error"
        : "disconnected",
      lastError: formTestResult?.isConnected ? undefined : formTestResult?.error,
      lastChecked: formTestResult ? Date.now() : undefined,
    });

    onProvidersChange(ProviderService.getProviders());
    setIsAddModalOpen(false);
    onRefreshModels();
  };

  const handleSaveEditProvider = () => {
    if (!editingProvider || !formEndpoint.trim()) return;

    ProviderService.updateProvider(editingProvider.id, {
      name: formName.trim() || editingProvider.name,
      type: formType,
      endpoint: formEndpoint.trim(),
      apiKey: formApiKey.trim() || undefined,
      organizationId: formOrgId.trim() || undefined,
      connectionMode: formConnectionMode,
    });

    onProvidersChange(ProviderService.getProviders());
    setEditingProvider(null);
    onRefreshModels();
  };

  const handleToggleProvider = (id: string, isEnabled: boolean) => {
    ProviderService.updateProvider(id, { isEnabled });
    onProvidersChange(ProviderService.getProviders());
    onRefreshModels();
  };

  const handleDeleteConfirm = () => {
    if (!providerToDelete) return;
    ProviderService.deleteProvider(providerToDelete.id);
    onProvidersChange(ProviderService.getProviders());
    setProviderToDelete(null);
    onRefreshModels();
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[var(--border-subtle-token)]">
        <div className="space-y-1">
          <h2 className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em]">
            Providers
          </h2>
          <p className="text-[14px] text-[var(--text-3)]">
            Connect local runtimes and OpenAI-compatible endpoints.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleOpenAddModal("ollama")}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={1.8} />
          <span>Add provider</span>
        </button>
      </header>

      {/* Provider rows with thin dividers */}
      <div className="divide-y divide-[var(--border-subtle-token)]">
        {providers.map((provider) => {
          const test = testingStatus[provider.id];
          const isTesting = test === "loading";
          const status =
            typeof test === "object"
              ? test.isConnected
                ? "connected"
                : "error"
              : provider.status || "disconnected";

          return (
            <div
              key={provider.id}
              className={`py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-opacity ${
                provider.isEnabled ? "opacity-100" : "opacity-55"
              }`}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14.5px] font-medium text-[var(--text)]">{provider.name}</span>
                  <span className="text-[12px] text-[var(--text-3)] uppercase">{provider.type}</span>
                  {provider.isDefault && (
                    <span className="text-[12px] text-[var(--text-3)]">· Default</span>
                  )}
                  <span
                    className={`text-[12px] ${
                      status === "connected"
                        ? "text-[var(--success-token)]"
                        : status === "error"
                        ? "text-[var(--danger)]"
                        : "text-[var(--text-3)]"
                    }`}
                  >
                    · {status === "connected" ? "Online" : status === "error" ? "Offline" : "Inactive"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--text-3)]">
                  <span dir="ltr" className="font-mono truncate max-w-xs sm:max-w-md">
                    {provider.endpoint}
                  </span>
                  {provider.modelCount !== undefined && <span>· {provider.modelCount} models</span>}
                  {provider.apiKey && <span>· API key set</span>}
                </div>
                {status === "error" && (typeof test === "object" ? test.error : provider.lastError) && (
                  <p className="text-[12px] text-[var(--danger)] break-words max-w-xl">
                    {typeof test === "object" ? test.error : provider.lastError}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  role="switch"
                  aria-checked={provider.isEnabled}
                  aria-label={`Toggle ${provider.name}`}
                  onClick={() => handleToggleProvider(provider.id, !provider.isEnabled)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer me-1 ${
                    provider.isEnabled
                      ? "bg-[var(--accent)] border-[var(--accent)]"
                      : "bg-[var(--surface-raised)] border-[var(--border-strong-token)]"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                      provider.isEnabled
                        ? "translate-x-[18px] rtl:-translate-x-[18px] bg-[var(--accent-ink)]"
                        : "translate-x-[2px] rtl:-translate-x-[2px] bg-[var(--text-2)]"
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => handleTestSpecificProvider(provider)}
                  disabled={isTesting}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[12.5px] text-[var(--text-2)] hover:text-[var(--text)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? "animate-spin" : ""}`} strokeWidth={1.6} />
                  <span>Test</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenEditModal(provider)}
                  className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  title="Edit provider"
                  aria-label={`Edit ${provider.name}`}
                >
                  <Edit2 className="w-4 h-4" strokeWidth={1.6} />
                </button>

                {!provider.isDefault && (
                  <button
                    type="button"
                    onClick={() => setProviderToDelete(provider)}
                    className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer"
                    title="Delete provider"
                    aria-label={`Delete ${provider.name}`}
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Modal */}
      {(isAddModalOpen || editingProvider) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] animate-fadeIn"
          onClick={() => {
            setIsAddModalOpen(false);
            setEditingProvider(null);
          }}
        >
          <div
            className="w-full max-w-lg rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle-token)]">
              <h3 className="font-serif-display text-[20px] font-medium text-[var(--text)]">
                {editingProvider ? `Edit ${editingProvider.name}` : "Add provider"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingProvider(null);
                }}
                className="p-1 rounded-[6px] text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </div>

            {!editingProvider && (
              <div className="space-y-1.5">
                <span className="text-[13px] font-medium text-[var(--text-2)] block">Type</span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { id: "ollama", label: "Ollama" },
                    { id: "gemini", label: "Gemini" },
                    { id: "openai", label: "OpenAI" },
                    { id: "openrouter", label: "OpenRouter" },
                    { id: "custom", label: "Custom" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => resetForm(item.id as ProviderType)}
                      className={`px-3 py-2 rounded-[var(--radius-control)] text-[13px] border transition-colors cursor-pointer ${
                        formType === item.id
                          ? "bg-[var(--surface-active)] border-[var(--border-strong-token)] text-[var(--text)] font-medium"
                          : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text)]"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-4">
              <label className="block space-y-1">
                <span className="text-[13px] font-medium text-[var(--text-2)]">Name</span>
                <input
                  type="text"
                  dir="auto"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="My Local Ollama"
                  className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[14px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[13px] font-medium text-[var(--text-2)]">Base URL</span>
                <input
                  type="text"
                  dir="ltr"
                  value={formEndpoint}
                  onChange={(e) => setFormEndpoint(e.target.value)}
                  placeholder={
                    formType === "ollama"
                      ? "http://127.0.0.1:11434"
                      : formType === "gemini"
                      ? "https://generativelanguage.googleapis.com/v1beta/openai"
                      : formType === "openrouter"
                      ? "https://openrouter.ai/api/v1"
                      : "http://127.0.0.1:8000/v1"
                  }
                  className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 font-mono text-[13px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[13px] font-medium text-[var(--text-2)]">
                  API key {formType === "ollama" ? "(optional)" : ""}
                </span>
                <div className="relative">
                  <input
                    type={showApiKey ? "text" : "password"}
                    dir="ltr"
                    value={formApiKey}
                    onChange={(e) => setFormApiKey(e.target.value)}
                    placeholder={
                      formType === "gemini"
                        ? "AIza..."
                        : formType === "openrouter"
                        ? "sk-or-v1-..."
                        : "Leave empty if not required"
                    }
                    className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 pe-10 font-mono text-[13px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                    aria-label={showApiKey ? "Hide API key" : "Show API key"}
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" strokeWidth={1.6} /> : <Eye className="w-4 h-4" strokeWidth={1.6} />}
                  </button>
                </div>
                {formType === "gemini" && (
                  <p className="text-[12px] text-[var(--text-3)] pt-1 leading-relaxed">
                    Get a free API key from{" "}
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--accent)] underline underline-offset-2 hover:opacity-85"
                    >
                      Google AI Studio
                    </a>
                    , then click <span className="text-[var(--text-2)] font-medium">Test connection</span> to verify and load Gemini models.
                  </p>
                )}
              </label>

              {formType === "openai" && (
                <label className="block space-y-1">
                  <span className="text-[13px] font-medium text-[var(--text-2)]">Organization ID (optional)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={formOrgId}
                    onChange={(e) => setFormOrgId(e.target.value)}
                    placeholder="org-..."
                    className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 font-mono text-[13px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                  />
                </label>
              )}
            </div>

            {formTestResult && (
              <div
                className={`p-3 rounded-[var(--radius-control)] border text-[13px] ${
                  formTestResult.isConnected
                    ? "bg-[var(--surface)] border-[var(--border)] text-[var(--text)]"
                    : "bg-[var(--danger-soft)] border-[var(--danger)]/35 text-[var(--danger)]"
                }`}
              >
                <div className="flex items-center gap-2 font-medium">
                  {formTestResult.isConnected ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--success-token)]" strokeWidth={1.6} />
                  ) : (
                    <XCircle className="w-4 h-4 text-[var(--danger)]" strokeWidth={1.6} />
                  )}
                  <span>{formTestResult.isConnected ? "Connected" : "Connection failed"}</span>
                </div>
                {formTestResult.version && (
                  <p className="mt-1 text-[12px] text-[var(--text-3)]">{formTestResult.version}</p>
                )}
                {formTestResult.error && (
                  <p className="mt-1 text-[12px] opacity-90">{formTestResult.error}</p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle-token)]">
              <button
                type="button"
                onClick={handleTestModalForm}
                disabled={isTestingForm || !formEndpoint.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text)] transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isTestingForm ? "animate-spin" : ""}`} strokeWidth={1.6} />
                <span>Test connection</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setEditingProvider(null);
                  }}
                  className="px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={editingProvider ? handleSaveEditProvider : handleSaveAddProvider}
                  disabled={!formEndpoint.trim()}
                  className="px-4 py-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 disabled:opacity-45 cursor-pointer"
                >
                  {editingProvider ? "Save" : "Add provider"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {providerToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] animate-fadeIn"
          onClick={() => setProviderToDelete(null)}
        >
          <div
            className="w-full max-w-md rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-[15px] font-medium text-[var(--text)]">
                Remove {providerToDelete.name}?
              </h3>
              <p className="text-[13px] text-[var(--text-2)] leading-relaxed">
                Models from{" "}
                <span dir="ltr" className="font-mono text-[var(--text)]">
                  {providerToDelete.endpoint}
                </span>{" "}
                will no longer appear in your model selector.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProviderToDelete(null)}
                className="px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="px-3.5 py-1.5 rounded-[var(--radius-control)] bg-[var(--danger)] text-[var(--danger-ink)] text-[13px] font-medium hover:brightness-105 cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

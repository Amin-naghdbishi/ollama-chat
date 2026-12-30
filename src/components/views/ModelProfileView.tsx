import React, { useState, useEffect } from "react";
import { ArrowLeft, Save, Check, RotateCcw, Info, AlertTriangle } from "lucide-react";
import {
  OllamaModel,
  AppSettings,
  ModelProfileSettings,
  ImageModelProfile,
  ImageAspectRatio,
  ImageQualityPreset,
} from "../../types";
import { Storage } from "../../lib/storage";
import {
  getDefaultImageModelProfile,
  isSdxlCheckpoint,
} from "../../services/imageSettingsService";

interface ModelProfileViewProps {
  modelName: string;
  models: OllamaModel[];
  imageModels?: string[];
  settings: AppSettings;
  onBack: () => void;
  onSaveProfile: (modelName: string, profile: ModelProfileSettings) => void;
  onSaveImageProfile?: (modelName: string, profile: ImageModelProfile) => void;
  onOpenModelDetails: (modelName: string) => void;
}

const Row: React.FC<{
  label: string;
  description?: string;
  control: React.ReactNode;
  noBorder?: boolean;
}> = ({ label, description, control, noBorder }) => (
  <div
    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4 ${
      noBorder ? "" : "border-b border-[var(--border-subtle-token)]"
    }`}
  >
    <div className="min-w-0 space-y-0.5">
      <div className="text-[14px] font-medium text-[var(--text)]">{label}</div>
      {description && <p className="text-[13px] text-[var(--text-3)]">{description}</p>}
    </div>
    <div className="shrink-0">{control}</div>
  </div>
);

export const ModelProfileView: React.FC<ModelProfileViewProps> = ({
  modelName,
  imageModels = [],
  settings,
  onBack,
  onSaveProfile,
  onSaveImageProfile,
  onOpenModelDetails,
}) => {
  const isImageModel =
    imageModels.includes(modelName) ||
    modelName.endsWith(".safetensors") ||
    modelName.endsWith(".ckpt") ||
    modelName.endsWith(".pt") ||
    isSdxlCheckpoint(modelName);

  const isXl = isSdxlCheckpoint(modelName);

  const [profile, setProfile] = useState<ModelProfileSettings>(() => {
    const saved = Storage.getModelProfile(modelName);
    return {
      systemPrompt: saved?.systemPrompt ?? settings.modelSystemPrompts?.[modelName] ?? "",
      temperature: saved?.temperature ?? settings.temperature ?? 0.7,
      topP: saved?.topP ?? settings.topP ?? 0.9,
      topK: saved?.topK ?? 40,
      numCtx: saved?.numCtx ?? settings.numCtx ?? 4096,
      enableThinking: saved?.enableThinking ?? settings.enableThinking ?? true,
      thinkingMode: saved?.thinkingMode ?? settings.thinkingMode ?? "auto",
      repeatPenalty: saved?.repeatPenalty ?? 1.1,
      seed: saved?.seed ?? undefined,
      numPredict: saved?.numPredict ?? -1,
    };
  });

  const [imageProfile, setImageProfile] = useState<ImageModelProfile>(() => {
    const saved = Storage.getImageModelProfile(modelName);
    return saved || getDefaultImageModelProfile(modelName);
  });

  const [hasSavedToast, setHasSavedToast] = useState(false);

  useEffect(() => {
    if (isImageModel) {
      const saved = Storage.getImageModelProfile(modelName);
      setImageProfile(saved || getDefaultImageModelProfile(modelName));
    } else {
      const saved = Storage.getModelProfile(modelName);
      setProfile({
        systemPrompt: saved?.systemPrompt ?? settings.modelSystemPrompts?.[modelName] ?? "",
        temperature: saved?.temperature ?? settings.temperature ?? 0.7,
        topP: saved?.topP ?? settings.topP ?? 0.9,
        topK: saved?.topK ?? 40,
        numCtx: saved?.numCtx ?? settings.numCtx ?? 4096,
        enableThinking: saved?.enableThinking ?? settings.enableThinking ?? true,
        thinkingMode: saved?.thinkingMode ?? settings.thinkingMode ?? "auto",
        repeatPenalty: saved?.repeatPenalty ?? 1.1,
        seed: saved?.seed ?? undefined,
        numPredict: saved?.numPredict ?? -1,
      });
    }
  }, [modelName, settings, isImageModel]);

  const handleSave = () => {
    if (isImageModel) {
      Storage.saveImageModelProfile(modelName, imageProfile);
      onSaveImageProfile?.(modelName, imageProfile);
    } else {
      onSaveProfile(modelName, profile);
    }
    setHasSavedToast(true);
    setTimeout(() => setHasSavedToast(false), 2200);
  };

  const handleResetDefaults = () => {
    if (isImageModel) {
      const defaults = getDefaultImageModelProfile(modelName);
      setImageProfile(defaults);
      Storage.saveImageModelProfile(modelName, defaults);
      onSaveImageProfile?.(modelName, defaults);
    } else {
      const defaults: ModelProfileSettings = {
        systemPrompt: "",
        temperature: 0.7,
        topP: 0.9,
        topK: 40,
        numCtx: 4096,
        enableThinking: true,
        thinkingMode: "auto",
        repeatPenalty: 1.1,
        seed: undefined,
        numPredict: -1,
      };
      setProfile(defaults);
      onSaveProfile(modelName, defaults);
    }
    setHasSavedToast(true);
    setTimeout(() => setHasSavedToast(false), 2200);
  };

  const handleSelectAspectRatio = (ratio: ImageAspectRatio) => {
    let w = imageProfile.width;
    let h = imageProfile.height;

    if (isXl) {
      if (ratio === "square") {
        w = 1024;
        h = 1024;
      } else if (ratio === "portrait") {
        w = 1024;
        h = 1536;
      } else {
        w = 1536;
        h = 1024;
      }
    } else {
      if (ratio === "square") {
        w = 512;
        h = 512;
      } else if (ratio === "portrait") {
        w = 512;
        h = 768;
      } else {
        w = 768;
        h = 512;
      }
    }

    setImageProfile({ ...imageProfile, aspectRatio: ratio, width: w, height: h });
  };

  const handleSelectQualityPreset = (preset: ImageQualityPreset) => {
    const steps = isXl
      ? preset === "highest" ? 50 : preset === "high" ? 35 : 25
      : preset === "highest" ? 40 : preset === "high" ? 30 : 20;
    const cfg = preset === "highest" ? 8.0 : preset === "high" ? 7.5 : 7.0;
    setImageProfile({ ...imageProfile, qualityPreset: preset, steps, cfg });
  };

  const isResolutionHighForSd15 = !isXl && (imageProfile.width > 768 || imageProfile.height > 768);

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
          {!isImageModel && (
            <button
              type="button"
              onClick={() => onOpenModelDetails(modelName)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] transition-colors cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span className="hidden sm:inline">Specs</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 transition-all cursor-pointer"
          >
            {hasSavedToast ? (
              <Check className="w-3.5 h-3.5" strokeWidth={1.8} />
            ) : (
              <Save className="w-3.5 h-3.5" strokeWidth={1.6} />
            )}
            <span>{hasSavedToast ? "Saved" : "Save"}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-7 sm:px-10 sm:py-10 custom-scrollbar">
        <div className="max-w-[var(--settings-max-width)] mx-auto space-y-8">
          <header className="space-y-1 pb-4 border-b border-[var(--border-subtle-token)]">
            <h2 className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em]">
              {isImageModel ? "Image model profile" : "Model profile"}
            </h2>
            <p className="text-[14px] text-[var(--text-3)]">
              {isImageModel
                ? `Default resolution, aspect ratio, and sampling quality for ${modelName}.`
                : `Defaults applied automatically whenever ${modelName} is active.`}
            </p>
          </header>

          {isImageModel ? (
            <div className="space-y-6">
              <section>
                <Row
                  label="Checkpoint type"
                  description={`${imageProfile.width} × ${imageProfile.height} px · ${imageProfile.steps} steps`}
                  control={
                    <span className="font-mono text-[13px] text-[var(--text-2)]">
                      {isXl ? "SDXL 1.0 (1024px)" : "SD 1.5 (512px)"}
                    </span>
                  }
                />

                <Row
                  label="Aspect ratio"
                  description="Sets recommended native dimensions automatically."
                  control={
                    <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5">
                      {(
                        [
                          { id: "square", label: "1:1" },
                          { id: "portrait", label: "Portrait" },
                          { id: "landscape", label: "Landscape" },
                        ] as const
                      ).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => handleSelectAspectRatio(r.id)}
                          className={`px-3 py-1 rounded-[6px] text-[13px] transition-colors cursor-pointer ${
                            imageProfile.aspectRatio === r.id
                              ? "bg-[var(--surface-raised)] text-[var(--text)] font-medium border border-[var(--border)]"
                              : "text-[var(--text-3)] hover:text-[var(--text)] border border-transparent"
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  }
                />

                <div className="py-4 border-b border-[var(--border-subtle-token)] space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(isXl
                      ? [
                          { label: "1024×1024", w: 1024, h: 1024, ratio: "square" },
                          { label: "1024×1536", w: 1024, h: 1536, ratio: "portrait" },
                          { label: "1536×1024", w: 1536, h: 1024, ratio: "landscape" },
                          { label: "896×1152", w: 896, h: 1152, ratio: "portrait" },
                          { label: "1152×896", w: 1152, h: 896, ratio: "landscape" },
                        ]
                      : [
                          { label: "512×512", w: 512, h: 512, ratio: "square" },
                          { label: "512×768", w: 512, h: 768, ratio: "portrait" },
                          { label: "768×512", w: 768, h: 512, ratio: "landscape" },
                          { label: "448×768", w: 448, h: 768, ratio: "portrait" },
                          { label: "768×448", w: 768, h: 448, ratio: "landscape" },
                        ]
                    ).map((p) => {
                      const isMatch = imageProfile.width === p.w && imageProfile.height === p.h;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() =>
                            setImageProfile({
                              ...imageProfile,
                              width: p.w,
                              height: p.h,
                              aspectRatio: p.ratio as ImageAspectRatio,
                            })
                          }
                          className={`px-2.5 py-1 rounded-[var(--radius-control)] font-mono text-[12px] border transition-colors cursor-pointer ${
                            isMatch
                              ? "bg-[var(--surface-active)] border-[var(--border-strong-token)] text-[var(--text)] font-medium"
                              : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-3)] hover:text-[var(--text)]"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <label className="space-y-1">
                      <span className="text-[12.5px] text-[var(--text-2)]">Width (px)</span>
                      <input
                        type="number"
                        min={256}
                        max={isXl ? 2048 : 1024}
                        step={8}
                        value={imageProfile.width}
                        onChange={(e) => {
                          const w = Math.round((parseInt(e.target.value) || 512) / 8) * 8;
                          const h = imageProfile.height;
                          setImageProfile({
                            ...imageProfile,
                            width: w,
                            aspectRatio: h > w ? "portrait" : w > h ? "landscape" : "square",
                          });
                        }}
                        className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 font-mono text-[13px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[12.5px] text-[var(--text-2)]">Height (px)</span>
                      <input
                        type="number"
                        min={256}
                        max={isXl ? 2048 : 1024}
                        step={8}
                        value={imageProfile.height}
                        onChange={(e) => {
                          const h = Math.round((parseInt(e.target.value) || 512) / 8) * 8;
                          const w = imageProfile.width;
                          setImageProfile({
                            ...imageProfile,
                            height: h,
                            aspectRatio: h > w ? "portrait" : w > h ? "landscape" : "square",
                          });
                        }}
                        className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 font-mono text-[13px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                      />
                    </label>
                  </div>

                  {isResolutionHighForSd15 && (
                    <div className="flex items-start gap-2 pt-2 text-[12.5px] text-[var(--warning-token)]">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.6} />
                      <span>
                        SD 1.5 native resolution is 512px. Higher dimensions use more VRAM and may repeat subjects.
                      </span>
                    </div>
                  )}
                </div>

                <Row
                  label="Quality preset"
                  description="Adjusts default sampling steps and CFG guidance."
                  control={
                    <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5">
                      {(["standard", "high", "highest"] as const).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handleSelectQualityPreset(preset)}
                          className={`px-3 py-1 rounded-[6px] text-[13px] capitalize transition-colors cursor-pointer ${
                            imageProfile.qualityPreset === preset
                              ? "bg-[var(--surface-raised)] text-[var(--text)] font-medium border border-[var(--border)]"
                              : "text-[var(--text-3)] hover:text-[var(--text)] border border-transparent"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  }
                />

                <Row
                  label="Sampling steps"
                  control={
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min="10"
                        max="60"
                        step="1"
                        value={imageProfile.steps}
                        onChange={(e) =>
                          setImageProfile({ ...imageProfile, steps: parseInt(e.target.value) || 20 })
                        }
                        className="w-36 accent-[var(--accent)] cursor-pointer"
                      />
                      <span className="font-mono text-[13px] tabular-nums text-[var(--text-2)] w-7 text-end">
                        {imageProfile.steps}
                      </span>
                    </div>
                  }
                />

                <Row
                  label="CFG scale"
                  control={
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min="1.0"
                        max="15.0"
                        step="0.5"
                        value={imageProfile.cfg}
                        onChange={(e) =>
                          setImageProfile({ ...imageProfile, cfg: parseFloat(e.target.value) || 7.0 })
                        }
                        className="w-36 accent-[var(--accent)] cursor-pointer"
                      />
                      <span className="font-mono text-[13px] tabular-nums text-[var(--text-2)] w-7 text-end">
                        {imageProfile.cfg.toFixed(1)}
                      </span>
                    </div>
                  }
                />

                <div className="py-4 space-y-1.5">
                  <label className="text-[14px] font-medium text-[var(--text)] block">
                    Negative prompt
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={
                      imageProfile.negativePrompt ??
                      "text, watermark, blurry, low quality, distortion, deformed, ugly, bad anatomy, bad hands, missing fingers"
                    }
                    onChange={(e) =>
                      setImageProfile({ ...imageProfile, negativePrompt: e.target.value })
                    }
                    className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 font-mono text-[12.5px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                  />
                </div>
              </section>
            </div>
          ) : (
            <section>
              <div className="py-4 border-b border-[var(--border-subtle-token)] space-y-2">
                <label className="text-[14px] font-medium text-[var(--text)] block">
                  System prompt
                </label>
                <p className="text-[13px] text-[var(--text-3)]">
                  Custom instructions or persona applied whenever {modelName} is used.
                </p>
                <textarea
                  dir="auto"
                  value={profile.systemPrompt || ""}
                  onChange={(e) => setProfile({ ...profile, systemPrompt: e.target.value })}
                  placeholder={`Enter custom instructions for ${modelName}...`}
                  rows={4}
                  className="w-full rounded-[var(--radius-card)] bg-[var(--surface)] border border-[var(--border)] p-3.5 text-[14px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)] leading-relaxed"
                />
              </div>

              <Row
                label="Thinking mode"
                description="Default reasoning behavior for models that support <think> output."
                control={
                  <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5">
                    {(
                      [
                        { mode: "auto", label: "Auto" },
                        { mode: "on", label: "On" },
                        { mode: "off", label: "Off" },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.mode}
                        type="button"
                        onClick={() =>
                          setProfile({
                            ...profile,
                            thinkingMode: item.mode,
                            enableThinking: item.mode !== "off",
                          })
                        }
                        className={`px-3 py-1 rounded-[6px] text-[13px] transition-colors cursor-pointer ${
                          profile.thinkingMode === item.mode
                            ? "bg-[var(--surface-raised)] text-[var(--text)] font-medium border border-[var(--border)]"
                            : "text-[var(--text-3)] hover:text-[var(--text)] border border-transparent"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                }
              />

              <Row
                label="Temperature"
                description="Controls determinism vs. creativity."
                control={
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="0"
                      max="2"
                      step="0.05"
                      value={profile.temperature ?? 0.7}
                      onChange={(e) =>
                        setProfile({ ...profile, temperature: parseFloat(e.target.value) })
                      }
                      className="w-36 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="font-mono text-[13px] tabular-nums text-[var(--text-2)] w-9 text-end">
                      {(profile.temperature ?? 0.7).toFixed(2)}
                    </span>
                  </div>
                }
              />

              <Row
                label="Top-P"
                description="Nucleus sampling probability cutoff."
                control={
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={profile.topP ?? 0.9}
                      onChange={(e) =>
                        setProfile({ ...profile, topP: parseFloat(e.target.value) })
                      }
                      className="w-36 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="font-mono text-[13px] tabular-nums text-[var(--text-2)] w-9 text-end">
                      {(profile.topP ?? 0.9).toFixed(2)}
                    </span>
                  </div>
                }
              />

              <div className="py-4 border-b border-[var(--border-subtle-token)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-medium text-[var(--text)]">Context window</span>
                  <span className="font-mono text-[13px] tabular-nums text-[var(--text-2)]">
                    {(profile.numCtx ?? 4096).toLocaleString()} tokens
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[2048, 4096, 8192, 16384, 32768, 65536, 131072].map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setProfile({ ...profile, numCtx: size })}
                      className={`px-2.5 py-1 rounded-[var(--radius-control)] font-mono text-[12px] border transition-colors cursor-pointer ${
                        profile.numCtx === size
                          ? "bg-[var(--surface-active)] border-[var(--border-strong-token)] text-[var(--text)] font-medium"
                          : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-3)] hover:text-[var(--text)]"
                      }`}
                    >
                      {size / 1024}K
                    </button>
                  ))}
                </div>
              </div>

              <Row
                label="Repeat penalty"
                control={
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="1.0"
                      max="2.0"
                      step="0.05"
                      value={profile.repeatPenalty ?? 1.1}
                      onChange={(e) =>
                        setProfile({ ...profile, repeatPenalty: parseFloat(e.target.value) })
                      }
                      className="w-36 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="font-mono text-[13px] tabular-nums text-[var(--text-2)] w-9 text-end">
                      {(profile.repeatPenalty ?? 1.1).toFixed(2)}
                    </span>
                  </div>
                }
              />

              <Row
                label="Top-K"
                control={
                  <input
                    type="number"
                    value={profile.topK ?? 40}
                    onChange={(e) => setProfile({ ...profile, topK: parseInt(e.target.value) || 40 })}
                    className="w-24 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 font-mono text-[13px] text-[var(--text)] text-end focus:outline-none focus:border-[var(--focus-border)]"
                  />
                }
                noBorder
              />
            </section>
          )}

          {/* Bottom Actions */}
          <div className="flex items-center justify-between pt-5 border-t border-[var(--border-subtle-token)]">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] text-[13px] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>Reset defaults</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 transition-all cursor-pointer"
            >
              {hasSavedToast ? (
                <Check className="w-3.5 h-3.5" strokeWidth={1.8} />
              ) : (
                <Save className="w-3.5 h-3.5" strokeWidth={1.6} />
              )}
              <span>{hasSavedToast ? "Saved" : "Save profile"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useRef, useEffect } from "react";
import {
  Sun,
  Moon,
  Monitor,
  Check,
  Edit2,
  Trash2,
  RotateCcw,
  Upload,
  Image as ImageIcon,
  Save,
  Sparkles,
  Plus,
} from "lucide-react";
import { CustomThemePreset } from "../../types";
import {
  DEFAULT_CUSTOM_THEME_DRAFT,
  ThemeEngine,
} from "../../lib/themeEngine";
import { BackgroundSettings } from "../../lib/backgroundStore";
import { Language } from "../../lib/i18n";
import { CustomColorPicker } from "../ui/CustomColorPicker";

interface AppearanceTabProps {
  currentThemeId: string;
  onSelectTheme: (themeId: string) => void;
  language: Language;
  backgroundImageUrl: string | null;
  backgroundSettings: BackgroundSettings;
  onChangeBackgroundSettings: (next: BackgroundSettings) => void;
  onUploadBackgroundImage: (dataUrl: string) => Promise<void>;
  onRemoveBackgroundImage: () => Promise<void>;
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
    className={`glass-control relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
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

export const AppearanceTab: React.FC<AppearanceTabProps> = ({
  currentThemeId,
  onSelectTheme,
  language,
  backgroundImageUrl,
  backgroundSettings,
  onChangeBackgroundSettings,
  onUploadBackgroundImage,
  onRemoveBackgroundImage,
}) => {
  const isFa = language === "fa";
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [customThemes, setCustomThemes] = useState<CustomThemePreset[]>(() =>
    ThemeEngine.getCustomThemes()
  );

  // Builder state initialized from active custom theme if selected, otherwise current theme defaults
  const getInitialDraft = () => {
    const activeCustom = ThemeEngine.getCustomThemes().find(
      (t) => t.id === currentThemeId
    );
    if (activeCustom) {
      return {
        editingId: activeCustom.id as string | null,
        name: activeCustom.name,
        backgroundColor: activeCustom.backgroundColor,
        surfaceColor: activeCustom.surfaceColor,
        accentColor: activeCustom.accentColor,
        isGlass: activeCustom.isGlass,
      };
    }
    if (currentThemeId === "light") {
      return {
        editingId: null,
        name: isFa ? "تم سفارشی من" : "My Theme",
        backgroundColor: "#f8fafc",
        surfaceColor: "#ffffff",
        accentColor: "#1a73a8",
        isGlass: false,
      };
    }
    if (currentThemeId === "dark") {
      return {
        editingId: null,
        name: isFa ? "تم سفارشی من" : "My Theme",
        backgroundColor: "#262624",
        surfaceColor: "#2b2b29",
        accentColor: "#3ea8e8",
        isGlass: false,
      };
    }
    return {
      editingId: null,
      name: isFa ? "تم سفارشی من" : "My Theme",
      backgroundColor: DEFAULT_CUSTOM_THEME_DRAFT.backgroundColor,
      surfaceColor: DEFAULT_CUSTOM_THEME_DRAFT.surfaceColor,
      accentColor: DEFAULT_CUSTOM_THEME_DRAFT.accentColor,
      isGlass: DEFAULT_CUSTOM_THEME_DRAFT.isGlass,
    };
  };

  const [draft, setDraft] = useState(getInitialDraft);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  useEffect(() => {
    setCustomThemes(ThemeEngine.getCustomThemes());
    setDraft(getInitialDraft());
  }, [currentThemeId]);

  const showNotice = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 2000);
  };

  // Apply live preview immediately on every color drag or glass toggle
  const updateDraft = (
    patch: Partial<{
      backgroundColor: string;
      surfaceColor: string;
      accentColor: string;
      isGlass: boolean;
      name: string;
    }>
  ) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (
      "backgroundColor" in patch ||
      "surfaceColor" in patch ||
      "accentColor" in patch ||
      "isGlass" in patch
    ) {
      ThemeEngine.applyCustomThemeLive({
        id: next.editingId || "custom-preview",
        name: next.name,
        backgroundColor: next.backgroundColor,
        surfaceColor: next.surfaceColor,
        accentColor: next.accentColor,
        isGlass: next.isGlass,
      });
    }
  };

  const handleSaveTheme = (asNew = false) => {
    const now = Date.now();
    const id =
      asNew || !draft.editingId ? `custom-${now}` : draft.editingId;
    const existing = customThemes.find((t) => t.id === id);
    const preset: CustomThemePreset = {
      id,
      name: draft.name.trim() || (isFa ? "تم سفارشی" : "Custom Theme"),
      backgroundColor: draft.backgroundColor,
      surfaceColor: draft.surfaceColor,
      accentColor: draft.accentColor,
      isGlass: draft.isGlass,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    const updatedList = ThemeEngine.saveCustomTheme(preset);
    setCustomThemes(updatedList);
    setDraft((prev) => ({ ...prev, editingId: id, name: preset.name }));
    onSelectTheme(id);
    showNotice(isFa ? "تم ذخیره شد" : "Theme saved");
  };

  const handleEditPreset = (preset: CustomThemePreset) => {
    setDraft({
      editingId: preset.id,
      name: preset.name,
      backgroundColor: preset.backgroundColor,
      surfaceColor: preset.surfaceColor,
      accentColor: preset.accentColor,
      isGlass: preset.isGlass,
    });
    onSelectTheme(preset.id);
  };

  const handleCommitRename = (id: string) => {
    if (renameText.trim()) {
      const updated = ThemeEngine.renameCustomTheme(id, renameText.trim());
      setCustomThemes(updated);
      if (draft.editingId === id) {
        setDraft((prev) => ({ ...prev, name: renameText.trim() }));
      }
    }
    setRenamingId(null);
  };

  const handleDeletePreset = (id: string) => {
    const updated = ThemeEngine.deleteCustomTheme(id);
    setCustomThemes(updated);
    setConfirmDeleteId(null);
    if (currentThemeId === id) {
      onSelectTheme("glass-dark");
    }
    if (draft.editingId === id) {
      setDraft({
        editingId: null,
        name: isFa ? "شیشه آلپاین" : "Alpine Glass",
        backgroundColor: DEFAULT_CUSTOM_THEME_DRAFT.backgroundColor,
        surfaceColor: DEFAULT_CUSTOM_THEME_DRAFT.surfaceColor,
        accentColor: DEFAULT_CUSTOM_THEME_DRAFT.accentColor,
        isGlass: DEFAULT_CUSTOM_THEME_DRAFT.isGlass,
      });
    }
  };

  const handleResetDefault = () => {
    setDraft({
      editingId: null,
      name: isFa ? "شیشه آلپاین" : "Alpine Glass",
      backgroundColor: DEFAULT_CUSTOM_THEME_DRAFT.backgroundColor,
      surfaceColor: DEFAULT_CUSTOM_THEME_DRAFT.surfaceColor,
      accentColor: DEFAULT_CUSTOM_THEME_DRAFT.accentColor,
      isGlass: DEFAULT_CUSTOM_THEME_DRAFT.isGlass,
    });
    onSelectTheme("glass-dark");
    showNotice(isFa ? "تم به پیش‌فرض بازگشت" : "Reset to default theme");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageError(null);

    if (!file.type.startsWith("image/")) {
      setImageError(
        isFa ? "لطفاً یک فایل تصویری معتبر انتخاب کنید." : "Please select a valid image file."
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl === "string") {
        await onUploadBackgroundImage(dataUrl);
        showNotice(isFa ? "تصویر پس‌زمینه اعمال شد" : "Background updated");
      }
    };
    reader.onerror = () => {
      setImageError(
        isFa ? "خواندن تصویر ناموفق بود." : "Failed to read the selected image."
      );
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const builtInModes = [
    {
      id: "glass-dark",
      label: isFa ? "شیشه‌ای" : "Glass",
      icon: <Sparkles className="w-3.5 h-3.5" strokeWidth={1.6} />,
    },
    {
      id: "light",
      label: isFa ? "روشن" : "Light",
      icon: <Sun className="w-3.5 h-3.5" strokeWidth={1.6} />,
    },
    {
      id: "dark",
      label: isFa ? "تاریک" : "Dark",
      icon: <Moon className="w-3.5 h-3.5" strokeWidth={1.6} />,
    },
    {
      id: "system",
      label: isFa ? "سیستم" : "System",
      icon: <Monitor className="w-3.5 h-3.5" strokeWidth={1.6} />,
    },
  ] as const;

  return (
    <div className="space-y-9 animate-fadeIn">
      {/* Header */}
      <header className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle-token)]">
        <div className="space-y-1">
          <h2 className="font-serif-display text-[26px] font-medium text-[var(--text)] tracking-[-0.015em]">
            {isFa ? "ظاهر و تم" : "Appearance"}
          </h2>
          <p className="text-[14px] text-[var(--text-3)]">
            {isFa
              ? "حالت رنگ، ساخت تم سه رنگ، حالت شیشه‌ای و عکس پس‌زمینه."
              : "Theme mode, 3-color custom themes, Liquid Glass, and background image."}
          </p>
        </div>

        {statusMessage && (
          <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--success-token)] shrink-0 mt-1 animate-fadeIn">
            <Check className="w-3.5 h-3.5" strokeWidth={1.8} />
            {statusMessage}
          </span>
        )}
      </header>

      {/* Section 1: Base Mode */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-1">
          <div className="space-y-0.5">
            <div className="text-[14px] font-medium text-[var(--text)]">
              {isFa ? "حالت رنگ" : "Color theme"}
            </div>
            <p className="text-[13px] text-[var(--text-3)]">
              {isFa
                ? "روشن، تاریک یا هماهنگ با تنظیمات سیستم."
                : "Applies immediately across the entire app."}
            </p>
          </div>

          <div className="glass-surface inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5 self-start sm:self-auto">
            {builtInModes.map((mode) => {
              const selected = currentThemeId === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onSelectTheme(mode.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-[13px] transition-colors cursor-pointer ${
                    selected
                      ? "bg-[var(--surface-raised)] text-[var(--text)] font-medium border border-[var(--border)]"
                      : "text-[var(--text-3)] hover:text-[var(--text)] border border-transparent"
                  }`}
                >
                  {mode.icon}
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2: Saved Custom Themes */}
      {customThemes.length > 0 && (
        <section className="pt-6 border-t border-[var(--border-subtle-token)] space-y-3">
          <h3 className="text-[13px] font-medium text-[var(--text-2)]">
            {isFa ? "تم‌های ذخیره‌شده" : "Saved custom themes"}
          </h3>

          <div className="divide-y divide-[var(--border-subtle-token)]">
            {customThemes.map((preset) => {
              const isSelected = currentThemeId === preset.id;
              const isRenaming = renamingId === preset.id;
              const isDeleting = confirmDeleteId === preset.id;

              return (
                <div
                  key={preset.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  {isRenaming ? (
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <input
                        type="text"
                        dir="auto"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleCommitRename(preset.id);
                          if (e.key === "Escape") setRenamingId(null);
                        }}
                        className="flex-1 px-2.5 py-1 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border-strong-token)] text-[13.5px] text-[var(--text)] outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleCommitRename(preset.id)}
                        className="px-2.5 py-1 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium cursor-pointer"
                      >
                        {isFa ? "ذخیره" : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="px-2 py-1 text-[12px] text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                      >
                        {isFa ? "لغو" : "Cancel"}
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleEditPreset(preset)}
                        className="flex items-center gap-3 flex-1 min-w-0 text-start py-1 cursor-pointer group"
                      >
                        {/* 3-color preview dots */}
                        <span className="flex items-center gap-1 shrink-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-[var(--border-strong-token)]"
                            style={{ backgroundColor: preset.backgroundColor }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-[var(--border-strong-token)]"
                            style={{ backgroundColor: preset.surfaceColor }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-[var(--border-strong-token)]"
                            style={{ backgroundColor: preset.accentColor }}
                          />
                        </span>

                        <span
                          dir="auto"
                          className={`text-[14px] truncate ${
                            isSelected
                              ? "text-[var(--text)] font-medium"
                              : "text-[var(--text-2)] group-hover:text-[var(--text)]"
                          }`}
                        >
                          {preset.name}
                        </span>

                        {preset.isGlass && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-3)] shrink-0">
                            <Sparkles className="w-3 h-3" strokeWidth={1.6} />
                            <span>{isFa ? "شیشه‌ای" : "Glass"}</span>
                          </span>
                        )}

                        {isSelected && (
                          <Check
                            className="w-3.5 h-3.5 text-[var(--accent)] shrink-0"
                            strokeWidth={1.8}
                          />
                        )}
                      </button>

                      {isDeleting ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDeletePreset(preset.id)}
                            className="px-2.5 py-1 rounded-[var(--radius-control)] bg-[var(--danger-soft)] text-[var(--danger)] text-[12px] font-medium cursor-pointer"
                          >
                            {isFa ? "حذف" : "Delete"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[12px] text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                          >
                            {isFa ? "لغو" : "Cancel"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(preset.id);
                              setRenameText(preset.name);
                            }}
                            className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                            title={isFa ? "تغییر نام" : "Rename"}
                            aria-label={isFa ? "تغییر نام" : "Rename"}
                          >
                            <Edit2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(preset.id)}
                            className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer"
                            title={isFa ? "حذف" : "Delete"}
                            aria-label={isFa ? "حذف" : "Delete"}
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 3: 3-Color Custom Theme Builder */}
      <section className="pt-6 border-t border-[var(--border-subtle-token)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-[15px] font-medium text-[var(--text)]">
              {isFa ? "ساخت تم دلخواه" : "Custom theme builder"}
            </h3>
            <p className="text-[13px] text-[var(--text-3)]">
              {isFa
                ? "با انتخاب سه رنگ، بقیه رنگ‌ها و کنتراست متن خودکار ساخته می‌شوند."
                : "Pick three colors. Text contrast and supporting shades update live."}
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetDefault}
            className="glass-control inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] text-[12.5px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.6} />
            <span>{isFa ? "بازگشت به پیش‌فرض" : "Reset to default"}</span>
          </button>
        </div>

        {/* 3 Custom Color Pickers */}
        <div className="divide-y divide-[var(--border-subtle-token)]">
          <CustomColorPicker
            label={isFa ? "پس‌زمینه" : "Background"}
            description={isFa ? "رنگ اصلی صفحه" : "Main canvas color"}
            value={draft.backgroundColor}
            onChange={(hex) => updateDraft({ backgroundColor: hex })}
          />
          <CustomColorPicker
            label={isFa ? "سطح‌ها" : "Surfaces"}
            description={
              isFa ? "سایدبار، کارت‌ها و کادر پیام" : "Sidebar, cards, and composer"
            }
            value={draft.surfaceColor}
            onChange={(hex) => updateDraft({ surfaceColor: hex })}
          />
          <CustomColorPicker
            label={isFa ? "رنگ تأکیدی" : "Accent"}
            description={isFa ? "دکمه‌ها و عناصر کلیدی" : "Key highlights and send button"}
            value={draft.accentColor}
            onChange={(hex) => updateDraft({ accentColor: hex })}
          />

          {/* Liquid Glass On/Off Toggle (NO opacity slider) */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="space-y-0.5">
              <div className="text-[13.5px] font-medium text-[var(--text)]">
                {isFa ? "حالت شیشه‌ای (Liquid Glass)" : "Liquid Glass"}
              </div>
              <p className="text-[12px] text-[var(--text-3)]">
                {isFa
                  ? "شفافیت، شکست نور در لبه‌ها، بازتاب نور و عمق."
                  : "Translucency, edge refraction, specular highlights, and depth."}
              </p>
            </div>
            <ToggleSwitch
              checked={draft.isGlass}
              onChange={(checked) => updateDraft({ isGlass: checked })}
              label={isFa ? "حالت شیشه‌ای" : "Liquid Glass"}
            />
          </div>
        </div>

        {/* Name + Save Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2">
          <input
            type="text"
            dir="auto"
            value={draft.name}
            onChange={(e) => updateDraft({ name: e.target.value })}
            placeholder={isFa ? "نام تم..." : "Theme name..."}
            className="flex-1 h-9 px-3 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--focus-border)] text-[13.5px] text-[var(--text)] placeholder-[var(--text-3)] outline-none"
          />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSaveTheme(false)}
              className="glass-control inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 transition-all cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>
                {draft.editingId
                  ? isFa
                    ? "به‌روزرسانی"
                    : "Update"
                  : isFa
                  ? "ذخیره تم"
                  : "Save theme"}
              </span>
            </button>

            {draft.editingId && (
              <button
                type="button"
                onClick={() => handleSaveTheme(true)}
                className="glass-control inline-flex items-center gap-1.5 h-9 px-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{isFa ? "ذخیره جدید" : "Save copy"}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Section 4: Background Image (Only Blur & Dim) */}
      <section className="pt-6 border-t border-[var(--border-subtle-token)] space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h3 className="text-[15px] font-medium text-[var(--text)] flex items-center gap-2">
              <ImageIcon
                className="w-4 h-4 text-[var(--text-3)]"
                strokeWidth={1.6}
              />
              <span>{isFa ? "عکس پس‌زمینه" : "Background image"}</span>
            </h3>
            <p className="text-[13px] text-[var(--text-3)]">
              {isFa
                ? "تصویر دلخواه در حافظه مرورگر ذخیره می‌شود و پس از بستن برنامه باقی می‌ماند."
                : "Stored locally in your browser and preserved across restarts."}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            {backgroundImageUrl && (
              <img
                src={backgroundImageUrl}
                alt={isFa ? "پیش‌نمایش پس‌زمینه" : "Background preview"}
                className="w-9 h-9 rounded-[6px] object-cover border border-[var(--border)] shrink-0"
              />
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="glass-control inline-flex items-center gap-1.5 h-9 px-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text)] transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>
                {backgroundImageUrl
                  ? isFa
                    ? "تغییر عکس"
                    : "Replace"
                  : isFa
                  ? "افزودن عکس"
                  : "Add image"}
              </span>
            </button>

            {backgroundImageUrl && (
              <button
                type="button"
                onClick={async () => {
                  await onRemoveBackgroundImage();
                  showNotice(isFa ? "عکس حذف شد" : "Background removed");
                }}
                className="h-9 px-3 rounded-[var(--radius-control)] text-[13px] text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer"
              >
                {isFa ? "حذف" : "Remove"}
              </button>
            )}
          </div>
        </div>

        {imageError && (
          <p className="text-[12.5px] text-[var(--danger)]">{imageError}</p>
        )}

        {/* Only 2 Controls: Blur (%) and Dim (%) */}
        <div className="divide-y divide-[var(--border-subtle-token)]">
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="space-y-0.5">
              <div className="text-[13.5px] font-medium text-[var(--text)]">
                {isFa ? "تاری پس‌زمینه" : "Background blur"}
              </div>
              <p className="text-[12px] text-[var(--text-3)]">
                {isFa ? "شدت محو شدن عکس پس‌زمینه" : "Soften details behind the interface"}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={backgroundSettings.blurPercent}
                onChange={(e) =>
                  onChangeBackgroundSettings({
                    ...backgroundSettings,
                    blurPercent: parseInt(e.target.value, 10),
                  })
                }
                className="w-32 sm:w-44 accent-[var(--accent)] cursor-pointer"
              />
              <span
                dir="ltr"
                className="font-mono text-[12.5px] tabular-nums text-[var(--text-2)] w-10 text-end"
              >
                {backgroundSettings.blurPercent}%
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="space-y-0.5">
              <div className="text-[13.5px] font-medium text-[var(--text)]">
                {isFa ? "تیرگی پس‌زمینه" : "Background dim"}
              </div>
              <p className="text-[12px] text-[var(--text-3)]">
                {isFa
                  ? "کاهش روشنایی عکس برای خوانایی بهتر متن‌ها"
                  : "Darken the image for crisp text legibility"}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={backgroundSettings.dimPercent}
                onChange={(e) =>
                  onChangeBackgroundSettings({
                    ...backgroundSettings,
                    dimPercent: parseInt(e.target.value, 10),
                  })
                }
                className="w-32 sm:w-44 accent-[var(--accent)] cursor-pointer"
              />
              <span
                dir="ltr"
                className="font-mono text-[12.5px] tabular-nums text-[var(--text-2)] w-10 text-end"
              >
                {backgroundSettings.dimPercent}%
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

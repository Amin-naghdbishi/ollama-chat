import React, { useState } from "react";
import { X, Lock, Eye, EyeOff, LogOut, RefreshCw, ShieldCheck, User } from "lucide-react";
import { AccountService, AccountUser, SyncedAccountData } from "../services/accountService";
import { Language } from "../lib/i18n";

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AccountUser | null;
  onAuthenticated: (user: AccountUser, mode: "login" | "register") => Promise<void>;
  onLogout: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  buildCurrentSnapshot: () => SyncedAccountData;
  isSyncing?: boolean;
  lastSyncedAt?: number | null;
  language?: Language;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onAuthenticated,
  onLogout,
  onSyncNow,
  buildCurrentSnapshot,
  isSyncing = false,
  lastSyncedAt = null,
  language = "en",
}) => {
  const isFa = language === "fa";
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      if (mode === "register") {
        const res = await AccountService.register({
          username,
          password,
          firstName: firstName.trim() || undefined,
          lastName: lastName.trim() || undefined,
          initialData: buildCurrentSnapshot(),
        });
        await onAuthenticated(res.user, "register");
      } else {
        const res = await AccountService.login({ username, password });
        await onAuthenticated(res.user, "login");
      }
      setPassword("");
      onClose();
    } catch (err: any) {
      setError(err.message || (isFa ? "خطا در عملیات حساب کاربری." : "Authentication failed."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const fullName = currentUser
    ? [currentUser.firstName, currentUser.lastName].filter(Boolean).join(" ").trim()
    : "";

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle-token)]">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.7} />
            <h3 className="font-serif-display text-[20px] font-medium text-[var(--text)]">
              {currentUser
                ? isFa
                  ? "حساب کاربری"
                  : "Account"
                : mode === "login"
                  ? isFa
                    ? "ورود به حساب"
                    : "Sign in"
                  : isFa
                    ? "ساخت حساب محلی"
                    : "Create account"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-[6px] text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>

        {currentUser ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] space-y-1">
              <div className="text-[15px] font-medium text-[var(--text)]">
                {fullName || currentUser.username}
              </div>
              <div dir="ltr" className="font-mono text-[12.5px] text-[var(--text-3)]">
                @{currentUser.username}
              </div>
              <div className="flex items-center gap-1.5 pt-1.5 text-[12px] text-[var(--success-token)]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
                <span>
                  {isFa
                    ? "چت‌ها و تنظیمات روی سرور محلی با AES-256-GCM رمزنگاری می‌شوند"
                    : "Chats & settings encrypted at rest with AES-256-GCM"}
                </span>
              </div>
              {lastSyncedAt && (
                <div className="text-[11.5px] text-[var(--text-3)] pt-0.5 tabular-nums">
                  {isFa ? "آخرین همگام‌سازی: " : "Last synced: "}
                  {new Date(lastSyncedAt).toLocaleTimeString()}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void onSyncNow()}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text)] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} strokeWidth={1.6} />
                <span>{isFa ? "همگام‌سازی الان" : "Sync now"}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  await onLogout();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius-control)] bg-[var(--danger-soft)] text-[var(--danger)] text-[13px] font-medium hover:opacity-90 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{isFa ? "خروج از حساب" : "Sign out"}</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)]">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`py-1.5 rounded-[6px] text-[13px] transition-colors cursor-pointer ${
                  mode === "login"
                    ? "bg-[var(--surface-raised)] text-[var(--text)] font-medium border border-[var(--border)]"
                    : "text-[var(--text-3)] hover:text-[var(--text)] border border-transparent"
                }`}
              >
                {isFa ? "ورود" : "Sign in"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`py-1.5 rounded-[6px] text-[13px] transition-colors cursor-pointer ${
                  mode === "register"
                    ? "bg-[var(--surface-raised)] text-[var(--text)] font-medium border border-[var(--border)]"
                    : "text-[var(--text-3)] hover:text-[var(--text)] border border-transparent"
                }`}
              >
                {isFa ? "ساخت حساب" : "Create account"}
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[13px] font-medium text-[var(--text-2)]">
                  {isFa ? "نام کاربری" : "Username"}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="amin"
                  className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[14px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                  autoComplete="username"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[13px] font-medium text-[var(--text-2)]">
                  {isFa ? "رمز عبور" : "Password"}
                </span>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    dir="ltr"
                    required
                    minLength={mode === "register" ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === "register" ? (isFa ? "حداقل ۶ کاراکتر" : "Min 6 characters") : "••••••"}
                    className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 pe-10 text-[14px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.6} /> : <Eye className="w-4 h-4" strokeWidth={1.6} />}
                  </button>
                </div>
              </label>

              {mode === "register" && (
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[12.5px] text-[var(--text-3)]">
                      {isFa ? "نام (اختیاری)" : "First name (optional)"}
                    </span>
                    <input
                      type="text"
                      dir="auto"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 text-[13.5px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[12.5px] text-[var(--text-3)]">
                      {isFa ? "نام خانوادگی (اختیاری)" : "Last name (optional)"}
                    </span>
                    <input
                      type="text"
                      dir="auto"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 text-[13.5px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="flex items-start gap-2 text-[12px] text-[var(--text-3)] leading-relaxed">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.6} />
              <span>
                {isFa
                  ? "این حساب کاملاً اختیاری است. رمز با scrypt هش می‌شود و چت‌ها و تنظیمات با AES-256-GCM روی سرور محلی شما رمزنگاری می‌شوند."
                  : "Optional local LAN account. Password is hashed with scrypt and your chats & settings are encrypted on disk with AES-256-GCM."}
              </span>
            </div>

            {error && (
              <div className="p-2.5 rounded-[var(--radius-control)] bg-[var(--danger-soft)] border border-[var(--danger)]/35 text-[12.5px] text-[var(--danger)]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || !username.trim() || !password}
              className="w-full py-2 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13.5px] font-medium hover:brightness-105 disabled:opacity-50 cursor-pointer transition-all"
            >
              {isSubmitting
                ? isFa
                  ? "لطفاً صبر کنید..."
                  : "Please wait..."
                : mode === "login"
                  ? isFa
                    ? "ورود و بارگذاری چت‌ها"
                    : "Sign in & load chats"
                  : isFa
                    ? "ساخت حساب و ذخیره چت‌ها"
                    : "Create account & save chats"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

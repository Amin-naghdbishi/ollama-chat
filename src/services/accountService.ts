import { AIProvider, AppSettings, ChatFolder, Conversation, CustomThemePreset } from "../types";
import { BackgroundSettings } from "../lib/backgroundStore";

export interface AccountUser {
  id: string;
  username: string;
  firstName?: string;
  lastName?: string;
  createdAt: number;
}

export interface SyncedAccountData {
  conversations?: Conversation[];
  folders?: ChatFolder[];
  settings?: AppSettings;
  customThemes?: CustomThemePreset[];
  backgroundSettings?: BackgroundSettings;
  backgroundImageDataUrl?: string | null;
  selectedModel?: string | null;
  selectedImageModel?: string | null;
  providers?: AIProvider[];
  syncedAt?: number;
}

class AccountApiService {
  async listAccounts(): Promise<AccountUser[]> {
    const res = await fetch("/api/auth/accounts", { credentials: "same-origin" });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.accounts) ? data.accounts : [];
  }

  async getMe(): Promise<{ authenticated: boolean; user?: AccountUser }> {
    const res = await fetch("/api/auth/me", { credentials: "same-origin" });
    if (!res.ok) return { authenticated: false };
    return res.json();
  }

  async register(params: {
    username: string;
    password: string;
    firstName?: string;
    lastName?: string;
    initialData?: SyncedAccountData;
  }): Promise<{ user: AccountUser }> {
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Registration failed.");
    }
    return data;
  }

  async login(params: { username: string; password: string }): Promise<{ user: AccountUser }> {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Login failed.");
    }
    return data;
  }

  async logout(): Promise<void> {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    });
  }

  async loadData(): Promise<SyncedAccountData | null> {
    const res = await fetch("/api/auth/data", { credentials: "same-origin" });
    if (res.status === 401 || res.status === 404) return null;
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Failed to load encrypted account data.");
    }
    const json = await res.json();
    return json.data || null;
  }

  async saveData(payload: SyncedAccountData): Promise<void> {
    const res = await fetch("/api/auth/data", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Failed to save encrypted account data.");
    }
  }
}

export const AccountService = new AccountApiService();

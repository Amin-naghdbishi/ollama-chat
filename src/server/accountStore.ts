import crypto from "crypto";
import fs from "fs";
import path from "path";

export interface PublicUser {
  id: string;
  username: string;
  firstName?: string;
  lastName?: string;
  createdAt: number;
}

interface StoredUser extends PublicUser {
  pwSalt: string;
  pwHash: string;
  encSalt: string;
}

interface SessionEntry {
  userId: string;
  encryptionKey: Buffer;
  expiresAt: number;
}

interface SerializedSession {
  userId: string;
  encryptionKeyB64: string;
  expiresAt: number;
}

interface EncryptedEnvelope {
  v: 1;
  alg: "aes-256-gcm";
  iv: string;
  tag: string;
  data: string;
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const BASE_DATA_DIR = process.env.OLLAMA_CHAT_DATA_DIR || path.join(process.cwd(), "data");
const ACCOUNTS_DIR = path.join(BASE_DATA_DIR, "accounts");
const USERS_FILE = path.join(ACCOUNTS_DIR, "users.json");
const SESSIONS_FILE = path.join(ACCOUNTS_DIR, "sessions.enc");
const SERVER_KEY_FILE = path.join(ACCOUNTS_DIR, ".server_key");

function ensureDir() {
  if (!fs.existsSync(ACCOUNTS_DIR)) {
    fs.mkdirSync(ACCOUNTS_DIR, { recursive: true, mode: 0o700 });
  }
}

function getOrCreateServerKey(): Buffer {
  ensureDir();
  if (fs.existsSync(SERVER_KEY_FILE)) {
    const raw = fs.readFileSync(SERVER_KEY_FILE, "utf8").trim();
    const buf = Buffer.from(raw, "hex");
    if (buf.length === 32) return buf;
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(SERVER_KEY_FILE, key.toString("hex"), { encoding: "utf8", mode: 0o600 });
  return key;
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function loadUsers(): StoredUser[] {
  ensureDir();
  if (!fs.existsSync(USERS_FILE)) return [];
  try {
    const raw = fs.readFileSync(USERS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveUsers(users: StoredUser[]) {
  ensureDir();
  const tmp = `${USERS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(users, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, USERS_FILE);
}

function getDataFilePath(userId: string): string {
  const safeId = path.basename(userId).replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(ACCOUNTS_DIR, `${safeId}.enc`);
}

function hashPassword(password: string, saltHex: string): Buffer {
  return crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
}

function deriveEncryptionKey(password: string, encSaltHex: string): Buffer {
  return crypto.scryptSync(password, Buffer.from(encSaltHex, "hex"), 32, {
    N: 16384,
    r: 8,
    p: 1,
  });
}

function encryptJson(payload: any, key: Buffer): EncryptedEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
  };
}

function decryptJson(envelope: EncryptedEnvelope, key: Buffer): any {
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const ciphertext = Buffer.from(envelope.data, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString("utf8"));
}

function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    username: user.username,
    firstName: user.firstName || undefined,
    lastName: user.lastName || undefined,
    createdAt: user.createdAt,
  };
}

class AccountStore {
  private sessions = new Map<string, SessionEntry>();
  private sessionsLoaded = false;

  private ensureSessionsLoaded() {
    if (this.sessionsLoaded) return;
    this.sessionsLoaded = true;
    ensureDir();
    if (!fs.existsSync(SESSIONS_FILE)) return;
    try {
      const serverKey = getOrCreateServerKey();
      const raw = fs.readFileSync(SESSIONS_FILE, "utf8");
      const envelope: EncryptedEnvelope = JSON.parse(raw);
      const saved: Record<string, SerializedSession> = decryptJson(envelope, serverKey);
      const now = Date.now();
      for (const [tokenHash, entry] of Object.entries(saved || {})) {
        if (entry && entry.expiresAt > now && entry.userId && entry.encryptionKeyB64) {
          this.sessions.set(tokenHash, {
            userId: entry.userId,
            encryptionKey: Buffer.from(entry.encryptionKeyB64, "base64"),
            expiresAt: entry.expiresAt,
          });
        }
      }
    } catch {
      // Corrupt or rotated key; start with clean session table
      this.sessions.clear();
    }
  }

  private persistSessions() {
    ensureDir();
    try {
      const serverKey = getOrCreateServerKey();
      const serialized: Record<string, SerializedSession> = {};
      const now = Date.now();
      for (const [tokenHash, entry] of this.sessions.entries()) {
        if (entry.expiresAt > now) {
          serialized[tokenHash] = {
            userId: entry.userId,
            encryptionKeyB64: entry.encryptionKey.toString("base64"),
            expiresAt: entry.expiresAt,
          };
        }
      }
      const envelope = encryptJson(serialized, serverKey);
      const tmp = `${SESSIONS_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(envelope), { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmp, SESSIONS_FILE);
    } catch (err) {
      console.warn("Failed to persist encrypted sessions:", err);
    }
  }

  private cleanupExpiredSessions() {
    this.ensureSessionsLoaded();
    const now = Date.now();
    let changed = false;
    for (const [tokenHash, entry] of this.sessions.entries()) {
      if (entry.expiresAt <= now) {
        this.sessions.delete(tokenHash);
        changed = true;
      }
    }
    if (changed) this.persistSessions();
  }

  register(params: {
    username: string;
    password: string;
    firstName?: string;
    lastName?: string;
    initialData?: any;
  }): { user: PublicUser; token: string } {
    this.ensureSessionsLoaded();
    const username = params.username.trim();
    const password = params.password;

    if (!username || username.length < 2) {
      throw new Error("Username must be at least 2 characters.");
    }
    if (!password || password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }

    const users = loadUsers();
    const exists = users.some((u) => u.username.toLowerCase() === username.toLowerCase());
    if (exists) {
      throw new Error("An account with this username already exists.");
    }

    const id = `u_${crypto.randomBytes(12).toString("hex")}`;
    const pwSalt = crypto.randomBytes(16).toString("hex");
    const encSalt = crypto.randomBytes(16).toString("hex");
    const pwHash = hashPassword(password, pwSalt).toString("hex");
    const encryptionKey = deriveEncryptionKey(password, encSalt);

    const newUser: StoredUser = {
      id,
      username,
      firstName: params.firstName?.trim() || undefined,
      lastName: params.lastName?.trim() || undefined,
      createdAt: Date.now(),
      pwSalt,
      pwHash,
      encSalt,
    };

    users.push(newUser);
    saveUsers(users);

    // Save initial encrypted state
    this.saveUserData(id, encryptionKey, params.initialData || {});

    const token = crypto.randomBytes(32).toString("hex");
    this.sessions.set(hashToken(token), {
      userId: id,
      encryptionKey,
      expiresAt: Date.now() + SESSION_TTL_MS,
    });
    this.persistSessions();

    return { user: toPublicUser(newUser), token };
  }

  login(params: { username: string; password: string }): { user: PublicUser; token: string } {
    this.ensureSessionsLoaded();
    const username = params.username.trim();
    const password = params.password;

    const users = loadUsers();
    const user = users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (!user) {
      throw new Error("Invalid username or password.");
    }

    const expected = Buffer.from(user.pwHash, "hex");
    const actual = hashPassword(password, user.pwSalt);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      throw new Error("Invalid username or password.");
    }

    const encryptionKey = deriveEncryptionKey(password, user.encSalt);
    const token = crypto.randomBytes(32).toString("hex");
    this.sessions.set(hashToken(token), {
      userId: user.id,
      encryptionKey,
      expiresAt: Date.now() + SESSION_TTL_MS,
    });
    this.persistSessions();

    return { user: toPublicUser(user), token };
  }

  logout(token?: string) {
    this.ensureSessionsLoaded();
    if (token) {
      const removed = this.sessions.delete(hashToken(token));
      if (removed) this.persistSessions();
    }
  }

  listPublicUsers(): PublicUser[] {
    return loadUsers().map(toPublicUser);
  }

  getSession(token?: string): { user: PublicUser; encryptionKey: Buffer } | null {
    this.cleanupExpiredSessions();
    if (!token) return null;
    const session = this.sessions.get(hashToken(token));
    if (!session) return null;
    const users = loadUsers();
    const user = users.find((u) => u.id === session.userId);
    if (!user) {
      this.sessions.delete(hashToken(token));
      this.persistSessions();
      return null;
    }
    return { user: toPublicUser(user), encryptionKey: session.encryptionKey };
  }

  loadUserData(userId: string, encryptionKey: Buffer): any {
    const filePath = getDataFilePath(userId);
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    const envelope: EncryptedEnvelope = JSON.parse(raw);
    return decryptJson(envelope, encryptionKey);
  }

  saveUserData(userId: string, encryptionKey: Buffer, data: any) {
    ensureDir();
    const filePath = getDataFilePath(userId);
    const envelope = encryptJson({ ...data, syncedAt: Date.now() }, encryptionKey);
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(envelope), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, filePath);
  }
}

export const accountStore = new AccountStore();

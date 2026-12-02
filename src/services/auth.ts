import { User, UserRole } from '../types';

const USERS_STORAGE_KEY = 'safevision_auth_users';
const CURRENT_USER_KEY = 'safevision_current_user';
const AUTH_ATTEMPTS_KEY = 'safevision_auth_attempts';
const RESET_TOKENS_KEY = 'safevision_password_resets';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_FAILED_ATTEMPTS = 5;
const MAX_RESET_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 60 * 1000; // 60 seconds

interface StoredSession {
  user: User;
  expiresAt: number;
}

interface AttemptRecord {
  count: number;
  lockedUntil?: number;
}

interface ResetTokenRecord {
  codeHash: string;
  expiresAt: number;
  attemptsLeft: number;
  used: boolean;
  lockedUntil?: number;
}

// Simple fast SHA-256 equivalent hashing for local demo passwords
async function hashPassword(plainText: string): Promise<string> {
  const msgUint8 = new TextEncoder().encode(plainText);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function generateSecure6DigitCode(): string {
  const randomBuffer = new Uint32Array(1);
  crypto.getRandomValues(randomBuffer);
  const code = (randomBuffer[0] % 900000) + 100000;
  return String(code);
}

function getAttemptsMap(): Record<string, AttemptRecord> {
  try {
    const raw = localStorage.getItem(AUTH_ATTEMPTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveAttemptsMap(map: Record<string, AttemptRecord>): void {
  try {
    localStorage.setItem(AUTH_ATTEMPTS_KEY, JSON.stringify(map));
  } catch {}
}

function getResetTokensMap(): Record<string, ResetTokenRecord> {
  try {
    const raw = localStorage.getItem(RESET_TOKENS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveResetTokensMap(map: Record<string, ResetTokenRecord>): void {
  try {
    localStorage.setItem(RESET_TOKENS_KEY, JSON.stringify(map));
  } catch {}
}

export function assertAdmin(user: User | null): void {
  if (!user || user.role !== 'admin') {
    throw new Error('Administrator privileges are required for this action.');
  }
}

export const authService = {
  getUsers(): User[] {
    try {
      const stored = localStorage.getItem(USERS_STORAGE_KEY);
      if (stored) return JSON.parse(stored);
    } catch (e) {
      console.error(e);
    }
    // Default seed users if none exist
    const defaultUsers: User[] = [
      {
        id: 'user-admin-default',
        email: 'admin@safevision.ai',
        name: 'Alex Vance (Chief Safety Officer)',
        role: 'admin',
        passwordHash: '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9', // 'admin123'
        createdAt: new Date().toISOString(),
      },
      {
        id: 'user-supervisor-default',
        email: 'supervisor@safevision.ai',
        name: 'Sarah Connor (Site Supervisor)',
        role: 'supervisor',
        passwordHash: '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8', // 'password'
        createdAt: new Date().toISOString(),
      },
    ];
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(defaultUsers));
    return defaultUsers;
  },

  getCurrentUser(): User | null {
    try {
      const stored = localStorage.getItem(CURRENT_USER_KEY);
      if (!stored) return null;
      const parsed = JSON.parse(stored);
      // Support both legacy direct User objects and TTL-wrapped StoredSession
      if (parsed && typeof parsed === 'object' && 'expiresAt' in parsed && 'user' in parsed) {
        const session = parsed as StoredSession;
        if (Date.now() > session.expiresAt) {
          localStorage.removeItem(CURRENT_USER_KEY);
          return null;
        }
        return session.user;
      }
      return parsed as User;
    } catch (e) {
      console.error(e);
    }
    return null;
  },

  async register(name: string, email: string, password: string, preferredRole?: UserRole): Promise<User> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@') || password.length < 6) {
      throw new Error('Provide a valid email and a password of at least 6 characters.');
    }

    const users = this.getUsers();
    const existing = users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      throw new Error('An account with this email already exists.');
    }

    // Role logic: First registered user is admin, otherwise preferredRole or 'supervisor'
    const isFirstUser = users.length === 0;
    const assignedRole: UserRole = isFirstUser ? 'admin' : preferredRole || 'supervisor';

    const passwordHash = await hashPassword(password);
    const newUser: User = {
      id: `user-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      email: cleanEmail,
      name: name.trim(),
      role: assignedRole,
      passwordHash,
      createdAt: new Date().toISOString(),
    };

    const updatedUsers = [...users, newUser];
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(updatedUsers));
    const session: StoredSession = { user: newUser, expiresAt: Date.now() + SESSION_TTL_MS };
    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(session));
    return newUser;
  },

  async login(email: string, password: string): Promise<User> {
    const cleanEmail = email.trim().toLowerCase();
    const attemptsMap = getAttemptsMap();
    const record = attemptsMap[cleanEmail] || { count: 0 };

    // Rate-limit check for demo auth security hardening
    if (record.lockedUntil && Date.now() < record.lockedUntil) {
      const remainingSec = Math.ceil((record.lockedUntil - Date.now()) / 1000);
      throw new Error(`Too many failed attempts. Please wait ${remainingSec}s before trying again.`);
    }

    const users = this.getUsers();
    const user = users.find((u) => u.email.toLowerCase() === cleanEmail);

    const failAttempt = (): never => {
      const nextCount = (record.lockedUntil && Date.now() >= record.lockedUntil ? 0 : record.count) + 1;
      const nextRecord: AttemptRecord = { count: nextCount };
      if (nextCount >= MAX_FAILED_ATTEMPTS) {
        nextRecord.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
      }
      attemptsMap[cleanEmail] = nextRecord;
      saveAttemptsMap(attemptsMap);
      throw new Error('Invalid email or password.');
    };

    if (!user) {
      return failAttempt();
    }

    const inputHash = await hashPassword(password);
    if (user.passwordHash && user.passwordHash !== inputHash) {
      // Allow seamless upgrade only if an older default admin record holds the legacy 'admin' hash
      const isLegacyDefaultAdmin =
        user.id === 'user-admin-default' &&
        password === 'admin123' &&
        user.passwordHash === '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918';

      if (isLegacyDefaultAdmin) {
        user.passwordHash = inputHash;
        const upgradedUsers = users.map((u) => (u.id === user.id ? user : u));
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(upgradedUsers));
      } else {
        return failAttempt();
      }
    }

    // Clear failed attempts on success
    if (attemptsMap[cleanEmail]) {
      delete attemptsMap[cleanEmail];
      saveAttemptsMap(attemptsMap);
    }

    const session: StoredSession = { user, expiresAt: Date.now() + SESSION_TTL_MS };
    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(session));
    return user;
  },

  async requestPasswordReset(email: string): Promise<{
    email: string;
    expiresInMinutes: number;
    previewCode: string;
  }> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Please enter a valid work email address.');
    }

    const resetsMap = getResetTokensMap();
    const existingRecord = resetsMap[cleanEmail];
    if (existingRecord?.lockedUntil && Date.now() < existingRecord.lockedUntil) {
      const remainingSec = Math.ceil((existingRecord.lockedUntil - Date.now()) / 1000);
      throw new Error(`Too many recovery attempts. Please wait ${remainingSec}s before requesting another code.`);
    }

    const users = this.getUsers();
    const user = users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      throw new Error('No registered account found for that email address.');
    }

    const code = generateSecure6DigitCode();
    const codeHash = await hashPassword(code);

    resetsMap[cleanEmail] = {
      codeHash,
      expiresAt: Date.now() + RESET_TOKEN_TTL_MS,
      attemptsLeft: MAX_RESET_ATTEMPTS,
      used: false,
    };
    saveResetTokensMap(resetsMap);

    return {
      email: cleanEmail,
      expiresInMinutes: 10,
      previewCode: code,
    };
  },

  async resetPassword(email: string, code: string, newPassword: string): Promise<void> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Please provide a valid work email address.');
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      throw new Error('Enter the 6-digit recovery code.');
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters long.');
    }

    const resetsMap = getResetTokensMap();
    const record = resetsMap[cleanEmail];

    if (!record || record.used) {
      throw new Error('No active recovery code found. Please request a new recovery code.');
    }
    if (record.lockedUntil && Date.now() < record.lockedUntil) {
      const remainingSec = Math.ceil((record.lockedUntil - Date.now()) / 1000);
      throw new Error(`Too many invalid recovery attempts. Please wait ${remainingSec}s and request a new code.`);
    }
    if (Date.now() > record.expiresAt) {
      delete resetsMap[cleanEmail];
      saveResetTokensMap(resetsMap);
      throw new Error('Recovery code has expired. Please request a new one.');
    }

    const inputCodeHash = await hashPassword(cleanCode);
    if (!record.codeHash || inputCodeHash !== record.codeHash) {
      const remaining = Math.max(0, record.attemptsLeft - 1);
      if (remaining === 0) {
        resetsMap[cleanEmail] = {
          ...record,
          codeHash: '',
          attemptsLeft: 0,
          used: true,
          lockedUntil: Date.now() + LOCKOUT_DURATION_MS,
        };
        saveResetTokensMap(resetsMap);
        throw new Error('Invalid recovery code. Too many failed attempts; wait 60s and request a new code.');
      }
      resetsMap[cleanEmail] = {
        ...record,
        attemptsLeft: remaining,
      };
      saveResetTokensMap(resetsMap);
      throw new Error(`Invalid recovery code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`);
    }

    const users = this.getUsers();
    const userIndex = users.findIndex((u) => u.email.toLowerCase() === cleanEmail);
    if (userIndex === -1) {
      throw new Error('Account no longer exists.');
    }

    const newPasswordHash = await hashPassword(newPassword);
    const updatedUsers = users.map((u, idx) =>
      idx === userIndex ? { ...u, passwordHash: newPasswordHash } : u
    );
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(updatedUsers));

    // Invalidate token immediately (single-use) and clear any prior login lockout
    delete resetsMap[cleanEmail];
    saveResetTokensMap(resetsMap);

    const attemptsMap = getAttemptsMap();
    if (attemptsMap[cleanEmail]) {
      delete attemptsMap[cleanEmail];
      saveAttemptsMap(attemptsMap);
    }
  },

  logout(): void {
    localStorage.removeItem(CURRENT_USER_KEY);
  },
};

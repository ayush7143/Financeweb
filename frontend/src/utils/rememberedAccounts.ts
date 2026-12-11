export interface RememberedAccount {
  email: string;
  name?: string;
  profileImageUrl?: string;
  accountType?: 'individual' | 'business';
  lastUsedAt: string;
}

const ACCOUNTS_KEY = 'fincore.auth.rememberedAccounts';
const ENABLED_KEY = 'fincore.auth.rememberAccountsEnabled';
const MAX_REMEMBERED_ACCOUNTS = 6;
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isRememberedAccountsEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function clearRememberedAccounts(): void {
  try {
    localStorage.removeItem(ACCOUNTS_KEY);
  } catch {
    // ignore storage restrictions
  }
}

export function setRememberedAccountsEnabled(enabled: boolean): void {
  try {
    if (enabled) {
      localStorage.setItem(ENABLED_KEY, 'true');
    } else {
      localStorage.setItem(ENABLED_KEY, 'false');
      localStorage.removeItem(ACCOUNTS_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

function sanitizeAccountRecord(raw: unknown): RememberedAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const email = typeof r.email === 'string' ? r.email.trim().toLowerCase() : '';
  if (!SIMPLE_EMAIL_RE.test(email)) return null;

  const name =
    typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 100) : undefined;
  const rawImg = typeof r.profileImageUrl === 'string' ? r.profileImageUrl.trim() : '';
  const profileImageUrl =
    rawImg && (rawImg.startsWith('/') || rawImg.startsWith('https://') || rawImg.startsWith('http://'))
      ? rawImg
      : undefined;
  const accountType =
    r.accountType === 'individual' || r.accountType === 'business' ? r.accountType : undefined;
  const lastUsedAt =
    typeof r.lastUsedAt === 'string' && !Number.isNaN(Date.parse(r.lastUsedAt))
      ? r.lastUsedAt
      : new Date().toISOString();

  // Security guarantee: strictly persist non-sensitive public identifier metadata only
  return {
    email,
    name,
    profileImageUrl,
    accountType,
    lastUsedAt,
  };
}

export function getRememberedAccounts(): RememberedAccount[] {
  if (!isRememberedAccountsEnabled()) return [];
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const clean: RememberedAccount[] = [];
    for (const item of parsed) {
      const normalized = sanitizeAccountRecord(item);
      if (normalized && !seen.has(normalized.email)) {
        seen.add(normalized.email);
        clean.push(normalized);
      }
    }
    return clean.slice(0, MAX_REMEMBERED_ACCOUNTS);
  } catch {
    return [];
  }
}

export function saveRememberedAccount(input: {
  email?: string | null;
  name?: string | null;
  profileImageUrl?: string | null;
  accountType?: 'individual' | 'business' | null;
}): RememberedAccount[] {
  if (!isRememberedAccountsEnabled()) return [];
  const nextEntry = sanitizeAccountRecord({
    email: input.email,
    name: input.name,
    profileImageUrl: input.profileImageUrl,
    accountType: input.accountType,
    lastUsedAt: new Date().toISOString(),
  });
  if (!nextEntry) return getRememberedAccounts();

  const existing = getRememberedAccounts().filter((a) => a.email !== nextEntry.email);
  const updated = [nextEntry, ...existing].slice(0, MAX_REMEMBERED_ACCOUNTS);
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage restrictions
  }
  return updated;
}

export function removeRememberedAccount(email: string): RememberedAccount[] {
  const target = email.trim().toLowerCase();
  const updated = getRememberedAccounts().filter((a) => a.email !== target);
  try {
    if (updated.length === 0) {
      localStorage.removeItem(ACCOUNTS_KEY);
    } else {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(updated));
    }
  } catch {
    // ignore storage restrictions
  }
  return updated;
}

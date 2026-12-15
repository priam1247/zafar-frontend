/* In-memory demo store for Study Malawi auth. Server restart clears it. */

export type User = {
  email: string;
  password: string;
  createdAt: number;
};

type GlobalStore = {
  __smUsers?: Map<string, User>;
  __smSessions?: Map<string, string>;
};

const g = globalThis as unknown as GlobalStore;

export const users: Map<string, User> = g.__smUsers ?? (g.__smUsers = new Map());

export const sessions: Map<string, string> = g.__smSessions ?? (g.__smSessions = new Map());

export function issueToken(): string {
  return 'sm_' + crypto.randomUUID().replace(/-/g, '');
}

export function emailOk(e: unknown): e is string {
  return typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
}

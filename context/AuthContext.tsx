import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile } from '../types';
import { MockService } from '../services/mockService';

interface AuthContextType {
  user: UserProfile | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string; code?: string }>;
  signOut: () => void;
  updateUser: (user: UserProfile) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/* Every request to the app's own API carries the login session token. */
const SESSION_KEY = 'auth_session';
export const sessionToken = (): string => {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')?.token || ''; } catch { return ''; }
};
if (typeof window !== 'undefined' && !(window as any).__irv2FetchPatched) {
  (window as any).__irv2FetchPatched = true;
  const orig = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const sameApp = url.startsWith('/api') || url.startsWith(`${window.location.origin}/api`);
    const token = sameApp ? sessionToken() : '';
    if (!token) return orig(input, init);
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    if (!headers.has('x-session')) headers.set('x-session', token);
    return orig(input, { ...init, headers });
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Restore the saved session, then confirm with the server that it is still valid
    const stored = localStorage.getItem(SESSION_KEY);
    let parsed: any = null;
    try { parsed = stored ? JSON.parse(stored) : null; } catch { parsed = null; }
    if (!parsed?.token) {                      // sessions from before this update have no token: log in again
      localStorage.removeItem(SESSION_KEY);
      setIsLoading(false);
      return;
    }
    setUser(parsed);
    setIsLoading(false);
    fetch('/api/session').then(async r => {
      if (r.status === 401) { setUser(null); localStorage.removeItem(SESSION_KEY); return; }
      if (r.ok) { const fresh = await r.json(); const next = { ...fresh, token: parsed.token }; setUser(next); localStorage.setItem(SESSION_KEY, JSON.stringify(next)); }
    }).catch(() => { /* offline: keep the saved session */ });
  }, []);

  const signIn = async (email: string, pass: string) => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pass }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setIsLoading(false); return { ok: false, error: body.error || 'Login failed.', code: body.code }; }
      const validUser = body as UserProfile & { token: string };
      setUser(validUser);
      localStorage.setItem(SESSION_KEY, JSON.stringify(validUser));
      await MockService.addAuditLog({
        id: `log-${Date.now()}`,
        action: 'LOGIN',
        user: validUser.fullName,
        timestamp: new Date().toISOString(),
        details: 'Successful Login'
      }).catch(() => {});
      setIsLoading(false);
      return { ok: true };
    } catch (e) {
      console.error(e);
      setIsLoading(false);
      return { ok: false, error: 'The server is not reachable.' };
    }
  };

  const signOut = () => {
    fetch('/api/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    localStorage.removeItem(SESSION_KEY);
  };

  const updateUser = (updatedUser: UserProfile) => {
    const next = { ...updatedUser, token: (updatedUser as any).token || sessionToken() };
    setUser(next);
    localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, signIn, signOut, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
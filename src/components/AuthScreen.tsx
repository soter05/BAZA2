import { useState } from 'react';
import { Lock, LogIn, MessageCircle, ShieldCheck, UserPlus } from 'lucide-react';
import { INVITE_CODE, login, register } from '@/lib/auth';
import type { User } from '@/types';

interface Props {
  onAuthed: (user: User) => void;
}

type Mode = 'login' | 'register';

export default function AuthScreen({ onAuthed }: Props) {
  const [mode, setMode] = useState<Mode>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError('Please fill in your username and password.');
      return;
    }
    if (inviteCode.trim().toUpperCase() !== INVITE_CODE) {
      setError('Invalid invite code. Ask the group admin for the current one.');
      return;
    }

    setBusy(true);
    const res = mode === 'register' ? await register(username, password) : await login(username, password);
    setBusy(false);

    if (res.error || !res.user) {
      setError(res.error ?? 'Something went wrong. Please try again.');
      return;
    }
    onAuthed(res.user);
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-10 animate-fade">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="h-20 w-20 rounded-full bg-gradient-to-br from-tg-accent to-tg-accentDown flex items-center justify-center shadow-lg shadow-tg-accentDown/30 mb-4">
            <MessageCircle className="h-10 w-10 text-white" strokeWidth={1.8} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">The Bunker</h1>
          <p className="text-sm text-tg-muted mt-1 text-center">
            A private messenger for the inner circle.
          </p>
        </div>

        <form
          onSubmit={submit}
          className="bg-tg-panel rounded-2xl p-5 shadow-xl shadow-black/30 border border-white/5"
        >
          <div className="flex rounded-xl bg-tg-bg p-1 mb-5">
            {(['register', 'login'] as Mode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                disabled={busy}
                className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
                  mode === m
                    ? 'bg-tg-accentDown text-white'
                    : 'text-tg-muted hover:text-tg-text'
                }`}
              >
                {m === 'register' ? 'Sign up' : 'Log in'}
              </button>
            ))}
          </div>

          <label className="block text-xs font-medium text-tg-muted mb-1.5" htmlFor="username">
            Username
          </label>
          <div className="relative mb-4">
            <UserPlus className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tg-muted" />
            <input
              id="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="your_handle"
              autoComplete="username"
              autoCapitalize="none"
              className="w-full bg-tg-bg border border-white/5 rounded-xl pl-9 pr-3 py-2.5 text-sm placeholder:text-tg-muted/60 focus:outline-none focus:border-tg-accent/60 transition-colors"
            />
          </div>

          <label className="block text-xs font-medium text-tg-muted mb-1.5" htmlFor="password">
            Password
          </label>
          <div className="relative mb-4">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tg-muted" />
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'At least 6 characters' : 'Your password'}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              className="w-full bg-tg-bg border border-white/5 rounded-xl pl-9 pr-3 py-2.5 text-sm placeholder:text-tg-muted/60 focus:outline-none focus:border-tg-accent/60 transition-colors"
            />
          </div>

          <label className="block text-xs font-medium text-tg-muted mb-1.5" htmlFor="invite">
            Invite code
          </label>
          <div className="relative mb-2">
            <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tg-muted" />
            <input
              id="invite"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Enter the secret code"
              autoCapitalize="characters"
              className="w-full bg-tg-bg border border-white/5 rounded-xl pl-9 pr-3 py-2.5 text-sm tracking-widest uppercase placeholder:text-tg-muted/60 placeholder:tracking-normal placeholder:normal-case focus:outline-none focus:border-tg-accent/60 transition-colors"
            />
          </div>

          {error && <p className="text-sm text-red-400 mb-2">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full mt-3 bg-tg-accentDown hover:bg-tg-accent active:bg-tg-accentDown text-white font-medium rounded-xl py-3 text-sm transition-colors disabled:opacity-60"
          >
            {busy
              ? mode === 'register'
                ? 'Creating account...'
                : 'Logging in...'
              : mode === 'register'
                ? 'Create account'
                : 'Log in'}
          </button>
        </form>

        <p className="text-center text-xs text-tg-muted mt-6">
          Invite only. Every account needs the current secret code.
        </p>
      </div>
    </div>
  );
}

import { supabase } from '@/lib/supabase';
import { toUser } from '@/lib/adapters';
import type { User } from '@/types';

export const INVITE_CODE = 'BAZA';
const FAKE_EMAIL_DOMAIN = '@example.com';

function fakeEmail(username: string) {
  return `${username.trim().toLowerCase()}${FAKE_EMAIL_DOMAIN}`;
}

function friendlyAuthError(error: string): string {
  if (error.includes('already registered') || error.includes('already exists')) {
    return `That username is already taken. Try another one. (${error})`;
  }
  if (error.includes('Invalid login credentials')) {
    return `Wrong username or password. (${error})`;
  }
  return error;
}

export interface AuthResult {
  user?: User;
  error?: string;
}

export async function register(username: string, password: string): Promise<AuthResult> {
  const name = username.trim();
  if (!name) return { error: 'Please enter a username.' };
  if (password.length < 6) {
    return { error: 'Password must be at least 6 characters.' };
  }

  const { data, error } = await supabase.auth.signUp({
    email: fakeEmail(name),
    password,
    options: { data: { username: name } },
  });

  if (error) return { error: friendlyAuthError(error.message) };
  if (!data.user) return { error: 'Sign up returned no user. Please try again.' };

  return { user: toUser(data.user.id, name) };
}

export async function login(username: string, password: string): Promise<AuthResult> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: fakeEmail(username),
    password,
  });

  if (error) return { error: friendlyAuthError(error.message) };
  if (!data.user) return { error: 'Login returned no user. Please try again.' };

  return { user: toUser(data.user.id, username.trim()) };
}

export async function getProfile(userId: string): Promise<User | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  return toUser(data.id, data.username);
}

export async function ensureProfile(userId: string, username: string): Promise<User> {
  const existing = await getProfile(userId);
  if (existing) return existing;

  const { data, error } = await supabase
    .from('profiles')
    .insert({ id: userId, username })
    .select('id, username')
    .maybeSingle();

  if (error) {
    // Supabase may have created the profile asynchronously right after our check
    if (error.code === '23505') {
      const retry = await getProfile(userId);
      if (retry) return retry;
    }
    console.error('Failed to create profile:', error.message);
  }
  return { id: userId, username, joinedAt: 0 };
}

export async function listMembers(): Promise<User[]> {
  const { data, error } = await supabase.from('profiles').select('id, username');

  if (error || !data) return [];
  return data.map((p) => toUser(p.id, p.username));
}

export async function signOut() {
  await supabase.auth.signOut();
}

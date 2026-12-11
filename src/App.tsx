import { useEffect, useState } from 'react';
import type { User } from '@/types';
import { supabase } from '@/lib/supabase';
import { ensureProfile } from '@/lib/auth';
import AuthScreen from '@/components/AuthScreen';
import ChatRoom from '@/components/ChatRoom';

function App() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const sessionUser = data.session?.user;
      if (sessionUser) {
        const profile = await ensureProfile(
          sessionUser.id,
          sessionUser.user_metadata?.username ?? 'member'
        );
        setUser(profile);
      }
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        setUser(null);
        return;
      }
      (async () => {
        const profile = await ensureProfile(
          session.user.id,
          session.user.user_metadata?.username ?? 'member'
        );
        setUser(profile);
      })();
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    document.title = 'The Bunker — Private Messenger';
  }, []);

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-tg-bg">
        <div className="h-10 w-10 rounded-full border-2 border-tg-muted border-t-tg-accent animate-spin" />
      </div>
    );
  }

  return user ? (
    <ChatRoom initialUser={user} onLogout={() => setUser(null)} />
  ) : (
    <AuthScreen onAuthed={(u) => setUser(u)} />
  );
}

export default App;

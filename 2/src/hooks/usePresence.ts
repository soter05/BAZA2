import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export function usePresence(userId: string): string[] {
  const [onlineIds, setOnlineIds] = useState<string[]>([]);

  useEffect(() => {
    const channel = supabase.channel('members-presence', {
      config: { presence: { key: userId } },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        setOnlineIds(Object.keys(channel.presenceState()).map(String));
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          channel.track({ user_id: userId, online_at: new Date().toISOString() });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return onlineIds;
}

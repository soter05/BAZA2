import { useEffect } from 'react';
import { Users, X } from 'lucide-react';
import type { User } from '@/types';

interface Props {
  members: User[];
  onlineIds: string[];
  onClose: () => void;
}

export default function MembersDrawer({ members, onlineIds, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const online = new Set(onlineIds);
  const sorted = [...members].sort(
    (a, b) => Number(online.has(b.id)) - Number(online.has(a.id)) || a.username.localeCompare(b.username)
  );

  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 animate-fade" />
      <aside
        className="absolute right-0 top-0 h-full w-full max-w-xs bg-tg-panel border-l border-white/5 shadow-2xl flex flex-col animate-slide-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/5">
          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-tg-accent to-tg-accentDown flex items-center justify-center shrink-0">
            <Users className="h-4 w-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-[15px] leading-tight">Members</h2>
            <p className="text-xs text-tg-muted">
              {members.length} member{members.length === 1 ? '' : 's'} · {online.size} online
            </p>
          </div>
          <button
            onClick={onClose}
            title="Close"
            className="h-9 w-9 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/5 active:scale-90 transition-all"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto chat-scroll py-2">
          {sorted.length === 0 && (
            <p className="text-sm text-tg-muted text-center px-6 py-8">No members found.</p>
          )}
          {sorted.map((m) => {
            const isOnline = online.has(m.id);
            return (
              <div key={m.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-white/5 transition-colors">
                <div className="relative shrink-0">
                  <div className="h-10 w-10 rounded-full bg-gradient-to-br from-tg-accent to-tg-accentDown flex items-center justify-center text-white font-semibold text-sm uppercase">
                    {m.username.charAt(0)}
                  </div>
                  {isOnline && (
                    <span
                      title="Online"
                      className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-green-500 border-2 border-tg-panel"
                    />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {m.username}
                    {isOnline && <span className="text-xs text-green-400 ml-2">Online</span>}
                  </p>
                  <p className="text-xs text-tg-muted">
                    {isOnline ? 'Active in the chat' : 'Offline'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}

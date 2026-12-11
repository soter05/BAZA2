import { useEffect, useMemo, useState } from 'react';
import { Image as ImageIcon, Info, MessageSquare, Users, X } from 'lucide-react';
import Avatar from '@/components/Avatar';
import MediaViewer from '@/components/MediaViewer';
import type { MediaItem, User } from '@/types';

interface Props {
  groupName: string;
  members: User[];
  onlineIds: string[];
  currentUserId: string;
  media: MediaItem[];
  unreadByUser: Map<string, number>;
  onOpenDm: (user: User) => void;
  onClose: () => void;
}

type Tab = 'members' | 'media';

export default function MembersDrawer({
  groupName,
  members,
  onlineIds,
  currentUserId,
  media,
  unreadByUser,
  onOpenDm,
  onClose,
}: Props) {
  const [tab, setTab] = useState<Tab>('members');
  const [viewerItem, setViewerItem] = useState<MediaItem | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !viewerItem) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, viewerItem]);

  const online = new Set(onlineIds);
  const others = members.filter((m) => m.id !== currentUserId);
  const sorted = [...others].sort(
    (a, b) =>
      (unreadByUser.get(b.id) ?? 0) - (unreadByUser.get(a.id) ?? 0) ||
      Number(online.has(b.id)) - Number(online.has(a.id)) ||
      a.username.localeCompare(b.username)
  );
  const sortedMedia = useMemo(
    () => [...media].sort((a, b) => b.createdAt - a.createdAt),
    [media]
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
            <Info className="h-4 w-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-[15px] leading-tight truncate">{groupName}</h2>
            <p className="text-xs text-tg-muted">
              {members.length} member{members.length === 1 ? '' : 's'} · {online.size} online ·{' '}
              {sortedMedia.length} item{sortedMedia.length === 1 ? '' : 's'}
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

        <div className="flex gap-1 px-3 pt-2.5 border-b border-white/5">
          {(
            [
              ['members', Users, 'Members'],
              ['media', ImageIcon, 'Media'],
            ] as const
          ).map(([key, Icon, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-sm rounded-t-lg border-b-2 transition-colors ${
                tab === key
                  ? 'border-tg-accent text-white font-medium'
                  : 'border-transparent text-tg-muted hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        {tab === 'members' && (
          <div className="flex-1 overflow-y-auto chat-scroll py-2">
            {sorted.length === 0 && (
              <p className="text-sm text-tg-muted text-center px-6 py-8">
                No other members yet. Invite friends to start private chats.
              </p>
            )}
            {sorted.map((m) => {
              const isOnline = online.has(m.id);
              const unread = unreadByUser.get(m.id) ?? 0;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onOpenDm(m)}
                  title={`Message ${m.username}`}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/5 transition-colors text-left"
                >
                  <div className="relative shrink-0">
                    <Avatar username={m.username} avatarUrl={m.avatarUrl} size={40} />
                    {isOnline && (
                      <span
                        title="Online"
                        className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-green-500 border-2 border-tg-panel"
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{m.username}</p>
                    <p className="text-xs text-tg-muted">
                      {isOnline ? 'Active in the chat' : 'Offline'}
                    </p>
                  </div>
                  {unread > 0 && (
                    <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-tg-accentDown text-white text-[11px] font-semibold flex items-center justify-center">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                  <MessageSquare className="h-4 w-4 text-tg-muted shrink-0" />
                </button>
              );
            })}
          </div>
        )}

        {tab === 'media' && (
          <div className="flex-1 overflow-y-auto chat-scroll p-3">
            {sortedMedia.length === 0 ? (
              <p className="text-sm text-tg-muted text-center px-6 py-8">
                No photos or videos shared in the group yet.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {sortedMedia.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setViewerItem(item)}
                    title={`${item.senderName} · ${new Date(item.createdAt).toLocaleString()}`}
                    className="relative aspect-square rounded-md overflow-hidden bg-tg-bg group focus:outline-none focus-visible:ring-2 focus-visible:ring-tg-accent"
                  >
                    {item.mediaType === 'image' ? (
                      <img
                        src={item.mediaUrl}
                        alt={`Shared by ${item.senderName}`}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform group-hover:scale-105"
                      />
                    ) : (
                      <>
                        <video
                          src={item.mediaUrl}
                          preload="metadata"
                          muted
                          className="w-full h-full object-cover transition-transform group-hover:scale-105"
                        />
                        <span className="absolute bottom-1 right-1 flex items-center gap-0.5 rounded bg-black/70 px-1 py-0.5 text-[10px] font-medium text-white">
                          <ImageIcon className="h-3 w-3" />
                          Video
                        </span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </aside>

      {viewerItem && <MediaViewer item={viewerItem} onClose={() => setViewerItem(null)} />}
    </div>
  );
}

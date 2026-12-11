import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  LogOut,
  MessageSquare,
  Pencil,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { MediaItem, Message, MessageReaction, ReactionEmoji, User } from '@/types';
import { getProfile, listMembers, signOut } from '@/lib/auth';
import { compressImage } from '@/lib/imageCompress';
import {
  DEFAULT_GROUP_NAME,
  messageThreadKey,
  threadKey,
  type ConversationView,
  type TypingController,
  deleteMessage,
  editMessage,
  extensionForBlob,
  fetchGroupSettings,
  fetchMessages,
  fetchMessagesSince,
  fetchReactions,
  fetchReactionsForMessage,
  markMessagesRead,
  renameGroup,
  sendMessage,
  setPinned,
  subscribeToGroupSettings,
  subscribeToMessageChanges,
  subscribeToTyping,
  toggleReaction,
  uploadMedia,
  type MediaUpload,
} from '@/lib/chat';
import {
  enableNotifications,
  isChimeMuted,
  notificationPermission,
  playChime,
  setChimeMuted as persistChimeMuted,
  showMessageNotification,
} from '@/lib/notifications';
import MessageList, { type ReactionGroup } from '@/components/MessageList';
import ChatInput from '@/components/ChatInput';
import VideoNoteRecorder from '@/components/VideoNoteRecorder';
import MembersDrawer from '@/components/MembersDrawer';
import ProfileModal from '@/components/ProfileModal';
import Avatar from '@/components/Avatar';
import { usePresence } from '@/hooks/usePresence';

interface Props {
  initialUser: User;
  onLogout: () => void;
}

type DmListOpen = boolean;

function groupReactions(
  reactions: MessageReaction[],
  currentUserId: string
): Map<string, ReactionGroup[]> {
  const map = new Map<string, Map<ReactionEmoji, { count: number; mine: boolean }>>();
  for (const r of reactions) {
    const perMessage = map.get(r.messageId) ?? new Map();
    const entry = perMessage.get(r.emoji) ?? { count: 0, mine: false };
    entry.count += 1;
    if (r.userId === currentUserId) entry.mine = true;
    perMessage.set(r.emoji, entry);
    map.set(r.messageId, perMessage);
  }
  const result = new Map<string, ReactionGroup[]>();
  for (const [messageId, perMessage] of map) {
    result.set(
      messageId,
      [...perMessage.entries()]
        .map(([emoji, e]) => ({ emoji, count: e.count, mine: e.mine }))
        .sort((a, b) => b.count - a.count)
    );
  }
  return result;
}

function messagePreview(m: Message): string {
  if (m.text) return m.text;
  switch (m.mediaType) {
    case 'image':
      return 'Photo';
    case 'video':
      return 'Video';
    case 'voice':
      return 'Voice message';
    case 'video_note':
      return 'Video note';
    default:
      return 'Message';
  }
}

export default function ChatRoom({ initialUser, onLogout }: Props) {
  const [user, setUser] = useState<User>(initialUser);
  const [members, setMembers] = useState<User[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reactions, setReactions] = useState<MessageReaction[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<MediaUpload | null>(null);
  const [videoNoteOpen, setVideoNoteOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState<DmListOpen>(false);
  const [view, setView] = useState<ConversationView>('group');
  const [replyTarget, setReplyTarget] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [groupName, setGroupName] = useState(DEFAULT_GROUP_NAME);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  // Threads the user has looked away from while unread messages were present;
  // unread counts stay cleared once the thread is visited.
  const [unreadCounts, setUnreadCounts] = useState<Map<string, number>>(new Map());
  const [chimeMuted, setChimeMuted] = useState(isChimeMuted());
  const [perm, setPerm] = useState(notificationPermission());
  // threadKey -> (userId -> username) of people currently typing there
  const [typingByThread, setTypingByThread] = useState<Map<string, Map<string, string>>>(new Map());
  const [pageVisible, setPageVisible] = useState(!document.hidden);
  const onlineIds = usePresence(user.id);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;
  const viewRef = useRef<ConversationView>(view);
  viewRef.current = view;
  const typingCtrlRef = useRef<TypingController | null>(null);
  const typingTimersRef = useRef(new Map<string, number>());

  useEffect(() => {
    const onVis = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    let active = true;

    getProfile(initialUser.id).then((profile) => {
      if (active && profile) setUser(profile);
    });

    listMembers().then((m) => {
      if (active) setMembers(m);
    });

    fetchMessages().then((msgs) => {
      if (active) setMessages(msgs);
    });

    fetchReactions().then((rs) => {
      if (active) setReactions(rs);
    });

    fetchGroupSettings().then((name) => {
      if (active) setGroupName(name);
    });

    const unsubscribeSettings = subscribeToGroupSettings((name) => {
      if (active) setGroupName(name);
    });

    const unsubscribe = subscribeToMessageChanges({
      onInsert: (incoming) => {
        if (!active) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          return [...prev, incoming];
        });
        if (incoming.senderId === initialUser.id) return;
        const key = messageThreadKey(incoming, initialUser.id);
        const currentView = viewRef.current;
        const currentViewKey = threadKey(currentView);
        const isCurrent =
          key === currentViewKey || (currentView !== 'group' && key === `dm:${currentView.userId}`);
        if (document.hidden || !isCurrent) {
          setUnreadCounts((prev) => {
            const next = new Map(prev);
            next.set(key, (next.get(key) ?? 0) + 1);
            return next;
          });
          if (document.hidden) {
            playChime();
            showMessageNotification(incoming.senderName, messagePreview(incoming));
          }
        }
      },
      onUpdate: (updated) => {
        if (!active) return;
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? { ...updated } : m))
        );
      },
      onDelete: (messageId, oldRow) => {
        if (!active) return;
        const key = oldRow.dmWith
          ? `dm:${oldRow.senderId === initialUser.id ? oldRow.dmWith : oldRow.senderId}`
          : 'group';
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
        setReactions((prev) => prev.filter((r) => r.messageId !== messageId));
        setUnreadCounts((prev) => {
          if (!prev.has(key)) return prev;
          const next = new Map(prev);
          next.set(key, Math.max(0, (next.get(key) ?? 1) - 1));
          return next;
        });
      },
      onReaction: (reaction, reactionId) => {
        if (!active) return;
        if (!reaction) {
          // DELETE event: reactionId is the reaction row id that was removed
          setReactions((prev) => prev.filter((r) => r.id !== reactionId));
          return;
        }
        setReactions((prev) => {
          if (prev.some((r) => r.id === reaction.id)) return prev;
          return [...prev, reaction];
        });
      },
    });

    // Fallback: catch any message realtime missed (connection drops, etc.).
    // Only merges rows that aren't already present, so nothing re-renders otherwise.
    const pollTimer = window.setInterval(async () => {
      if (!active || document.hidden) return;
      const current = messagesRef.current;
      if (current.length === 0) return;
      const latest = current[current.length - 1];
      const fresh = await fetchMessagesSince(new Date(latest.createdAt).toISOString());
      if (!active || fresh.length === 0) return;
      setMessages((prev) => {
        const known = new Set(prev.map((m) => m.id));
        const additions = fresh.filter((m) => !known.has(m.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
    }, 2000);

    return () => {
      active = false;
      unsubscribe();
      unsubscribeSettings();
      window.clearInterval(pollTimer);
    };
  }, [initialUser.id]);

  // Visible messages for the active view (group room or a private thread)
  const visibleMessages = useMemo(() => {
    if (view === 'group') return messages.filter((m) => m.dmWith === null);
    return messages.filter(
      (m) =>
        m.dmWith === view.userId &&
        (m.senderId === view.userId || m.senderId === user.id)
    );
  }, [messages, view, user.id]);

  const reactionsByMessage = useMemo(
    () => groupReactions(reactions, user.id),
    [reactions, user.id]
  );

  const memberAvatars = useMemo(
    () => new Map(members.map((m) => [m.id, m.avatarUrl])),
    [members]
  );

  const pinnedMessage = useMemo(() => {
    const pinned = visibleMessages.filter((m) => m.pinned);
    if (pinned.length === 0) return null;
    return pinned[pinned.length - 1]; // newest pin wins as the single banner
  }, [visibleMessages]);

  // Total unread across all private threads, shown in the tab title
  const totalUnread = useMemo(
    () => [...unreadCounts.entries()].reduce((sum, [k, v]) => (k === 'group' ? sum : sum + v), 0),
    [unreadCounts]
  );

  const groupUnread = unreadCounts.get('group') ?? 0;

  // Title badge: (n) BAZA — counts everything unread (group + DMs)
  const totalAllUnread = groupUnread + totalUnread;
  useEffect(() => {
    document.title = totalAllUnread > 0 ? `(${totalAllUnread}) BAZA` : 'BAZA';
  }, [totalAllUnread]);

  // Clear a thread's unread count when it is opened or new messages arrive while open
  useEffect(() => {
    const key = threadKey(view);
    setUnreadCounts((prev) => (prev.has(key) ? (() => {
      const next = new Map(prev);
      next.delete(key);
      return next;
    })() : prev));
  }, [view, visibleMessages.length]);

  const groupMedia = useMemo<MediaItem[]>(
    () =>
      messages
        .filter(
          (m) =>
            m.dmWith === null &&
            m.mediaUrl !== null &&
            (m.mediaType === 'image' || m.mediaType === 'video')
        )
        .map((m) => ({
          id: m.id,
          mediaUrl: m.mediaUrl as string,
          mediaType: m.mediaType as 'image' | 'video',
          senderName: m.senderName,
          createdAt: m.createdAt,
        })),
    [messages]
  );

  const openDm = useCallback(
    (partner: { id: string; username: string }) => {
      setEditingMessage(null);
      setReplyTarget(null);
      setMembersOpen(false);
      setView({ userId: partner.id });
    },
    []
  );

  const handlePickFile = async (file: File) => {
    setSendError(null);
    setUploading(true);
    const isImage = file.type.startsWith('image/');

    if (isImage) {
      try {
        const { blob } = await compressImage(file, 1280);
        const result = await uploadMedia(user.id, blob, {
          type: 'image',
          extension: 'jpg',
          contentType: 'image/jpeg',
        });
        setUploading(false);
        if (result.error || !result.upload) {
          setSendError(result.error ?? 'Upload failed. Please try again.');
          return;
        }
        setPendingMedia(result.upload);
      } catch {
        setUploading(false);
        setSendError('Could not read that image. Please try a different file.');
      }
      return;
    }

    const result = await uploadMedia(user.id, file, {
      type: 'video',
      extension: file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'bin',
    });
    setUploading(false);
    if (result.error || !result.upload) {
      setSendError(result.error ?? 'Upload failed. Please try again.');
      return;
    }
    setPendingMedia(result.upload);
  };

  const handleSendVoice = async (blob: Blob, duration: number) => {
    setSendError(null);
    setUploading(true);
    const result = await uploadMedia(user.id, blob, {
      type: 'voice',
      extension: extensionForBlob(blob, 'webm'),
    });
    if (result.error || !result.upload) {
      setUploading(false);
      setSendError(result.error ?? 'Upload failed. Please try again.');
      return;
    }
    const msg = await sendMessage(
      user.id,
      user.username,
      '',
      { ...result.upload, duration },
      null,
      view === 'group' ? null : view.userId
    );
    setUploading(false);
    if (!msg) {
      setSendError('Voice message failed to send. Check your connection and try again.');
      return;
    }
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
  };

  const handleSendVideoNote = async (blob: Blob, duration: number) => {
    setSendError(null);
    if (blob.size === 0) {
      window.alert('Recorded video is empty');
      return;
    }
    setUploading(true);
    const result = await uploadMedia(user.id, blob, {
      type: 'video_note',
      extension: extensionForBlob(blob, 'webm'),
      contentType: blob.type || 'video/webm',
    });
    if (result.error || !result.upload) {
      setUploading(false);
      window.alert(result.error ?? 'Upload failed. Please try again.');
      return;
    }
    const msg = await sendMessage(
      user.id,
      user.username,
      '',
      { ...result.upload, duration },
      null,
      view === 'group' ? null : view.userId
    );
    setUploading(false);
    if (!msg) {
      setSendError('Video note failed to send. Check your connection and try again.');
      return;
    }
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
  };

  const handleSend = async (text: string, media?: MediaUpload) => {
    stopTyping();
    // Edit mode: the composer's only submit route while editing
    if (editingMessage) {
      const updated = await editMessage(editingMessage.id, text);
      if (!updated) {
        setSendError('Could not save the edit. Please try again.');
        window.alert('Could not save the edit. Please try again.');
        return;
      }
      // Update immediately — don't wait for the realtime event to echo back
      setMessages((prev) =>
        prev.map((m) => (m.id === updated.id ? { ...updated, text } : m))
      );
      setEditingMessage(null);
      return;
    }

    setSendError(null);
    const repliedTo = replyTarget?.id ?? null;
    setPendingMedia(null);
    setReplyTarget(null);
    const msg = await sendMessage(
      user.id,
      user.username,
      text,
      media,
      repliedTo,
      view === 'group' ? null : view.userId
    );
    if (!msg) {
      setSendError('Message failed to send. Check your connection and try again.');
      return;
    }
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
  };

  const handleReact = async (messageId: string, emoji: ReactionEmoji) => {
    // Optimistic: flip the vote locally, then confirm with the server
    const mine = reactions.some(
      (r) => r.messageId === messageId && r.userId === user.id && r.emoji === emoji
    );
    if (mine) {
      setReactions((prev) =>
        prev.filter(
          (r) => !(r.messageId === messageId && r.userId === user.id && r.emoji === emoji)
        )
      );
    } else {
      setReactions((prev) => [
        ...prev,
        { id: `optimistic-${emoji}-${messageId}`, messageId, userId: user.id, emoji },
      ]);
    }

    const result = await toggleReaction(messageId, user.id, emoji);
    if (result.error) {
      setSendError(`Reaction failed: ${result.error}`);
      window.alert(`Reaction failed: ${result.error}`);
    }
    // Reconcile with the server's actual state for this message — realtime
    // events can be missed or out of order, so don't rely on them here
    const serverReactions = await fetchReactionsForMessage(messageId);
    if (serverReactions.length > 0 || !result.error) {
      setReactions((prev) => [
        ...prev.filter((r) => r.messageId !== messageId),
        ...serverReactions,
      ]);
    }
  };

  const handleDelete = async (m: Message) => {
    if (!window.confirm('Delete this message? This cannot be undone.')) return;
    const ok = await deleteMessage(m.id);
    if (!ok) {
      setSendError('Could not delete the message. Please try again.');
      return;
    }
    setMessages((prev) => prev.filter((x) => x.id !== m.id));
  };

  const handleTogglePin = async (m: Message) => {
    const ok = await setPinned(m.id, !m.pinned);
    if (!ok) {
      setSendError('Could not update the pin. Please try again.');
      return;
    }
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, pinned: !m.pinned } : x)));
  };

  const handleStartEdit = (m: Message) => {
    setReplyTarget(null);
    setEditingMessage(m);
  };

  const handleReply = (m: Message) => {
    setEditingMessage(null);
    setReplyTarget(m);
  };

  const handleEnableNotifications = async () => {
    const result = await enableNotifications();
    if (typeof result === 'string') setPerm(result);
    if (result === 'denied') {
      window.alert('Notifications are blocked. Enable them in your browser settings.');
    }
  };

  const handleToggleChime = () => {
    const next = !chimeMuted;
    setChimeMuted(next);
    persistChimeMuted(next);
  };

  const handleStartRename = () => {
    setRenameDraft(groupName);
    setRenaming(true);
  };

  const handleRenameSubmit = async () => {
    const next = renameDraft.trim();
    setRenaming(false);
    if (!next || next === groupName) return;
    const saved = await renameGroup(next, user.id);
    if (!saved) {
      setSendError('Could not rename the group. Please try again.');
      return;
    }
    setGroupName(saved);
  };

  const handleLogout = async () => {
    await signOut();
    onLogout();
  };

  const handleProfileUpdated = (updated: User) => {
    setUser(updated);
    setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  };

  // Typing indicator state + broadcast channel for the active thread
  const activeThreadKey = threadKey(view);
  useEffect(() => {
    const ctrl = subscribeToTyping(activeThreadKey, {
      onTyping: (peer) => {
        if (peer.userId === user.id) return;
        const timerKey = `${activeThreadKey}:${peer.userId}`;
        setTypingByThread((prev) => {
          const next = new Map(prev);
          const per = new Map(next.get(activeThreadKey) ?? []);
          per.set(peer.userId, peer.username);
          next.set(activeThreadKey, per);
          return next;
        });
        const existing = typingTimersRef.current.get(timerKey);
        if (existing) window.clearTimeout(existing);
        typingTimersRef.current.set(
          timerKey,
          window.setTimeout(() => {
            typingTimersRef.current.delete(timerKey);
            setTypingByThread((prev) => {
              const per = prev.get(activeThreadKey);
              if (!per || !per.has(peer.userId)) return prev;
              const next = new Map(prev);
              const nextPer = new Map(per);
              nextPer.delete(peer.userId);
              if (nextPer.size > 0) next.set(activeThreadKey, nextPer);
              else next.delete(activeThreadKey);
              return next;
            });
          }, 3000)
        );
      },
      onStop: (userId) => {
        const timerKey = `${activeThreadKey}:${userId}`;
        const existing = typingTimersRef.current.get(timerKey);
        if (existing) {
          window.clearTimeout(existing);
          typingTimersRef.current.delete(timerKey);
        }
        setTypingByThread((prev) => {
          const per = prev.get(activeThreadKey);
          if (!per || !per.has(userId)) return prev;
          const next = new Map(prev);
          const nextPer = new Map(per);
          nextPer.delete(userId);
          if (nextPer.size > 0) next.set(activeThreadKey, nextPer);
          else next.delete(activeThreadKey);
          return next;
        });
      },
    });
    typingCtrlRef.current = ctrl;

    return () => {
      // Tell the thread we stopped typing, drop the channel and pending timers
      ctrl.notifyStopped(user.id);
      ctrl.close();
      typingCtrlRef.current = null;
      for (const [key, id] of typingTimersRef.current) {
        if (key.startsWith(`${activeThreadKey}:`)) {
          window.clearTimeout(id);
          typingTimersRef.current.delete(key);
        }
      }
      setTypingByThread((prev) => {
        if (!prev.has(activeThreadKey)) return prev;
        const next = new Map(prev);
        next.delete(activeThreadKey);
        return next;
      });
    };
  }, [activeThreadKey, user.id]);

  const notifyTyping = useCallback(() => {
    typingCtrlRef.current?.notifyTyping({ userId: user.id, username: user.username });
  }, [user.id, user.username]);

  const stopTyping = useCallback(() => {
    typingCtrlRef.current?.notifyStopped(user.id);
  }, [user.id]);

  // Read receipts: while the thread is open and the tab is visible, mark
  // everyone else's unread messages as read
  useEffect(() => {
    if (!pageVisible || document.hidden) return;
    const unread = visibleMessages.filter(
      (m) => m.senderId !== user.id && !m.readBy.includes(user.id)
    );
    if (unread.length === 0) return;
    const ids = new Set(unread.map((m) => m.id));
    setMessages((prev) =>
      prev.map((m) =>
        ids.has(m.id) && !m.readBy.includes(user.id)
          ? { ...m, readBy: [...m.readBy, user.id] }
          : m
      )
    );
    markMessagesRead(unread.map((m) => m.id), user.id);
  }, [visibleMessages, pageVisible, user.id]);

  const dmPartner = view === 'group' ? null : members.find((m) => m.id === view.userId) ?? null;

  const headerTitle =
    view === 'group' ? groupName : (dmPartner?.username ?? 'Private chat');

  const headerSubtitle =
    view === 'group'
      ? members.length > 0
        ? `${members.length} member${members.length === 1 ? '' : 's'} · ${Math.max(1, onlineIds.length)} online`
        : 'Loading members...'
      : 'Private conversation';

  const typingNames = [...(typingByThread.get(activeThreadKey)?.values() ?? [])];
  const typingLabel =
    typingNames.length === 1
      ? `${typingNames[0]} is typing`
      : typingNames.length === 2
        ? `${typingNames[0]} and ${typingNames[1]} are typing`
        : typingNames.length > 2
          ? 'Several people are typing'
          : null;

  return (
    <div className="h-dvh flex flex-col">
      <header className="flex items-center gap-3 px-4 py-2.5 bg-tg-panel border-b border-white/5 shadow-sm">
        {view !== 'group' ? (
          <button
            onClick={() => setView('group')}
            title="Back to The Bunker"
            className="h-10 w-10 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/5 active:scale-90 transition-all shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        ) : (
          <button
            onClick={() => setProfileOpen(true)}
            title="Your profile"
            className="shrink-0 rounded-full active:scale-90 transition-transform"
          >
            <Avatar username={user.username} avatarUrl={user.avatarUrl} size={40} />
          </button>
        )}
        {renaming && view === 'group' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRenameSubmit();
            }}
            className="flex-1 min-w-0"
          >
            <input
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={handleRenameSubmit}
              maxLength={60}
              placeholder="Group name"
              className="w-full max-w-[220px] bg-tg-bg border border-tg-accent/60 rounded px-2 py-0.5 text-[15px] font-semibold outline-none"
            />
          </form>
        ) : (
          <button
            onClick={() => (view === 'group' ? setMembersOpen(true) : setView('group'))}
            title={view === 'group' ? 'Show group info' : 'Back to the group chat'}
            className="flex-1 min-w-0 text-left"
          >
            <h1 className="font-semibold text-[15px] leading-tight truncate flex items-center gap-2">
              {view !== 'group' && <MessageSquare className="h-4 w-4 text-tg-accent shrink-0" />}
              {headerTitle}
            </h1>
            <p className="text-xs text-tg-muted truncate">
              {typingLabel ? (
                <span className="flex items-center gap-1.5 text-tg-accent">
                  <span className="flex items-end gap-0.5 h-3">
                    <span className="h-1 w-1 rounded-full bg-tg-accent animate-bounce" />
                    <span className="h-1 w-1 rounded-full bg-tg-accent animate-bounce" style={{ animationDelay: '0.15s' }} />
                    <span className="h-1 w-1 rounded-full bg-tg-accent animate-bounce" style={{ animationDelay: '0.3s' }} />
                  </span>
                  {typingLabel}...
                </span>
              ) : (
                headerSubtitle
              )}
            </p>
          </button>
        )}
        {view === 'group' && (
          <button
            onClick={handleStartRename}
            title="Rename group"
            className="h-10 w-10 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/5 active:scale-90 transition-all shrink-0"
          >
            <Pencil className="h-4 w-4" />
          </button>
        )}
        {view === 'group' ? (
          <button
            onClick={() => setMembersOpen(true)}
            title="Show members"
            className="h-10 w-10 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/5 active:scale-90 transition-all relative"
          >
            <Users className="h-5 w-5" />
            {totalUnread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-tg-accentDown text-white text-[10px] font-semibold flex items-center justify-center">
                {totalUnread > 9 ? '9+' : totalUnread}
              </span>
            )}
          </button>
        ) : (
          dmPartner && (
            <button
              onClick={() => setMembersOpen(true)}
              title="Switch chat"
              className="h-10 w-10 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/5 active:scale-90 transition-all shrink-0"
            >
              <Users className="h-5 w-5" />
            </button>
          )
        )}
        {perm === 'granted' ? (
          <button
            onClick={handleToggleChime}
            title={chimeMuted ? 'Unmute chime' : 'Mute chime'}
            className="h-10 w-10 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/5 active:scale-90 transition-all"
          >
            {chimeMuted ? <BellOff className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
          </button>
        ) : (
          perm !== 'denied' && (
            <button
              onClick={handleEnableNotifications}
              title="Enable notifications"
              className="h-10 w-10 flex items-center justify-center rounded-full text-tg-muted hover:text-tg-accent hover:bg-white/5 active:scale-90 transition-all"
            >
              <Bell className="h-5 w-5" />
            </button>
          )
        )}
        <button
          onClick={() => setProfileOpen(true)}
          title="Your profile"
          className="h-10 w-10 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/5 active:scale-90 transition-all"
        >
          <Settings className="h-5 w-5" />
        </button>
        <button
          onClick={handleLogout}
          title="Log out"
          className="h-10 w-10 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/5 active:scale-90 transition-all"
        >
          <LogOut className="h-5 w-5" />
        </button>
      </header>

      {sendError && (
        <div className="flex items-center justify-between gap-2 px-4 py-2 bg-red-950/60 border-t border-red-900/50 text-sm text-red-300">
          <span>{sendError}</span>
          <button
            onClick={() => setSendError(null)}
            className="text-red-400 hover:text-white shrink-0"
            title="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {membersOpen && (
        <MembersDrawer
          groupName={groupName}
          members={members}
          onlineIds={onlineIds}
          currentUserId={user.id}
          media={groupMedia}
          unreadByUser={new Map([...unreadCounts].filter(([k]) => k.startsWith('dm:')).map(([k, v]) => [k.slice(3), v]))}
          onOpenDm={openDm}
          onClose={() => setMembersOpen(false)}
        />
      )}

      <MessageList
        messages={visibleMessages}
        currentUserId={user.id}
        members={memberAvatars}
        reactionsByMessage={reactionsByMessage}
        replyTarget={replyTarget}
        editingMessage={editingMessage}
        pinnedMessage={pinnedMessage}
        onReact={handleReact}
        onReply={handleReply}
        onStartEdit={handleStartEdit}
        onDelete={handleDelete}
        onTogglePin={handleTogglePin}
        onStartDm={(u) => openDm(u)}
        onCancelReply={() => setReplyTarget(null)}
        onCancelEdit={() => setEditingMessage(null)}
      />

      <ChatInput
        onSend={handleSend}
        onTyping={notifyTyping}
        onPickFile={handlePickFile}
        onSendVoice={handleSendVoice}
        onOpenVideoNote={() => setVideoNoteOpen(true)}
        uploading={uploading}
        pendingMedia={pendingMedia}
        onRemoveMedia={() => setPendingMedia(null)}
        onError={setSendError}
        replyTarget={replyTarget}
        onCancelReply={() => setReplyTarget(null)}
        editingMessage={editingMessage}
        onCancelEdit={() => setEditingMessage(null)}
      />

      {profileOpen && (
        <ProfileModal
          user={user}
          onUpdate={handleProfileUpdated}
          onClose={() => setProfileOpen(false)}
        />
      )}

      {videoNoteOpen && (
        <VideoNoteRecorder
          onComplete={handleSendVideoNote}
          onError={setSendError}
          onClose={() => setVideoNoteOpen(false)}
        />
      )}
    </div>
  );
}

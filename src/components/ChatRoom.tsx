import { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Settings, X } from 'lucide-react';
import type { Message, MessageReaction, ReactionEmoji, User } from '@/types';
import { getProfile, listMembers, signOut } from '@/lib/auth';
import { compressImage } from '@/lib/imageCompress';
import {
  deleteMessage,
  editMessage,
  extensionForBlob,
  fetchMessages,
  fetchMessagesSince,
  fetchReactions,
  fetchReactionsForMessage,
  sendMessage,
  setPinned,
  subscribeToMessageChanges,
  toggleReaction,
  uploadMedia,
  type MediaUpload,
} from '@/lib/chat';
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

export default function ChatRoom({ initialUser, onLogout }: Props) {
  const [user, setUser] = useState<User>(initialUser);
  const [members, setMembers] = useState<User[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reactions, setReactions] = useState<MessageReaction[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<MediaUpload | null>(null);
  const [videoNoteOpen, setVideoNoteOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [replyTarget, setReplyTarget] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const onlineIds = usePresence(user.id);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;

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

    const unsubscribe = subscribeToMessageChanges({
      onInsert: (incoming) => {
        if (!active) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          return [...prev, incoming];
        });
      },
      onUpdate: (updated) => {
        if (!active) return;
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? { ...updated } : m))
        );
      },
      onDelete: (messageId) => {
        if (!active) return;
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
        setReactions((prev) => prev.filter((r) => r.messageId !== messageId));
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
      window.clearInterval(pollTimer);
    };
  }, [initialUser.id]);

  const reactionsByMessage = useMemo(
    () => groupReactions(reactions, user.id),
    [reactions, user.id]
  );

  const memberAvatars = useMemo(
    () => new Map(members.map((m) => [m.id, m.avatarUrl])),
    [members]
  );

  const pinnedMessage = useMemo(() => {
    const pinned = messages.filter((m) => m.pinned);
    if (pinned.length === 0) return null;
    return pinned[pinned.length - 1]; // newest pin wins as the single banner
  }, [messages]);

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
    const msg = await sendMessage(user.id, user.username, '', {
      ...result.upload,
      duration,
    });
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
    const msg = await sendMessage(user.id, user.username, '', {
      ...result.upload,
      duration,
    });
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
    const msg = await sendMessage(user.id, user.username, text, media, repliedTo);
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

  const handleLogout = async () => {
    await signOut();
    onLogout();
  };

  const handleProfileUpdated = (updated: User) => {
    setUser(updated);
    setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  };

  return (
    <div className="h-dvh flex flex-col">
      <header className="flex items-center gap-3 px-4 py-2.5 bg-tg-panel border-b border-white/5 shadow-sm">
        <button
          onClick={() => setProfileOpen(true)}
          title="Your profile"
          className="shrink-0 rounded-full active:scale-90 transition-transform"
        >
          <Avatar username={user.username} avatarUrl={user.avatarUrl} size={40} />
        </button>
        <button
          onClick={() => setMembersOpen(true)}
          title="Show members"
          className="flex-1 min-w-0 text-left"
        >
          <h1 className="font-semibold text-[15px] leading-tight truncate">The Bunker</h1>
          <p className="text-xs text-tg-muted truncate">
            {members.length > 0
              ? `${members.length} member${members.length === 1 ? '' : 's'} · ${Math.max(1, onlineIds.length)} online`
              : 'Loading members...'}
          </p>
        </button>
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
          members={members}
          onlineIds={onlineIds}
          onClose={() => setMembersOpen(false)}
        />
      )}

      <MessageList
        messages={messages}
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
        onCancelReply={() => setReplyTarget(null)}
        onCancelEdit={() => setEditingMessage(null)}
      />

      <ChatInput
        onSend={handleSend}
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

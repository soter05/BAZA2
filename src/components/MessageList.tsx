import { useEffect, useRef, useState } from 'react';
import { Check, CheckCheck, CornerUpLeft, MessageSquare, Pencil, Pin, PinOff, Smile, Trash2, X } from 'lucide-react';
import VoicePlayer from '@/components/VoicePlayer';
import VideoNotePlayer from '@/components/VideoNotePlayer';
import Avatar from '@/components/Avatar';
import { REACTION_EMOJIS, type Message, type ReactionEmoji } from '@/types';

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDay(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Today';
  if (same(d, yesterday)) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export interface ReactionGroup {
  emoji: ReactionEmoji;
  count: number;
  mine: boolean;
}

interface Props {
  messages: Message[];
  currentUserId: string;
  members: Map<string, string | null>;
  reactionsByMessage: Map<string, ReactionGroup[]>;
  replyTarget: Message | null;
  editingMessage: Message | null;
  pinnedMessage: Message | null;
  onReact: (messageId: string, emoji: ReactionEmoji) => void;
  onReply: (message: Message) => void;
  onStartEdit: (message: Message) => void;
  onDelete: (message: Message) => void;
  onTogglePin: (message: Message) => void;
  onStartDm: (user: { id: string; username: string }) => void;
  onCancelReply: () => void;
  onCancelEdit: () => void;
}

export default function MessageList({
  messages,
  currentUserId,
  members,
  reactionsByMessage,
  replyTarget,
  editingMessage,
  pinnedMessage,
  onReact,
  onReply,
  onStartEdit,
  onDelete,
  onTogglePin,
  onStartDm,
  onCancelReply,
  onCancelEdit,
}: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const messageRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    if (!lightboxUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxUrl]);

  useEffect(() => {
    if (!pickerFor) return;
    const close = () => setPickerFor(null);
    window.addEventListener('scroll', close, true);
    return () => window.removeEventListener('scroll', close, true);
  }, [pickerFor]);

  const jumpTo = (messageId: string) => {
    const el = messageRefs.current.get(messageId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightId(messageId);
    window.setTimeout(() => setHighlightId((cur) => (cur === messageId ? null : cur)), 1600);
  };

  const byId = new Map(messages.map((m) => [m.id, m]));

  const picker =
    'absolute bottom-full z-20 mb-1 flex items-center gap-0.5 rounded-full bg-tg-raised border border-white/10 px-1.5 py-1 shadow-xl shadow-black/40';
  const actionBtn =
    'h-7 w-7 flex items-center justify-center rounded-full bg-tg-raised/95 text-tg-muted hover:text-tg-accent hover:bg-white/10 active:scale-90 transition-all shadow-lg shadow-black/30';

  return (
    <div className="flex-1 overflow-y-auto chat-scroll px-3 py-4">
      {messages.length === 0 && (
        <div className="h-full flex flex-col items-center justify-center text-center px-8">
          <div className="h-16 w-16 rounded-full bg-tg-panel flex items-center justify-center mb-4">
            <span className="text-2xl">👋</span>
          </div>
          <p className="text-sm text-tg-muted">No messages yet. Say hi to the group.</p>
        </div>
      )}

      {pinnedMessage && (
        <div className="sticky top-0 z-10 -mx-3 mb-3 px-3">
          <button
            type="button"
            onClick={() => jumpTo(pinnedMessage.id)}
            className="w-full flex items-center gap-2.5 rounded-xl bg-tg-panel/95 backdrop-blur border border-white/10 px-3 py-2 text-left shadow-lg shadow-black/30 hover:bg-tg-raised transition-colors"
          >
            <Pin className="h-4 w-4 text-tg-accent shrink-0" />
            <span className="text-xs font-semibold text-tg-accent shrink-0">
              {pinnedMessage.senderName}
            </span>
            <span className="flex-1 min-w-0 text-xs text-tg-muted truncate">
              {pinnedMessage.text || (pinnedMessage.mediaUrl ? 'Media message' : 'Message')}
            </span>
            <span
              role="button"
              tabIndex={0}
              title="Unpin"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(pinnedMessage);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.stopPropagation();
                  onTogglePin(pinnedMessage);
                }
              }}
              className="h-6 w-6 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/10 shrink-0"
            >
              <PinOff className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      )}

      <div className="flex flex-col gap-0.5">
        {messages.map((m, i) => {
          const mine = m.senderId === currentUserId;
          const prev = messages[i - 1];
          const isFirstOfGroup = !prev || prev.senderId !== m.senderId;
          const day = formatDay(m.createdAt);
          const showDay = day !== (prev ? formatDay(prev.createdAt) : '');
          const hasText = m.text.length > 0;
          const quoted = m.replyToId ? byId.get(m.replyToId) ?? null : null;
          const reactionGroups = reactionsByMessage.get(m.id) ?? [];
          const isHighlighted = highlightId === m.id;

          return (
            <div key={m.id} id={`msg-${m.id}`} ref={(el) => { if (el) messageRefs.current.set(m.id, el); }}>
              {showDay && (
                <div className="flex justify-center my-3">
                  <span className="text-[11px] text-white/60 bg-black/30 rounded-full px-3 py-1">
                    {day}
                  </span>
                </div>
              )}
              <div
                className={`group relative flex gap-2 ${mine ? 'justify-end' : 'justify-start'} ${
                  isFirstOfGroup ? 'mt-2' : ''
                } transition-colors ${isHighlighted ? 'rounded-2xl bg-tg-accent/10' : ''}`}
              >
                {!mine && (
                  <div className="w-7 shrink-0 self-end">
                    {isFirstOfGroup && (
                      <Avatar
                        username={m.senderName}
                        avatarUrl={members.get(m.senderId) ?? null}
                        size={28}
                      />
                    )}
                  </div>
                )}
                <div
                  className={`max-w-[80%] sm:max-w-[65%] px-3 py-2 text-[15px] leading-snug animate-bubble ${
                    mine
                      ? 'bg-tg-bubbleOut text-white rounded-2xl rounded-br-md'
                      : 'bg-tg-bubbleIn text-tg-text rounded-2xl rounded-bl-md'
                  }`}
                >
                  {!mine && isFirstOfGroup && (
                    <button
                      type="button"
                      title={`Message ${m.senderName}`}
                      onClick={() => onStartDm({ id: m.senderId, username: m.senderName })}
                      className="text-xs font-semibold text-tg-accent mb-0.5 hover:underline text-left"
                    >
                      {m.senderName}
                    </button>
                  )}

                  {quoted && (
                    <button
                      type="button"
                      onClick={() => jumpTo(quoted.id)}
                      className="block w-full mb-1 rounded-lg border-l-2 border-tg-accent bg-black/20 px-2 py-1 text-left hover:bg-black/30 transition-colors"
                    >
                      <span className="block text-[11px] font-semibold text-tg-accent">
                        {quoted.senderName}
                      </span>
                      <span className="block text-xs text-tg-muted truncate">
                        {quoted.text || (quoted.mediaUrl ? 'Media message' : 'Message')}
                      </span>
                    </button>
                  )}

                  {m.mediaUrl && m.mediaType === 'image' && (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(m.mediaUrl)}
                      className="block w-full mb-1 rounded-xl overflow-hidden border border-white/10 hover:opacity-90 transition-opacity"
                      title="Tap to enlarge"
                    >
                      <img
                        src={m.mediaUrl}
                        alt={hasText ? m.text : 'Shared photo'}
                        loading="lazy"
                        className="max-h-72 w-auto object-cover"
                      />
                    </button>
                  )}
                  {m.mediaUrl && m.mediaType === 'video' && (
                    <video
                      src={m.mediaUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="max-h-72 w-auto rounded-xl mb-1 border border-white/10"
                    />
                  )}
                  {m.mediaUrl && m.mediaType === 'voice' && (
                    <div className="mb-1">
                      <VoicePlayer url={m.mediaUrl} duration={m.mediaDuration} />
                    </div>
                  )}
                  {m.mediaUrl && m.mediaType === 'video_note' && (
                    <div className="flex justify-center py-1 mb-1">
                      <VideoNotePlayer url={m.mediaUrl} duration={m.mediaDuration} />
                    </div>
                  )}
                  {hasText && <div className="whitespace-pre-wrap break-words">{m.text}</div>}

                  <div className="flex justify-end items-center gap-1 mt-0.5">
                    {m.edited && <span className="text-[10px] text-white/50 italic">edited</span>}
                    <span className="text-[10px] text-white/50">{formatTime(m.createdAt)}</span>
                    {mine && (
                      m.readBy.length > 0 ? (
                        <CheckCheck
                          className="h-3.5 w-3.5 text-emerald-400"
                          aria-label="Read"
                        />
                      ) : (
                        <Check
                          className="h-3.5 w-3.5 text-white/50"
                          aria-label="Sent"
                        />
                      )
                    )}
                  </div>
                </div>

                {reactionGroups.length > 0 && (
                  <div
                    className={`absolute -bottom-2.5 flex items-center gap-0.5 ${
                      mine ? 'left-3' : 'right-3'
                    }`}
                  >
                    {reactionGroups.map((g) => (
                      <button
                        key={g.emoji}
                        type="button"
                        title={g.mine ? `Remove ${g.emoji}` : `React ${g.emoji}`}
                        onClick={() => onReact(m.id, g.emoji)}
                        className={`flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[11px] leading-none backdrop-blur transition-colors ${
                          g.mine
                            ? 'bg-tg-accent/25 border-tg-accent/60 text-white'
                            : 'bg-tg-raised/90 border-white/10 text-tg-text hover:bg-tg-raised'
                        }`}
                      >
                        <span>{g.emoji}</span>
                        <span className="tabular-nums">{g.count}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div
                  className={`absolute top-1/2 -translate-y-1/2 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity ${
                    mine ? 'left-2 flex-row' : 'right-2 flex-row-reverse'
                  }`}
                >
                  <button
                    type="button"
                    title="Add reaction"
                    className={actionBtn}
                    onClick={() => setPickerFor((cur) => (cur === m.id ? null : m.id))}
                  >
                    <Smile className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Reply"
                    className={actionBtn}
                    onClick={() => onReply(m)}
                  >
                    <CornerUpLeft className="h-4 w-4" />
                  </button>
                  {!mine && m.dmWith === null && (
                    <button
                      type="button"
                      title={`Message ${m.senderName}`}
                      className={actionBtn}
                      onClick={() => onStartDm({ id: m.senderId, username: m.senderName })}
                    >
                      <MessageSquare className="h-4 w-4" />
                    </button>
                  )}
                  {mine && hasText && m.mediaType === 'text' && (
                    <button
                      type="button"
                      title="Edit message"
                      className={actionBtn}
                      onClick={() => onStartEdit(m)}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    title={m.pinned ? 'Unpin message' : 'Pin message'}
                    className={actionBtn}
                    onClick={() => onTogglePin(m)}
                  >
                    {m.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                  </button>
                  {mine && (
                    <button
                      type="button"
                      title="Delete message"
                      className={`${actionBtn} hover:!text-red-400`}
                      onClick={() => onDelete(m)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                  {pickerFor === m.id && (
                    <div className={`${picker} ${mine ? 'left-0' : 'right-0'}`}>
                      {REACTION_EMOJIS.map((emoji) => {
                        const mineToo = reactionGroups.some((g) => g.emoji === emoji && g.mine);
                        return (
                          <button
                            key={emoji}
                            type="button"
                            title={mineToo ? 'Remove reaction' : 'React'}
                            onClick={() => {
                              onReact(m.id, emoji);
                              setPickerFor(null);
                            }}
                            className={`h-8 w-8 flex items-center justify-center rounded-full text-lg hover:bg-white/10 active:scale-90 transition-all ${
                              mineToo ? 'bg-tg-accent/25' : ''
                            }`}
                          >
                            {emoji}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        title="Close"
                        onClick={() => setPickerFor(null)}
                        className="h-8 w-8 flex items-center justify-center rounded-full text-tg-muted hover:bg-white/10"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div ref={bottomRef} />

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 animate-fade"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            title="Close"
            className="absolute top-4 right-4 h-10 w-10 flex items-center justify-center rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={lightboxUrl}
            alt="Enlarged photo"
            className="max-h-full max-w-full object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

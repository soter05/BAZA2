import { supabase } from '@/lib/supabase';
import { toMessage, toReaction, type MessageRow } from '@/lib/adapters';
import type { Message, MessageReaction, MediaType, ReactionEmoji } from '@/types';

export const MESSAGE_COLUMNS =
  'id, sender_id, sender_name, content, media_url, media_type, media_duration, reply_to_id, edited, pinned, dm_with, read_by, created_at' as const;

interface MessageInsertRow {
  id: string;
  sender_id: string;
  sender_name: string;
  content: string;
  media_url: string | null;
  media_type: string;
  media_duration: number | null;
  reply_to_id: string | null;
  edited: boolean;
  pinned: boolean;
  dm_with: string | null;
  read_by: string[] | null;
  created_at: string;
}

export interface MediaUpload {
  url: string;
  type: Exclude<MediaType, 'text'>;
  duration?: number;
}

export async function uploadMedia(
  userId: string,
  file: File | Blob,
  opts: {
    type: 'image' | 'video' | 'voice' | 'video_note';
    extension: string;
    contentType?: string;
  }
): Promise<{ upload?: MediaUpload; error?: string }> {
  if (file.size > 50 * 1024 * 1024) {
    return { error: 'That file is too large. Please pick one under 50 MB.' };
  }

  const uniqueName = `${userId}/${Date.now()}-${crypto.randomUUID()}.${opts.extension}`;

  const { error } = await supabase.storage
    .from('chat-media')
    .upload(uniqueName, file, {
      contentType:
        opts.contentType || file.type || 'application/octet-stream',
      cacheControl: '3600',
    });

  if (error) {
    console.error('Media upload failed:', error.message);
    return { error: 'Upload failed. Please try again.' };
  }

  const { data } = supabase.storage.from('chat-media').getPublicUrl(uniqueName);
  if (!data?.publicUrl) return { error: 'Upload failed. Please try again.' };

  return { upload: { url: data.publicUrl, type: opts.type } };
}

export function extensionForBlob(blob: Blob, fallback: string): string {
  // Strip codec parameters first: "video/webm;codecs=vp8,opus" must map to
  // "webm", not "opus", or browsers refuse to play the stored file
  const base = blob.type.split(';')[0].trim();
  const match = /\/([\w.-]+)$/.exec(base);
  return match ? match[1] : fallback;
}

export async function fetchMessages(): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .order('created_at', { ascending: true })
    .limit(500);

  if (error || !data) return [];
  return (data as MessageInsertRow[]).map(toMessage);
}

export async function sendMessage(
  senderId: string,
  senderName: string,
  text: string,
  media?: MediaUpload,
  replyToId?: string | null,
  dmWith?: string | null
): Promise<Message | null> {
  const { data, error } = await supabase
    .from('messages')
    .insert({
      sender_id: senderId,
      sender_name: senderName,
      content: text,
      media_url: media?.url ?? null,
      media_type: media?.type ?? 'text',
      media_duration: media?.duration ?? null,
      reply_to_id: replyToId ?? null,
      dm_with: dmWith ?? null,
    })
    .select(MESSAGE_COLUMNS)
    .maybeSingle();

  if (error || !data) {
    console.error('Message insert failed:', error?.message);
    return null;
  }
  return toMessage(data as MessageInsertRow);
}

export async function fetchMessagesSince(isoTimestamp: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .gt('created_at', isoTimestamp)
    .order('created_at', { ascending: true })
    .limit(100);

  if (error || !data) return [];
  return (data as MessageInsertRow[]).map(toMessage);
}

// ------------------------------------------------------------------
// Direct messages
// ------------------------------------------------------------------

export type ConversationView = 'group' | { userId: string };

export function threadKey(view: ConversationView): string {
  return view === 'group' ? 'group' : `dm:${view.userId}`;
}

export function messageThreadKey(msg: Message, myId: string): string {
  if (!msg.dmWith) return 'group';
  const other = msg.senderId === myId ? msg.dmWith : msg.senderId;
  return `dm:${other}`;
}

// ------------------------------------------------------------------
// Group settings (main room name, shared via realtime)
// ------------------------------------------------------------------

export const DEFAULT_GROUP_NAME = 'The Bunker';

type Unsubscribe = () => void;

export async function fetchGroupSettings(): Promise<string> {
  const { data, error } = await supabase
    .from('chat_settings')
    .select('name')
    .eq('id', 1)
    .maybeSingle();

  if (error || !data) {
    console.error('Group settings fetch failed:', error?.message);
    return DEFAULT_GROUP_NAME;
  }
  return data.name || DEFAULT_GROUP_NAME;
}

export async function renameGroup(name: string, userId: string): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const { data, error } = await supabase
    .from('chat_settings')
    .update({
      name: trimmed,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1)
    .select('name')
    .maybeSingle();

  if (error || !data) {
    console.error('Group rename failed:', error?.message);
    return null;
  }
  return data.name;
}

export function subscribeToGroupSettings(onRename: (name: string) => void): Unsubscribe {
  const channel = supabase
    .channel('public:chat-settings')
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'chat_settings' },
      (payload) => {
        const row = payload.new as { name?: string } | null;
        if (row?.name) onRename(row.name);
      }
    )
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.error('Group settings subscription problem:', status);
      }
    });

  return () => {
    supabase.removeChannel(channel);
  };
}

// ------------------------------------------------------------------
// Reactions
// ------------------------------------------------------------------

export async function fetchReactions(): Promise<MessageReaction[]> {
  const { data, error } = await supabase
    .from('message_reactions')
    .select('id, message_id, user_id, emoji')
    .limit(2000);

  if (error || !data) return [];
  return data.map(toReaction).filter((r): r is MessageReaction => r !== null);
}

export async function toggleReaction(
  messageId: string,
  userId: string,
  emoji: ReactionEmoji
): Promise<{ added: boolean; error?: string }> {
  const { data: existing, error: findError } = await supabase
    .from('message_reactions')
    .select('id')
    .eq('message_id', messageId)
    .eq('user_id', userId)
    .eq('emoji', emoji)
    .maybeSingle();

  if (findError) return { added: false, error: findError.message };

  if (existing) {
    const { error } = await supabase
      .from('message_reactions')
      .delete()
      .eq('id', existing.id);
    if (error) return { added: false, error: error.message };
    return { added: false };
  }

  const { error } = await supabase
    .from('message_reactions')
    .insert({ message_id: messageId, user_id: userId, emoji });
  if (error) return { added: false, error: error.message };
  return { added: true };
}

export async function fetchReactionsForMessage(messageId: string): Promise<MessageReaction[]> {
  const { data, error } = await supabase
    .from('message_reactions')
    .select('id, message_id, user_id, emoji')
    .eq('message_id', messageId);

  if (error || !data) {
    console.error('Reaction fetch failed:', error?.message);
    return [];
  }
  return data.map(toReaction).filter((r): r is MessageReaction => r !== null);
}

// ------------------------------------------------------------------
// Edit / delete / pin
// ------------------------------------------------------------------

export async function editMessage(messageId: string, text: string): Promise<Message | null> {
  const { data, error } = await supabase
    .from('messages')
    .update({ content: text, edited: true })
    .eq('id', messageId)
    .select(MESSAGE_COLUMNS)
    .maybeSingle();
  if (error || !data) {
    console.error('Message edit failed:', error?.message);
    return null;
  }
  return toMessage(data as MessageInsertRow);
}

export async function deleteMessage(messageId: string): Promise<boolean> {
  const { error } = await supabase.from('messages').delete().eq('id', messageId);
  if (error) {
    console.error('Message delete failed:', error.message);
    return false;
  }
  return true;
}

export async function setPinned(messageId: string, pinned: boolean): Promise<boolean> {
  const { error } = await supabase
    .from('messages')
    .update({ pinned })
    .eq('id', messageId);
  if (error) {
    console.error('Pin update failed:', error.message);
    return false;
  }
  return true;
}

// ------------------------------------------------------------------
// Read receipts
// ------------------------------------------------------------------

export async function markMessagesRead(messageIds: string[], readerId: string): Promise<boolean> {
  if (messageIds.length === 0) return true;
  const { error } = await supabase.rpc('mark_messages_read', {
    p_message_ids: messageIds,
    p_reader: readerId,
  });
  if (error) {
    console.error('Mark-read failed:', error.message);
    return false;
  }
  return true;
}

// ------------------------------------------------------------------
// Typing indicator (Realtime broadcast, one channel per thread)
// ------------------------------------------------------------------

export interface TypingPeer {
  userId: string;
  username: string;
}

export interface TypingController {
  notifyTyping: (me: TypingPeer) => void;
  notifyStopped: (userId: string) => void;
  close: () => void;
}

export function subscribeToTyping(
  threadKey: string,
  handlers: {
    onTyping: (peer: TypingPeer) => void;
    onStop: (userId: string) => void;
  }
): TypingController {
  const channel = supabase.channel(`typing:${threadKey}`);

  channel
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      const p = payload as { userId?: string; username?: string } | null;
      if (p?.userId && p.username) handlers.onTyping({ userId: p.userId, username: p.username });
    })
    .on('broadcast', { event: 'stop' }, ({ payload }) => {
      const p = payload as { userId?: string } | null;
      if (p?.userId) handlers.onStop(p.userId);
    })
    .subscribe();

  let lastSent = 0;
  let stopped = true;

  return {
    notifyTyping: (me: TypingPeer) => {
      const now = Date.now();
      if (now - lastSent < 1500) return;
      lastSent = now;
      stopped = false;
      channel.send({ type: 'broadcast', event: 'typing', payload: me });
    },
    notifyStopped: (userId: string) => {
      if (stopped) return;
      stopped = true;
      lastSent = 0;
      channel.send({ type: 'broadcast', event: 'stop', payload: { userId } });
    },
    close: () => {
      supabase.removeChannel(channel);
    },
  };
}

// ------------------------------------------------------------------
// Realtime: messages (INSERT/UPDATE/DELETE) + reactions
// ------------------------------------------------------------------

export function subscribeToMessageChanges(handlers: {
  onInsert?: (msg: Message) => void;
  onUpdate?: (msg: Message) => void;
  onDelete?: (messageId: string, oldRow: { dmWith: string | null; senderId: string }) => void;
  onReaction?: (reaction: MessageReaction | null, messageId: string) => void;
}): Unsubscribe {
  const channel = supabase
    .channel('public:messages-all');

  if (handlers.onInsert) {
    channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      (payload) => {
        const row = payload.new as Partial<MessageInsertRow> | null;
        if (!row?.id) return;
        handlers.onInsert?.(toMessage(row as MessageInsertRow));
      }
    );
  }
  if (handlers.onUpdate) {
    channel.on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages' },
      (payload) => {
        const row = payload.new as Partial<MessageInsertRow> | null;
        if (!row?.id) return;
        handlers.onUpdate?.(toMessage(row as MessageInsertRow));
      }
    );
  }
  if (handlers.onDelete) {
    channel.on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'messages' },
      (payload) => {
        const old = payload.old as (Partial<MessageInsertRow> & { id?: string }) | null;
        if (!old?.id) return;
        handlers.onDelete?.(old.id, {
          dmWith: old.dm_with ?? null,
          senderId: old.sender_id ?? '',
        });
      }
    );
  }
  if (handlers.onReaction) {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'message_reactions' },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          const old = payload.old as { id?: string } | null;
          if (old?.id) handlers.onReaction?.(null, old.id);
          return;
        }
        const row = payload.new as {
          id?: string;
          message_id?: string;
          user_id?: string;
          emoji?: string;
        } | null;
        if (!row?.id || !row.message_id || !row.user_id || !row.emoji) return;
        const reaction = toReaction({
          id: row.id,
          message_id: row.message_id,
          user_id: row.user_id,
          emoji: row.emoji,
        });
        if (reaction) handlers.onReaction?.(reaction, reaction.messageId);
      }
    );
  }

  channel.subscribe((status) => {
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      console.error('Realtime subscription problem:', status);
    }
  });

  return () => {
    supabase.removeChannel(channel);
  };
}

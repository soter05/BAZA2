import type { Message, MediaType, ReactionEmoji, User } from '@/types';

export function toUser(id: string, username: string, avatarUrl: string | null = null): User {
  return { id, username, avatarUrl, joinedAt: 0 };
}

export function toMediaType(value: string): MediaType {
  return value === 'image' || value === 'video' || value === 'voice' || value === 'video_note'
    ? value
    : 'text';
}

export interface MessageRow {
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

export function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    text: row.content,
    mediaUrl: row.media_url,
    mediaType: toMediaType(row.media_type),
    mediaDuration: row.media_duration,
    createdAt: new Date(row.created_at).getTime(),
    replyToId: row.reply_to_id,
    edited: row.edited,
    pinned: row.pinned,
    dmWith: row.dm_with,
    readBy: row.read_by ?? [],
  };
}

const VALID_EMOJIS: ReactionEmoji[] = ['👍', '❤️', '😂', '🔥', '😢', '👎'];

export function toReaction(row: {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
}): { id: string; messageId: string; userId: string; emoji: ReactionEmoji } | null {
  if (!VALID_EMOJIS.includes(row.emoji as ReactionEmoji)) return null;
  return {
    id: row.id,
    messageId: row.message_id,
    userId: row.user_id,
    emoji: row.emoji as ReactionEmoji,
  };
}

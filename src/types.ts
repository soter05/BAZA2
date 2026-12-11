export interface User {
  id: string;
  username: string;
  avatarUrl: string | null;
  joinedAt: number;
}

export type MediaType = 'text' | 'image' | 'video' | 'voice' | 'video_note';

export interface Message {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  mediaUrl: string | null;
  mediaType: MediaType;
  mediaDuration: number | null;
  createdAt: number;
  replyToId: string | null;
  edited: boolean;
  pinned: boolean;
  /** The other participant of a private thread; null for group messages. */
  dmWith: string | null;
  /** Ids of members who have read this message (never includes the sender). */
  readBy: string[];
}

export type ReactionEmoji = '👍' | '❤️' | '😂' | '🔥' | '😢' | '👎';

export const REACTION_EMOJIS: ReactionEmoji[] = ['👍', '❤️', '😂', '🔥', '😢', '👎'];

export interface MessageReaction {
  id: string;
  messageId: string;
  userId: string;
  emoji: ReactionEmoji;
}

export interface MediaItem {
  id: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  senderName: string;
  createdAt: number;
}

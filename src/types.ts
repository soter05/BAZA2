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
}

export type ReactionEmoji = '👍' | '❤️' | '😂' | '🔥' | '😢' | '👎';

export const REACTION_EMOJIS: ReactionEmoji[] = ['👍', '❤️', '😂', '🔥', '😢', '👎'];

export interface MessageReaction {
  id: string;
  messageId: string;
  userId: string;
  emoji: ReactionEmoji;
}

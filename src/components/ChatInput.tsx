import { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, Mic, Pencil, Send, Trash2, Video, X, CornerUpLeft } from 'lucide-react';
import type { MediaUpload } from '@/lib/chat';
import type { Message } from '@/types';
import { useMediaRecorder } from '@/hooks/useMediaRecorder';

const ACCEPTED_TYPES =
  'image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime';

function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface Props {
  onSend: (text: string, media?: MediaUpload) => void;
  onTyping: () => void;
  onPickFile: (file: File) => void;
  onSendVoice: (blob: Blob, duration: number) => void;
  onOpenVideoNote: () => void;
  uploading: boolean;
  pendingMedia: MediaUpload | null;
  onRemoveMedia: () => void;
  onError: (message: string) => void;
  replyTarget: Message | null;
  onCancelReply: () => void;
  editingMessage: Message | null;
  onCancelEdit: () => void;
}

export default function ChatInput({
  onSend,
  onTyping,
  onPickFile,
  onSendVoice,
  onOpenVideoNote,
  uploading,
  pendingMedia,
  onRemoveMedia,
  onError,
  replyTarget,
  onCancelReply,
  editingMessage,
  onCancelEdit,
}: Props) {
  const [value, setValue] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const recorder = useMediaRecorder({
    video: false,
    onComplete: (result) => onSendVoice(result.blob, result.duration),
    onError,
  });
  const recording = recorder.status !== 'idle';

  useEffect(() => {
    if (recorder.status === 'recording' && recorder.elapsed >= 300) {
      recorder.stop();
    }
  }, [recorder]);

  // Prefill the composer when entering edit mode
  useEffect(() => {
    if (editingMessage) setValue(editingMessage.text);
  }, [editingMessage]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading || recording) return;
    const text = value.trim();

    if (editingMessage) {
      if (!text || text === editingMessage.text) {
        onCancelEdit();
        setValue('');
        return;
      }
      onSend(text); // ChatRoom routes this to the edit handler while editing
      setValue('');
      return;
    }

    if (!text && !pendingMedia) return;
    onSend(text, pendingMedia ?? undefined);
    setValue('');
  };

  const iconBtn =
    'h-10 w-10 flex items-center justify-center rounded-full text-tg-muted hover:text-tg-accent hover:bg-white/5 active:scale-90 transition-all disabled:opacity-50';

  return (
    <form
      onSubmit={submit}
      className="flex items-end gap-1 px-2 py-2 bg-tg-panel border-t border-white/5"
    >
      {recording ? (
        <div className="flex-1 flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2.5 px-4 py-2.5 bg-tg-raised rounded-full">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
            <span className="text-sm tabular-nums text-tg-text">
              {formatDuration(recorder.elapsed)}
            </span>
            <span className="text-xs text-tg-muted">Recording voice message...</span>
          </div>
          <button
            type="button"
            onClick={recorder.cancel}
            title="Cancel recording"
            className="h-10 w-10 flex items-center justify-center rounded-full bg-tg-raised text-tg-muted hover:text-red-400 hover:bg-white/5 active:scale-90 transition-all"
          >
            <Trash2 className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={recorder.stop}
            title="Send voice message"
            disabled={recorder.elapsed < 1}
            className="h-10 w-10 flex items-center justify-center rounded-full bg-tg-accentDown hover:bg-tg-accent active:scale-90 transition-all text-white disabled:opacity-40"
          >
            <Check className="h-5 w-5" />
          </button>
        </div>
      ) : (
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_TYPES}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onPickFile(file);
              e.target.value = '';
            }}
          />
          {!editingMessage && (
            <>
              <button
                type="button"
                title="Send photo"
                disabled={uploading}
                className={iconBtn}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="h-5 w-5" />
              </button>
              <button
                type="button"
                title="Record voice message"
                disabled={uploading}
                className={iconBtn}
                onClick={() => recorder.start()}
              >
                <Mic className="h-5 w-5" />
              </button>
              <input
                ref={videoInputRef}
                type="file"
                accept={ACCEPTED_TYPES}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onPickFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                title="Record video note"
                disabled={uploading}
                className={iconBtn}
                onClick={onOpenVideoNote}
              >
                <Video className="h-5 w-5" />
              </button>
            </>
          )}
          {editingMessage && (
            <div className="h-10 w-10 flex items-center justify-center rounded-full bg-tg-raised text-tg-accent shrink-0">
              <Pencil className="h-4 w-4" />
            </div>
          )}

          <div className="flex-1 flex flex-col gap-1.5">
            {editingMessage && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-tg-raised border-l-2 border-tg-accent rounded-xl text-xs">
                <Pencil className="h-3.5 w-3.5 text-tg-accent shrink-0" />
                <span className="text-tg-muted flex-1 min-w-0 truncate">
                  Editing: {editingMessage.text || 'message'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onCancelEdit();
                    setValue('');
                  }}
                  title="Cancel edit"
                  className="text-tg-muted hover:text-white transition-colors shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {!editingMessage && replyTarget && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-tg-raised border-l-2 border-tg-accent rounded-xl text-xs">
                <CornerUpLeft className="h-3.5 w-3.5 text-tg-accent shrink-0" />
                <div className="flex-1 min-w-0">
                  <span className="block text-tg-accent font-medium">
                    Replying to {replyTarget.senderName}
                  </span>
                  <span className="block text-tg-muted truncate">
                    {replyTarget.text || (replyTarget.mediaUrl ? 'Media message' : 'Message')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCancelReply}
                  title="Cancel reply"
                  className="text-tg-muted hover:text-white transition-colors shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {uploading && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-tg-raised rounded-xl text-xs text-tg-muted">
                <span className="h-3.5 w-3.5 rounded-full border-2 border-tg-muted border-t-tg-accent animate-spin" />
                Uploading...
              </div>
            )}
            {!uploading && !editingMessage && pendingMedia && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-tg-raised rounded-xl text-xs text-tg-muted">
                <span className="text-tg-accent">
                  {pendingMedia.type === 'image'
                    ? 'Photo'
                    : pendingMedia.type === 'voice'
                      ? 'Voice message'
                      : 'Video'}{' '}
                  attached
                </span>
                <button
                  type="button"
                  onClick={onRemoveMedia}
                  title="Remove attachment"
                  className="hover:text-white transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <input
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (e.target.value.trim()) onTyping();
              }}
              placeholder={editingMessage ? 'Edit message' : 'Message'}
              className="w-full bg-tg-raised border border-white/5 rounded-full px-4 py-2.5 text-sm placeholder:text-tg-muted/70 focus:outline-none focus:border-tg-accent/60 transition-colors"
            />
          </div>

          <button
            type="submit"
            title={editingMessage ? 'Save edit' : 'Send'}
            disabled={uploading || (!value.trim() && (Boolean(editingMessage) || !pendingMedia))}
            className={`h-10 w-10 flex items-center justify-center rounded-full transition-all active:scale-90 ${
              value.trim() || (pendingMedia && !editingMessage)
                ? 'bg-tg-accentDown text-white hover:bg-tg-accent'
                : 'text-tg-muted'
            }`}
          >
            {editingMessage ? <Check className="h-5 w-5" /> : <Send className="h-5 w-5" />}
          </button>
        </>
      )}
    </form>
  );
}

import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { MediaItem } from '@/types';

interface Props {
  item: MediaItem;
  onClose: () => void;
}

export default function MediaViewer({ item, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const date = new Date(item.createdAt).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/95 flex items-center justify-center p-4 animate-fade"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        title="Close"
        className="absolute top-4 right-4 h-10 w-10 flex items-center justify-center rounded-full text-white/80 hover:text-white hover:bg-white/10 active:scale-90 transition-all"
      >
        <X className="h-6 w-6" />
      </button>
      <div
        className="max-w-full max-h-full flex flex-col items-center gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        {item.mediaType === 'image' ? (
          <img
            src={item.mediaUrl}
            alt={`Shared by ${item.senderName}`}
            className="max-w-full max-h-[80dvh] object-contain rounded-lg"
          />
        ) : (
          <video
            src={item.mediaUrl}
            controls
            autoPlay
            className="max-w-full max-h-[80dvh] rounded-lg"
          />
        )}
        <p className="text-sm text-white/70">
          {item.senderName} · {date}
        </p>
      </div>
    </div>
  );
}

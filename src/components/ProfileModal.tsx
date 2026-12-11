import { useState } from 'react';
import { Check, Camera, Loader2, X } from 'lucide-react';
import { updateProfile, uploadAvatar } from '@/lib/auth';
import type { User } from '@/types';

interface Props {
  user: User;
  onUpdate: (user: User) => void;
  onClose: () => void;
}

export default function ProfileModal({ user, onUpdate, onClose }: Props) {
  const [username, setUsername] = useState(user.username);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickAvatar = async (file: File) => {
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      return;
    }
    setUploading(true);
    const url = await uploadAvatar(user.id, file);
    setUploading(false);
    if (!url) {
      setError('Could not upload the picture. Please try again.');
      return;
    }
    setAvatarUrl(url);
  };

  const save = async () => {
    const name = username.trim();
    if (!name) {
      setError('Username cannot be empty.');
      return;
    }
    setSaving(true);
    const changed: { username?: string; avatarUrl?: string | null } = {};
    if (name !== user.username) changed.username = name;
    if (avatarUrl !== user.avatarUrl) changed.avatarUrl = avatarUrl;
    if (Object.keys(changed).length === 0) {
      onClose();
      return;
    }
    const updated = await updateProfile(user.id, changed);
    setSaving(false);
    if (!updated) {
      setError('Could not save your profile. The username may already be taken.');
      return;
    }
    onUpdate(updated);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 animate-fade" />
      <div
        className="relative w-full max-w-xs bg-tg-panel rounded-2xl border border-white/5 shadow-2xl p-5 animate-bubble"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-[15px]">Your profile</h2>
          <button
            onClick={onClose}
            title="Close"
            className="h-8 w-8 flex items-center justify-center rounded-full text-tg-muted hover:text-white hover:bg-white/5 active:scale-90 transition-all"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3 mb-4">
          <div className="relative">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt="Your avatar"
                className="h-20 w-20 rounded-full object-cover border-2 border-white/10"
              />
            ) : (
              <div className="h-20 w-20 rounded-full bg-gradient-to-br from-tg-accent to-tg-accentDown flex items-center justify-center text-white font-semibold text-2xl uppercase border-2 border-white/10">
                {user.username.charAt(0)}
              </div>
            )}
            <label
              title="Change photo"
              className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-tg-raised border border-white/10 flex items-center justify-center cursor-pointer hover:bg-tg-accent hover:border-transparent transition-colors"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 text-tg-accent animate-spin" />
              ) : (
                <Camera className="h-4 w-4 text-tg-muted hover:text-white" />
              )}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void pickAvatar(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <p className="text-xs text-tg-muted">
            {uploading ? 'Uploading photo…' : 'Tap the camera to change your photo'}
          </p>
        </div>

        <label className="block text-xs font-medium text-tg-muted mb-1.5" htmlFor="profile-username">
          Username
        </label>
        <input
          id="profile-username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          className="w-full bg-tg-bg border border-white/5 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-tg-accent/60 transition-colors mb-1"
        />

        {error && <p className="text-sm text-red-400 mt-2">{error}</p>}

        <button
          onClick={save}
          disabled={saving || uploading}
          className="w-full mt-4 bg-tg-accentDown hover:bg-tg-accent text-white font-medium rounded-xl py-2.5 text-sm transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </div>
  );
}

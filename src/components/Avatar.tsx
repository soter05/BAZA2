interface Props {
  username: string;
  avatarUrl: string | null;
  size?: number;
  className?: string;
}

export default function Avatar({ username, avatarUrl, size = 40, className = '' }: Props) {
  const style = { width: size, height: size };

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={username}
        style={style}
        loading="lazy"
        className={`rounded-full object-cover shrink-0 border border-white/10 ${className}`}
      />
    );
  }

  return (
    <div
      style={style}
      className={`rounded-full bg-gradient-to-br from-tg-accent to-tg-accentDown flex items-center justify-center text-white font-semibold uppercase shrink-0 ${className}`}
    >
      <span style={{ fontSize: size * 0.42 }}>{username.charAt(0)}</span>
    </div>
  );
}

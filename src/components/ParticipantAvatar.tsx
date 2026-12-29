import { useEffect, useState } from 'react';
import { getAvatarColor, getAvatarInitial } from '../utils/avatarImage';

interface ParticipantAvatarProps {
  name: string;
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ParticipantAvatarProps['size']>, string> =
  {
    xs: 'w-6 h-6 text-[11px]',
    sm: 'w-8 h-8 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-14 h-14 md:w-16 md:h-16 text-lg',
    xl: 'w-20 h-20 md:w-24 md:h-24 text-2xl',
  };

export function ParticipantAvatar({
  name,
  src,
  size = 'sm',
  className = '',
}: ParticipantAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImage = Boolean(src && !failed);
  const color = getAvatarColor(name);
  const initial = getAvatarInitial(name);

  return (
    <div
      className={`rounded-full overflow-hidden shrink-0 inline-flex items-center justify-center font-bold select-none border-[length:var(--border-width)] border-[var(--border-strong)] ${SIZE_CLASSES[size]} ${className}`}
      style={
        showImage
          ? undefined
          : { backgroundColor: color.bg, color: color.text }
      }
      aria-hidden="true"
    >
      {showImage ? (
        <img
          src={src}
          alt={name}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
}

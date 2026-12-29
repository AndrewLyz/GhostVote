import type { EventTheme } from '../domain/types';

interface ThemeAmbientBackdropProps {
  theme: EventTheme;
  /** Stronger presence on projector; subtler on mobile voting to keep scrolling crisp */
  density?: 'mobile' | 'projector';
}

export function ThemeAmbientBackdrop({
  theme,
  density = 'projector',
}: ThemeAmbientBackdropProps) {
  if (theme === 'minimal') return null;

  if (theme === 'party') {
    const opacityClass = density === 'projector' ? 'opacity-70' : 'opacity-45';
    return (
      <div aria-hidden="true" className={`gv-ambient-layer ${opacityClass}`}>
        {/* Bold Neubrutalism floating geometric confetti blobs */}
        <span
          className="gv-ambient-shape rounded-full border-2 border-[#18181B] bg-[#FFD60A]"
          style={{
            width: density === 'projector' ? 68 : 40,
            height: density === 'projector' ? 68 : 40,
            top: '9%',
            left: '4%',
            animationDuration: '14s',
          }}
        />
        <span
          className="gv-ambient-shape rounded-2xl border-2 border-[#18181B] bg-[#FF4D6D]"
          style={{
            width: density === 'projector' ? 54 : 32,
            height: density === 'projector' ? 54 : 32,
            top: '16%',
            right: '6%',
            animationDuration: '17s',
            animationDelay: '-4s',
          }}
        />
        <span
          className="gv-ambient-shape rounded-full border-2 border-[#18181B] bg-[#00F5D4]"
          style={{
            width: density === 'projector' ? 44 : 28,
            height: density === 'projector' ? 44 : 28,
            bottom: '16%',
            left: '7%',
            animationDuration: '19s',
            animationDelay: '-8s',
          }}
        />
        <span
          className="gv-ambient-shape rounded-xl border-2 border-[#18181B] bg-[#9B5DE5]"
          style={{
            width: density === 'projector' ? 48 : 30,
            height: density === 'projector' ? 48 : 30,
            bottom: '12%',
            right: '9%',
            animationDuration: '15s',
            animationDelay: '-2s',
          }}
        />
        {density === 'projector' && (
          <>
            <span
              className="gv-ambient-shape rounded-full border-2 border-[#18181B] bg-[#00BBF9]"
              style={{
                width: 26,
                height: 26,
                top: '52%',
                left: '2.5%',
                animationDuration: '12s',
                animationDelay: '-6s',
              }}
            />
            <span
              className="gv-ambient-shape rounded-lg border-2 border-[#18181B] bg-[#FF8500]"
              style={{
                width: 30,
                height: 30,
                top: '48%',
                right: '3%',
                animationDuration: '13s',
                animationDelay: '-9s',
              }}
            />
          </>
        )}
      </div>
    );
  }

  // Neon theme: soft cyber orbs using GPU transform/opacity
  return (
    <div aria-hidden="true" className="gv-ambient-layer opacity-60">
      <span
        className="gv-ambient-shape rounded-full"
        style={{
          width: density === 'projector' ? 320 : 200,
          height: density === 'projector' ? 320 : 200,
          top: '-6%',
          left: '-4%',
          background:
            'radial-gradient(circle, rgba(255,46,147,0.28) 0%, transparent 70%)',
          animationDuration: '18s',
        }}
      />
      <span
        className="gv-ambient-shape rounded-full"
        style={{
          width: density === 'projector' ? 360 : 220,
          height: density === 'projector' ? 360 : 220,
          bottom: '-8%',
          right: '-4%',
          background:
            'radial-gradient(circle, rgba(0,240,255,0.24) 0%, transparent 70%)',
          animationDuration: '21s',
          animationDelay: '-5s',
        }}
      />
    </div>
  );
}

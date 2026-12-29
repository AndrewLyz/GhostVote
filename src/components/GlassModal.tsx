import { useEffect } from 'react';
import { createPortal } from 'react-dom';

interface GlassModalProps {
  open: boolean;
  onClose: () => void;
  closeDisabled?: boolean;
  alignBottomOnMobile?: boolean;
  maxWidthClass?: string;
  borderClass?: string;
  children: React.ReactNode;
}

export function GlassModal({
  open,
  onClose,
  closeDisabled = false,
  alignBottomOnMobile = false,
  maxWidthClass = 'max-w-md',
  borderClass = 'border-white/[0.14]',
  children,
}: GlassModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !closeDisabled) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeDisabled, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !closeDisabled) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-50 bg-[var(--bg-modal-backdrop)] backdrop-blur-sm flex justify-center p-4 pb-safe ${
        alignBottomOnMobile ? 'items-end sm:items-center' : 'items-center'
      }`}
    >
      <div
        className={`w-full ${maxWidthClass} glass-card ${borderClass} p-6 animate-card-reveal text-[var(--text-primary)]`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

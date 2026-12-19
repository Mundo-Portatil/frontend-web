import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface FloatingModalProps {
  ariaLabel: string;
  onClose: () => void;
  busy?: boolean;
  maxWidthClass?: string;
  children: ReactNode;
}

export function FloatingModal({
  ariaLabel,
  onClose,
  busy = false,
  maxWidthClass = 'max-w-3xl',
  children,
}: FloatingModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);

  useEffect(() => {
    onCloseRef.current = onClose;
    busyRef.current = busy;
  }, [onClose, busy]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    containerRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busyRef.current) {
        onCloseRef.current();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previous?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        className={`max-h-[90dvh] w-full ${maxWidthClass} overflow-y-auto rounded-2xl bg-white p-4 shadow-xl focus:outline-none sm:p-5`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

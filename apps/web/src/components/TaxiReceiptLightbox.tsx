import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface TaxiReceiptLightboxProps {
  image: { src: string; title: string } | null;
  onClose: () => void;
}

export const TaxiReceiptLightbox: React.FC<TaxiReceiptLightboxProps> = ({
  image,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialogElement = dialogRef.current;
    if (!image || !dialogElement) return;
    if (!dialogElement.open) {
      dialogElement.showModal();
    }
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutsideDialog = (event: PointerEvent) => {
      const bounds = dialogElement.getBoundingClientRect();
      return (
        event.clientX < bounds.left ||
        event.clientX > bounds.right ||
        event.clientY < bounds.top ||
        event.clientY > bounds.bottom
      );
    };

    let pressedOutside = false;
    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutsideDialog(event);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutsideDialog(event)) {
        dialogElement.close();
      }
    };

    dialogElement.addEventListener('pointerdown', handlePointerDown);
    dialogElement.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialogElement.removeEventListener('pointerdown', handlePointerDown);
      dialogElement.removeEventListener('pointerup', handlePointerUp);
    };
  }, [image]);

  if (!image) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Receipt photo preview"
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={onClose}
      className="w-[calc(100%-2rem)] max-w-lg bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden shadow-2xl p-0 text-zinc-100 m-auto"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-800">
        <span className="text-xs font-medium text-zinc-200 truncate">
          {image.title}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close receipt preview"
          className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <div className="p-3 bg-zinc-950 flex items-center justify-center">
        <img
          src={image.src}
          alt={image.title}
          className="max-h-[75vh] w-auto rounded-lg object-contain"
        />
      </div>
    </dialog>
  );
};

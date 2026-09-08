import React, { useEffect } from 'react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';

/** Small rounded thumbnail used on lead cards (first image). */
export const LeadImageThumb: React.FC<{ src: string; className?: string }> = ({ src, className }) => (
  <img
    src={src}
    alt="Lead"
    className={className || 'w-8 h-8 rounded-lg object-cover ring-1 ring-slate-200 dark:ring-slate-700 shrink-0'}
    loading="lazy"
  />
);

/** Thumbnail gallery shown in the lead detail drawer; click opens the lightbox. */
export const LeadImageGallery: React.FC<{ images: string[]; onOpen: (index: number) => void }> = ({
  images,
  onOpen,
}) => {
  if (!images || images.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
        Photos ({images.length})
      </p>
      <div className="flex flex-wrap gap-2">
        {images.map((src, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onOpen(i)}
            title={`Open photo ${i + 1}`}
            className="p-0 cursor-zoom-in rounded-xl ring-1 ring-slate-200 dark:ring-slate-700 hover:ring-2 hover:ring-blue-400 transition-all overflow-hidden"
          >
            <img
              src={src}
              alt={`Lead photo ${i + 1}`}
              className="w-20 h-20 object-cover"
              loading="lazy"
            />
          </button>
        ))}
      </div>
    </div>
  );
};

/** Full-screen lightbox with carousel (prev/next) when multiple images, single view otherwise. */
export const LeadImageLightbox: React.FC<{
  images: string[];
  index: number | null;
  onClose: () => void;
  onNavigate: (index: number) => void;
}> = ({ images, index, onClose, onNavigate }) => {
  const open = index !== null && images && images.length > 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onNavigate(((index! - 1) + images.length) % images.length);
      if (e.key === 'ArrowRight') onNavigate((index! + 1) % images.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, index, images.length, onClose, onNavigate]);

  if (!open) return null;
  const multi = images.length > 1;

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/90 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        title="Close (Esc)"
        className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center transition-colors"
      >
        <X className="w-5 h-5" />
      </button>

      {multi && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate((index! - 1 + images.length) % images.length);
          }}
          title="Previous (←)"
          className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center transition-colors"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}

      <img
        src={images[index!]}
        alt={`Lead photo ${index! + 1}`}
        className="max-h-[80vh] max-w-[90vw] object-contain rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />

      {multi && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate((index! + 1) % images.length);
          }}
          title="Next (→)"
          className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center transition-colors"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}

      {multi && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-xs font-semibold text-white bg-black/50 px-3 py-1 rounded-full">
          {index! + 1} / {images.length}
        </div>
      )}
    </div>
  );
};

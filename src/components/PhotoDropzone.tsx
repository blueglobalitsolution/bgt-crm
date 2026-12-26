import React, { useRef, useState } from 'react';
import { ImagePlus, Upload, X } from 'lucide-react';

interface PhotoDropzoneProps {
  photos: string[];
  maxPhotos?: number;
  onAddFiles: (files: FileList | File[]) => void;
  onRemove: (index: number) => void;
  /** Optional title override. */
  title?: string;
}

/**
 * Drag & drop / click / paste photo upload card for the lead form.
 * Supports business cards and business photos; images are compressed and
 * stored as data-URLs in Lead.images.
 */
export const PhotoDropzone: React.FC<PhotoDropzoneProps> = ({
  photos,
  maxPhotos = 5,
  onAddFiles,
  onRemove,
  title = 'Business Photo / Visiting Card',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const full = photos.length >= maxPhotos;

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!full) setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (full) {
      alert(`You can add up to ${maxPhotos} photos per lead.`);
      return;
    }
    if (e.dataTransfer?.files?.length) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) onAddFiles(e.target.files);
    e.target.value = '';
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-fuchsia-50 dark:bg-fuchsia-950/40 text-fuchsia-600 dark:text-fuchsia-400 flex items-center justify-center shrink-0">
            <ImagePlus className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
              {title}
            </h4>
            <p className="text-[10px] text-slate-400">
              Drag & drop karein, click karke select karein, ya Ctrl+V paste karein (max {maxPhotos} photos)
            </p>
          </div>
        </div>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300">
          {photos.length}/{maxPhotos}
        </span>
      </div>

      {/* Dropzone */}
      <div
        onClick={() => {
          if (full) {
            alert(`You can add up to ${maxPhotos} photos per lead.`);
            return;
          }
          inputRef.current?.click();
        }}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !full) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`rounded-xl border-2 border-dashed p-4 text-center transition-all cursor-pointer select-none ${
          dragActive
            ? 'border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-950/30'
            : full
              ? 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 opacity-70 cursor-not-allowed'
              : 'border-slate-300 dark:border-slate-600 bg-slate-50/60 dark:bg-slate-800/30 hover:border-fuchsia-400 hover:bg-fuchsia-50/50 dark:hover:bg-fuchsia-950/20'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleInput}
          className="hidden"
        />
        <div className="flex flex-col items-center gap-1.5 pointer-events-none">
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center ${
              dragActive
                ? 'bg-fuchsia-600 text-white'
                : 'bg-white dark:bg-slate-800 text-fuchsia-600 dark:text-fuchsia-400 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <Upload className="w-4 h-4" />
          </div>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {dragActive
              ? 'Yahan drop karein…'
              : full
                ? 'Photo limit full hai'
                : 'Photo drag & drop karein ya click karein'}
          </p>
          <p className="text-[10px] text-slate-400">
            Visiting card / shop photo / business image · JPG, PNG, WEBP
          </p>
        </div>
      </div>

      {/* Previews */}
      {photos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((src, i) => (
            <div key={i} className="relative group">
              <img
                src={src}
                alt={`Business photo ${i + 1}`}
                className="w-20 h-20 rounded-xl object-cover ring-1 ring-slate-200 dark:ring-slate-700"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(i);
                }}
                title="Remove photo"
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center shadow hover:bg-rose-600 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

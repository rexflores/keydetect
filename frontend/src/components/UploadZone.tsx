import { useRef, useState } from 'react';
import { Upload, Music, Files, AlertCircle, Youtube, Link2 } from 'lucide-react';
import { cn } from '../lib/utils';

const ACCEPTED = '.mp3,.wav,.flac,.aac,.ogg,.m4a,.aiff,.wma';
const ALLOWED_EXT = ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'aiff', 'wma'];
const MAX_MB = 50;
const MAX_FILES = 50;

interface Props {
  onFiles: (files: File[]) => void;
  onUrl?: (url: string) => void;
  disabled?: boolean;
}

interface ValidationResult {
  valid: File[];
  errors: string[];
}

function validateFiles(files: File[]): ValidationResult {
  const valid: File[] = [];
  const errors: string[] = [];

  if (files.length > MAX_FILES) {
    errors.push(`Too many files — max ${MAX_FILES} at once.`);
    return { valid, errors };
  }

  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_EXT.includes(ext)) {
      errors.push(`"${file.name}" — unsupported format (.${ext}).`);
      continue;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      errors.push(`"${file.name}" — too large (max ${MAX_MB} MB).`);
      continue;
    }
    valid.push(file);
  }

  return { valid, errors };
}

export default function UploadZone({ onFiles, onUrl, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab]       = useState<'files' | 'youtube'>('files');
  const [dragging, setDragging] = useState(false);
  const [dragCount, setDragCount] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [ytUrl, setYtUrl]   = useState('');
  const [ytError, setYtError] = useState('');

  function submit(files: File[]) {
    setErrors([]);
    const { valid, errors: errs } = validateFiles(files);
    if (errs.length) setErrors(errs);
    if (valid.length) onFiles(valid);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    setDragCount(0);
    if (disabled) return;
    submit(Array.from(e.dataTransfer.files));
  }

  function onDragOver(e: React.DragEvent) {
    e.preventDefault();
    if (!disabled) {
      setDragging(true);
      setDragCount(e.dataTransfer.items.length);
    }
  }

  function onDragLeave() {
    setDragging(false);
    setDragCount(0);
  }

  function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) submit(Array.from(e.target.files));
    e.target.value = '';
  }

  function handleUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    setYtError('');
    const url = ytUrl.trim();
    if (!url) { setYtError('Please paste a YouTube URL.'); return; }
    const isYt = /https?:\/\/(www\.)?(youtube\.com\/watch\?|youtu\.be\/|youtube\.com\/shorts\/|music\.youtube\.com\/)/.test(url);
    if (!isYt) { setYtError('Only YouTube URLs are currently supported.'); return; }
    onUrl?.(url);
    setYtUrl('');
  }

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4">

      {/* Tab switcher */}
      <div className="flex rounded-xl bg-[#1e1e2a] border border-[#2a2a3a] p-1 gap-1">
        <button
          onClick={() => { setTab('files'); setErrors([]); setYtError(''); }}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-all',
            tab === 'files'
              ? 'bg-indigo-500 text-white shadow'
              : 'text-slate-400 hover:text-white',
          )}
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Files
        </button>
        <button
          onClick={() => { setTab('youtube'); setErrors([]); setYtError(''); }}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-all',
            tab === 'youtube'
              ? 'bg-red-500 text-white shadow'
              : 'text-slate-400 hover:text-white',
          )}
        >
          <Youtube className="w-3.5 h-3.5" />
          YouTube URL
        </button>
      </div>

      {/* ── Upload files panel ─────────────────────────────────────────── */}
      {tab === 'files' && (
        <>
          <div
            onClick={() => !disabled && inputRef.current?.click()}
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            className={cn(
              'relative flex flex-col items-center justify-center gap-5 rounded-2xl border-2 border-dashed',
              'min-h-72 px-8 py-14 cursor-pointer transition-all duration-300',
              'border-[#2a2a3a] hover:border-indigo-500 hover:bg-indigo-500/5',
              dragging && 'drop-active border-indigo-500 bg-indigo-500/10',
              disabled && 'opacity-60 cursor-not-allowed pointer-events-none',
            )}
          >
            <div className="relative flex items-center justify-center">
              <div
                className={cn(
                  'w-20 h-20 rounded-full flex items-center justify-center',
                  'bg-indigo-500/10 border border-indigo-500/30 transition-all duration-300',
                  dragging && 'bg-indigo-500/20 scale-110',
                )}
              >
                {dragging && dragCount > 1 ? (
                  <Files className="w-9 h-9 text-indigo-400 animate-bounce" />
                ) : dragging ? (
                  <Music className="w-9 h-9 text-indigo-400 animate-bounce" />
                ) : (
                  <Upload className="w-9 h-9 text-indigo-400" />
                )}
              </div>
              <div className="absolute inset-0 rounded-full bg-indigo-500/5 scale-150 -z-10" />
              <div className="absolute inset-0 rounded-full bg-indigo-500/5 scale-[2] -z-10" />
            </div>

            <div className="text-center space-y-2">
              <p className="text-lg font-semibold text-white">
                {dragging && dragCount > 1
                  ? `Drop ${dragCount} files`
                  : dragging
                  ? 'Drop it like a beat'
                  : 'Drop audio files here'}
              </p>
              <p className="text-sm text-slate-400">
                or <span className="text-indigo-400 font-medium">click to browse</span>
                {' '}— select one or multiple files at once
              </p>
              <p className="text-xs text-slate-500 mt-1">
                MP3 · WAV · FLAC · AAC · OGG · M4A · AIFF · WMA &nbsp;·&nbsp; max {MAX_MB} MB per file &nbsp;·&nbsp; up to {MAX_FILES} files
              </p>
            </div>

            <input ref={inputRef} type="file" accept={ACCEPTED} multiple onChange={onChange} className="hidden" />
          </div>

          {errors.length > 0 && (
            <div className="mt-3 rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 space-y-1">
              {errors.map((err, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                  <p className="text-sm text-red-300">{err}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── YouTube URL panel ──────────────────────────────────────────── */}
      {tab === 'youtube' && (
        <form onSubmit={handleUrlSubmit} className="space-y-4">
          <div
            className={cn(
              'relative flex flex-col items-center justify-center gap-6 rounded-2xl border-2 border-dashed',
              'min-h-72 px-8 py-14 transition-all duration-300',
              'border-[#2a2a3a]',
              disabled && 'opacity-60 pointer-events-none',
            )}
          >
            {/* Icon */}
            <div className="relative flex items-center justify-center">
              <div className="w-20 h-20 rounded-full flex items-center justify-center bg-red-500/10 border border-red-500/30">
                <Youtube className="w-9 h-9 text-red-400" />
              </div>
              <div className="absolute inset-0 rounded-full bg-red-500/5 scale-150 -z-10" />
            </div>

            <div className="w-full max-w-md space-y-3">
              <p className="text-center text-lg font-semibold text-white">Analyse from YouTube</p>
              <p className="text-center text-sm text-slate-400">Paste any YouTube link and we’ll download the audio server-side and analyse it.</p>

              {/* URL input */}
              <div className="relative">
                <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="url"
                  value={ytUrl}
                  onChange={e => { setYtUrl(e.target.value); setYtError(''); }}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className={cn(
                    'w-full pl-9 pr-4 py-2.5 rounded-xl text-sm bg-[#1e1e2a] border text-white placeholder-slate-500',
                    'focus:outline-none focus:ring-2 focus:ring-red-500/50 transition-all',
                    ytError ? 'border-red-500/60' : 'border-[#2a2a3a] focus:border-red-500/60',
                  )}
                />
              </div>

              <button
                type="submit"
                disabled={disabled || !ytUrl.trim()}
                className="w-full py-2.5 rounded-xl bg-red-500 hover:bg-red-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition-colors"
              >
                Analyse
              </button>
            </div>
          </div>

          {ytError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
              <p className="text-sm text-red-300">{ytError}</p>
            </div>
          )}
        </form>
      )}
    </div>
  );
}

import { useState, useCallback } from 'react';
import { Music } from 'lucide-react';
import UploadZone from './components/UploadZone';
import BatchQueue from './components/BatchQueue';
import BatchResultsTable from './components/BatchResultsTable';
import type { FileJob } from './types';
import { analyzeAudio, analyzeUrl } from './api';

// Maximum files analysed in parallel
const CONCURRENCY = 3;

function makeJob(file: File): FileJob {
  return {
    id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
    file,
    displayName: file.name,
    status: 'queued',
    progress: 0,
  };
}

function makeUrlJob(url: string): FileJob {
  return {
    id: `url-${Date.now()}-${Math.random()}`,
    sourceUrl: url,
    displayName: url,
    status: 'queued',
    progress: 0,
  };
}

type AppMode = 'idle' | 'processing' | 'done';

export default function App() {
  const [mode, setMode]   = useState<AppMode>('idle');
  const [jobs, setJobs]   = useState<FileJob[]>([]);

  // Process a list of new FileJob objects, respecting concurrency limit
  const processBatch = useCallback(async (newJobs: FileJob[]) => {
    // Add all new jobs to state as 'queued'
    setJobs(prev => [...prev, ...newJobs]);
    setMode('processing');

    // Simple concurrency-limited runner
    let i = 0;
    async function runNext(): Promise<void> {
      if (i >= newJobs.length) return;
      const job = newJobs[i++];

      // Mark uploading (or analyzing for URL jobs)
      setJobs(prev => prev.map(j =>
        j.id === job.id
          ? { ...j, status: job.sourceUrl ? 'analyzing' : 'uploading' }
          : j,
      ));

      try {
        const result = job.sourceUrl
          ? await analyzeUrl(job.sourceUrl)
          : await analyzeAudio(job.file!, (pct) => {
              setJobs(prev => prev.map(j =>
                j.id === job.id
                  ? { ...j, status: pct < 100 ? 'uploading' : 'analyzing', progress: pct }
                  : j,
              ));
            });

        setJobs(prev => prev.map(j =>
          j.id === job.id
            ? { ...j, status: 'done', result, progress: 100, displayName: result.filename }
            : j,
        ));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setJobs(prev => prev.map(j =>
          j.id === job.id ? { ...j, status: 'error', error: message } : j,
        ));
      }

      return runNext();
    }

    // Launch up to CONCURRENCY runners
    const runners = Array.from({ length: Math.min(CONCURRENCY, newJobs.length) }, runNext);
    await Promise.all(runners);
    setMode('done');
  }, []);

  function handleFiles(files: File[]) {
    const newJobs = files.map(makeJob);
    processBatch(newJobs);
  }

  function handleAddMore(files: File[]) {
    const newJobs = files.map(makeJob);
    setMode('processing');
    processBatch(newJobs);
  }

  function handleUrl(url: string) {
    const job = makeUrlJob(url);
    processBatch([job]);
  }

  function reset() {
    setJobs([]);
    setMode('idle');
  }

  // While processing: show upload zone (add-more) + live queue
  return (
    <div className="min-h-screen hero-glow">
      {/* Navbar */}
      <header className="border-b border-[#2a2a3a] px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center">
            <Music className="w-4 h-4 text-indigo-400" />
          </div>
          <span className="font-bold text-white tracking-tight">KeyDetect</span>
          <span className="ml-2 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 uppercase tracking-wider">
            Beta
          </span>
        </div>
      </header>

      {/* Main */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-20">

        {/* ── IDLE ─────────────────────────────────────────────────────────── */}
        {mode === 'idle' && (
          <div className="space-y-10">
            <div className="text-center space-y-4">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight">
                <span className="gradient-text">Detect the Key</span>
                <br />
                <span className="text-white">of Any Song</span>
              </h1>
              <p className="text-slate-400 text-lg max-w-xl mx-auto leading-relaxed">
                Upload one or multiple audio files and instantly get the musical key, BPM,
                time signature, spectral features, and more — all analysed in parallel.
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              {[
                '🎵 Key Detection', '🥁 BPM Analysis', '🎡 Camelot Wheel',
                '📊 Spectral Features', '🎚 Loudness', '🎧 Waveform Player',
                '📁 Batch Upload', '↕ Sortable Table', '▶ Pitch Shifter', '🎬 YouTube URL',
              ].map((f) => (
                <span key={f} className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#1e1e2a] border border-[#2a2a3a] text-slate-300">
                  {f}
                </span>
              ))}
            </div>

            <UploadZone onFiles={handleFiles} onUrl={handleUrl} />
          </div>
        )}

        {/* ── PROCESSING ───────────────────────────────────────────────────── */}
        {mode === 'processing' && jobs.length > 0 && (
          <BatchQueue jobs={jobs} />
        )}

        {/* ── DONE ─────────────────────────────────────────────────────────── */}
        {mode === 'done' && jobs.length > 0 && (
          <BatchResultsTable
            jobs={jobs}
            onAddMore={handleAddMore}
            onAddMoreUrl={handleUrl}
            onReset={reset}
          />
        )}

      </main>

      {/* Footer */}
      <footer className="border-t border-[#2a2a3a] mt-20 py-6 text-center">
        <p className="text-xs text-slate-600">
          KeyDetect · Audio analysis powered by Librosa · Your files are never stored.
        </p>
      </footer>
    </div>
  );
}

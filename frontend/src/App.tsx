import { useState, useCallback, useRef, useEffect } from 'react';
import { Music, Plus, Pause, Play, Square, X } from 'lucide-react';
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
  const [jobs, setJobs] = useState<FileJob[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const cancelRequestedRef = useRef(false);
  const jobsRef = useRef<FileJob[]>([]);
  const runVersionRef = useRef(0);
  const pausedRef = useRef(false);
  const pauseWaitersRef = useRef<Array<() => void>>([]);

  const hasActiveJobs = jobs.some(
    (j) => j.status === 'queued' || j.status === 'paused' || j.status === 'uploading' || j.status === 'analyzing',
  );
  const mode: AppMode = jobs.length === 0 ? 'idle' : hasActiveJobs ? 'processing' : 'done';

  const releasePauseWaiters = useCallback(() => {
    const waiters = pauseWaitersRef.current.splice(0);
    waiters.forEach((resolve) => resolve());
  }, []);

  const setPausedState = useCallback((paused: boolean) => {
    pausedRef.current = paused;
    setIsPaused(paused);
    if (!paused) {
      releasePauseWaiters();
    }
  }, [releasePauseWaiters]);

  const waitIfPaused = useCallback(async () => {
    while (pausedRef.current && !cancelRequestedRef.current) {
      await new Promise<void>((resolve) => {
        pauseWaitersRef.current.push(resolve);
      });
    }
  }, []);

  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  useEffect(() => {
    if (!hasActiveJobs) {
      setPausedState(false);
    }
  }, [hasActiveJobs, setPausedState]);

  const stopProcessing = useCallback(() => {
    cancelRequestedRef.current = true;
    runVersionRef.current += 1;
    setPausedState(false);
    abortControllersRef.current.forEach((controller) => controller.abort());
    abortControllersRef.current.clear();
    setShowAddModal(false);

    setJobs((prev) => prev.map((j) => {
      if (j.status === 'queued' || j.status === 'paused' || j.status === 'uploading' || j.status === 'analyzing') {
        return { ...j, status: 'error', error: 'Cancelled by user.' };
      }
      return j;
    }));
  }, [setPausedState]);

  const pauseJob = useCallback((jobId: string) => {
    const current = jobsRef.current.find((j) => j.id === jobId);
    if (!current || current.status === 'done' || current.status === 'error' || current.status === 'paused') {
      return;
    }

    const controller = abortControllersRef.current.get(jobId);
    if (controller) {
      controller.abort();
      abortControllersRef.current.delete(jobId);
    }

    setJobs((prev) => prev.map((j) => {
      if (j.id !== jobId) return j;
      if (j.status === 'done' || j.status === 'error') return j;
      return { ...j, status: 'paused', error: undefined, progress: 0 };
    }));
  }, []);

  const stopJob = useCallback((jobId: string) => {
    const current = jobsRef.current.find((j) => j.id === jobId);
    if (!current || current.status === 'done' || current.status === 'error') {
      return;
    }

    const controller = abortControllersRef.current.get(jobId);
    if (controller) {
      controller.abort();
      abortControllersRef.current.delete(jobId);
    }

    setJobs((prev) => prev.map((j) => {
      if (j.id !== jobId) return j;
      if (j.status === 'done' || j.status === 'error') return j;
      return { ...j, status: 'error', error: 'Stopped by user.' };
    }));
  }, []);

  // Process a list of jobs with bounded parallelism.
  const processBatch = useCallback(async (newJobs: FileJob[], options?: { append?: boolean }) => {
    const shouldAppend = options?.append ?? true;
    const batchVersion = runVersionRef.current;
    cancelRequestedRef.current = false;

    if (shouldAppend) {
      setJobs((prev) => [...prev, ...newJobs]);
    }

    let i = 0;

    async function runNext(): Promise<void> {
      await waitIfPaused();

      if (batchVersion !== runVersionRef.current || cancelRequestedRef.current || i >= newJobs.length) {
        return;
      }

      const job = newJobs[i++];
      const current = jobsRef.current.find((j) => j.id === job.id);
      if (!current || current.status !== 'queued') {
        return runNext();
      }

      const controller = new AbortController();
      abortControllersRef.current.set(job.id, controller);

      setJobs((prev) => prev.map((j) =>
        j.id === job.id
          ? { ...j, status: job.sourceUrl ? 'analyzing' : 'uploading' }
          : j,
      ));

      try {
        const result = job.sourceUrl
          ? await analyzeUrl(job.sourceUrl, controller.signal)
          : await analyzeAudio(
              job.file!,
              (pct) => {
                setJobs((prev) => prev.map((j) =>
                  j.id === job.id
                    ? { ...j, status: pct < 100 ? 'uploading' : 'analyzing', progress: pct }
                    : j,
                ));
              },
              controller.signal,
            );

        if (batchVersion !== runVersionRef.current || cancelRequestedRef.current) {
          return;
        }

        setJobs((prev) => prev.map((j) =>
          j.id === job.id
            ? { ...j, status: 'done', result, progress: 100, displayName: result.filename }
            : j,
        ));
      } catch (err) {
        // Aborts caused by pause/stop are handled by their own state updates.
        if (batchVersion !== runVersionRef.current || controller.signal.aborted) {
          return;
        }

        const message = err instanceof Error ? err.message : 'Unknown error';
        setJobs((prev) => prev.map((j) =>
          j.id === job.id ? { ...j, status: 'error', error: message } : j,
        ));
      } finally {
        abortControllersRef.current.delete(job.id);
      }

      return runNext();
    }

    const runners = Array.from({ length: Math.min(CONCURRENCY, newJobs.length) }, runNext);
    await Promise.all(runners);
  }, [waitIfPaused]);

  const enqueueJobs = useCallback((newJobs: FileJob[]) => {
    if (!newJobs.length) return;

    if (pausedRef.current) {
      setJobs((prev) => [...prev, ...newJobs]);
      return;
    }

    processBatch(newJobs);
  }, [processBatch]);

  const resumeJob = useCallback((jobId: string) => {
    const current = jobsRef.current.find((j) => j.id === jobId);
    if (!current || current.status !== 'paused') {
      return;
    }

    const resumedJob: FileJob = { ...current, status: 'queued', error: undefined, progress: 0 };

    setJobs((prev) => prev.map((j) =>
      j.id === jobId ? resumedJob : j,
    ));

    if (!pausedRef.current) {
      queueMicrotask(() => {
        processBatch([resumedJob], { append: false });
      });
    }
  }, [processBatch]);

  const togglePauseProcessing = useCallback(() => {
    if (pausedRef.current) {
      setPausedState(false);
      cancelRequestedRef.current = false;

      const queuedJobs = jobsRef.current.filter((j) => j.status === 'queued');
      if (queuedJobs.length > 0) {
        processBatch(queuedJobs, { append: false });
      }
      return;
    }

    setPausedState(true);
    runVersionRef.current += 1;

    const activeIds = new Set(abortControllersRef.current.keys());
    abortControllersRef.current.forEach((controller) => controller.abort());
    abortControllersRef.current.clear();

    // Re-queue interrupted jobs so resume continues from queue.
    setJobs((prev) => prev.map((j) => {
      if (activeIds.has(j.id) && (j.status === 'uploading' || j.status === 'analyzing')) {
        return { ...j, status: 'queued', progress: 0, error: undefined };
      }
      return j;
    }));
  }, [processBatch, setPausedState]);

  function handleFiles(files: File[]) {
    enqueueJobs(files.map(makeJob));
  }

  function handleFilesFromModal(files: File[]) {
    enqueueJobs(files.map(makeJob));
    setShowAddModal(false);
  }

  function handleAddMore(files: File[]) {
    enqueueJobs(files.map(makeJob));
  }

  function handleUrl(url: string) {
    enqueueJobs([makeUrlJob(url)]);
  }

  function handleUrlFromModal(url: string) {
    enqueueJobs([makeUrlJob(url)]);
    setShowAddModal(false);
  }

  function reset() {
    cancelRequestedRef.current = true;
    runVersionRef.current += 1;
    setPausedState(false);
    abortControllersRef.current.forEach((controller) => controller.abort());
    abortControllersRef.current.clear();
    setShowAddModal(false);
    setJobs([]);
  }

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

        {/* ── PROCESSING ADD-MORE MODAL ───────────────────────────────────── */}
        {mode === 'processing' && showAddModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
            onClick={(e) => { if (e.target === e.currentTarget) setShowAddModal(false); }}
          >
            <div className="relative w-full max-w-2xl glass rounded-2xl p-6 shadow-2xl border border-[#2a2a3a]">
              <button
                onClick={() => setShowAddModal(false)}
                className="absolute top-4 right-4 w-7 h-7 flex items-center justify-center rounded-full bg-[#1e1e2a] hover:bg-[#2a2a3a] border border-[#2a2a3a] text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <h3 className="text-white font-semibold text-lg mb-5">Add more to analyse</h3>
              <UploadZone onFiles={handleFilesFromModal} onUrl={handleUrlFromModal} />
            </div>
          </div>
        )}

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
          <div className="space-y-8">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h2 className="text-2xl font-bold text-white">Processing Queue</h2>
                <p className="text-slate-400 text-sm mt-1">
                  Add more anytime while analysis is running.
                </p>
              </div>

              <div className="flex gap-2 flex-wrap">
                <button
                  onClick={() => setShowAddModal(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add more
                </button>

                <button
                  onClick={togglePauseProcessing}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1e1e2a] hover:bg-[#2a2a3a] text-slate-300 text-sm font-medium transition-colors border border-[#2a2a3a] hover:border-amber-500/40"
                >
                  {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  {isPaused ? 'Resume analysing' : 'Pause analysing'}
                </button>

                <button
                  onClick={stopProcessing}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-200 text-sm font-medium transition-colors border border-red-500/30"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop
                </button>
              </div>
            </div>

            <BatchQueue
              jobs={jobs}
              onPauseJob={pauseJob}
              onResumeJob={resumeJob}
              onStopJob={stopJob}
            />
          </div>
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

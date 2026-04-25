import { CheckCircle2, XCircle, Loader2, Clock, FileAudio, Pause, Play, Square } from 'lucide-react';
import type { FileJob } from '../types';
import { cn } from '../lib/utils';

interface Props {
  jobs: FileJob[];
  onPauseJob: (jobId: string) => void;
  onResumeJob: (jobId: string) => void;
  onStopJob: (jobId: string) => void;
}

const STATUS_CONFIG = {
  queued:    { label: 'Queued',    color: 'text-slate-400', bg: 'bg-slate-500/10  border-slate-500/20' },
  paused:    { label: 'Paused',    color: 'text-amber-300', bg: 'bg-amber-500/10  border-amber-500/25' },
  uploading: { label: 'Uploading', color: 'text-blue-400',  bg: 'bg-blue-500/10   border-blue-500/20'  },
  analyzing: { label: 'Analysing', color: 'text-indigo-400',bg: 'bg-indigo-500/10 border-indigo-500/20'},
  done:      { label: 'Done',      color: 'text-green-400', bg: 'bg-green-500/10  border-green-500/20' },
  error:     { label: 'Error',     color: 'text-red-400',   bg: 'bg-red-500/10    border-red-500/20'   },
};

function StatusIcon({ status }: { status: FileJob['status'] }) {
  switch (status) {
    case 'done':
      return <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" />;
    case 'error':
      return <XCircle className="w-4 h-4 text-red-400 shrink-0" />;
    case 'paused':
      return <Pause className="w-4 h-4 text-amber-300 shrink-0" />;
    case 'uploading':
    case 'analyzing':
      return <Loader2 className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />;
    default:
      return <Clock className="w-4 h-4 text-slate-500 shrink-0" />;
  }
}

export default function BatchQueue({ jobs, onPauseJob, onResumeJob, onStopJob }: Props) {
  const completed = jobs.filter(j => j.status === 'done' || j.status === 'error').length;
  const total = jobs.length;
  const pct   = Math.round((completed / total) * 100);

  return (
    <div className="w-full max-w-4xl mx-auto space-y-4">
      {/* Overall progress header */}
      <div className="glass rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-white font-semibold">
              Analysing {total} {total === 1 ? 'file' : 'files'}
            </p>
            <p className="text-slate-400 text-sm mt-0.5">
              {completed} of {total} complete
            </p>
          </div>

          <span className="text-2xl font-bold gradient-text">{pct}%</span>
        </div>

        {/* Master progress bar */}
        <div className="h-2 bg-[#1e1e2a] rounded-full overflow-hidden">
          <div
            className="h-full bg-linear-to-r from-indigo-500 to-purple-500 rounded-full transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* File cards grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {jobs.map((job) => {
          const cfg = STATUS_CONFIG[job.status];
          const canPause = job.status === 'queued' || job.status === 'uploading' || job.status === 'analyzing';
          const canResume = job.status === 'paused';
          const canStop = job.status === 'queued' || job.status === 'paused' || job.status === 'uploading' || job.status === 'analyzing';
          return (
            <div
              key={job.id}
              className={cn(
                'glass rounded-xl p-4 border flex flex-col gap-2 transition-all duration-300',
                cfg.bg,
              )}
            >
              {/* File name row */}
              <div className="flex items-start gap-2">
                <FileAudio className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                <span className="text-sm text-white font-medium leading-tight break-all line-clamp-2">
                  {job.displayName}
                </span>
              </div>

              {/* Status row */}
              <div className="flex items-center gap-2">
                <StatusIcon status={job.status} />
                <span className={cn('text-xs font-semibold', cfg.color)}>{cfg.label}</span>
                {job.status === 'uploading' && (
                  <span className="text-xs text-slate-500 ml-auto">{job.progress}%</span>
                )}
              </div>

              {(canPause || canResume || canStop) && (
                <div className="flex items-center gap-2 mt-0.5">
                  {canPause && (
                    <button
                      type="button"
                      onClick={() => onPauseJob(job.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-200 text-[11px] font-semibold hover:bg-amber-500/20 transition-colors"
                    >
                      <Pause className="w-3 h-3" />
                      Pause
                    </button>
                  )}

                  {canResume && (
                    <button
                      type="button"
                      onClick={() => onResumeJob(job.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-blue-500/30 bg-blue-500/10 text-blue-200 text-[11px] font-semibold hover:bg-blue-500/20 transition-colors"
                    >
                      <Play className="w-3 h-3" />
                      Resume
                    </button>
                  )}

                  {canStop && (
                    <button
                      type="button"
                      onClick={() => onStopJob(job.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-red-500/30 bg-red-500/10 text-red-200 text-[11px] font-semibold hover:bg-red-500/20 transition-colors"
                    >
                      <Square className="w-3 h-3" />
                      Stop
                    </button>
                  )}
                </div>
              )}

              {/* Upload progress bar */}
              {job.status === 'uploading' && (
                <div className="h-1 bg-[#1e1e2a] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-linear-to-r from-blue-500 to-indigo-500 rounded-full transition-all duration-200"
                    style={{ width: `${job.progress}%` }}
                  />
                </div>
              )}

              {/* Done preview */}
              {job.status === 'done' && job.result && (
                <div className="flex items-center gap-3 mt-1 text-xs text-slate-400">
                  <span className="font-semibold text-indigo-300">
                    {job.result.key} {job.result.scale === 'major' ? 'Maj' : 'Min'}
                  </span>
                  <span>·</span>
                  <span>{job.result.bpm} BPM</span>
                  <span>·</span>
                  <span className="text-slate-500">{job.result.camelot}</span>
                </div>
              )}

              {/* Error message */}
              {job.status === 'error' && job.error && (
                <p className="text-xs text-red-300 leading-tight">{job.error}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

import { Loader2 } from 'lucide-react';

interface Props {
  stage: 'uploading' | 'analyzing';
  progress?: number;
}

const TIPS = [
  'Detecting harmonic content…',
  'Running key detection algorithm…',
  'Calculating BPM via beat tracking…',
  'Measuring spectral features…',
  'Estimating time signature…',
  'Almost there…',
];

export default function AnalysisProgress({ stage, progress = 0 }: Props) {
  const tip = TIPS[Math.floor((progress / 100) * (TIPS.length - 1))];

  return (
    <div className="flex flex-col items-center gap-6 py-12 w-full max-w-md mx-auto">
      {/* Spinner */}
      <div className="relative w-24 h-24">
        <div className="absolute inset-0 rounded-full border-4 border-indigo-500/20" />
        <div className="absolute inset-0 rounded-full border-4 border-t-indigo-500 border-r-transparent border-b-transparent border-l-transparent animate-spin" />
        <div className="absolute inset-3 rounded-full bg-indigo-500/10 flex items-center justify-center">
          <Loader2 className="w-7 h-7 text-indigo-400 animate-spin" />
        </div>
      </div>

      <div className="text-center space-y-1">
        <p className="text-white font-semibold text-lg">
          {stage === 'uploading' ? `Uploading… ${progress}%` : 'Analysing…'}
        </p>
        <p className="text-slate-400 text-sm">{tip}</p>
      </div>

      {/* Progress bar */}
      {stage === 'uploading' && (
        <div className="w-full bg-[#1e1e2a] rounded-full h-2 overflow-hidden">
          <div
            className="h-full bg-linear-to-r from-indigo-500 to-purple-500 transition-all duration-300 rounded-full"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </div>
  );
}

import { Music2, Zap, Clock, Volume2, Activity, Radio, RefreshCw } from 'lucide-react';
import type { AnalysisResult } from '../types';
import StatCard from './StatCard';
import ChromaChart from './ChromaChart';
import ChordProgressionPanel from './ChordProgressionPanel';
import PitchShiftPlayer from './PitchShiftPlayer';
import { formatHz, formatDb, scaleLabel, channelLabel } from '../lib/utils';

interface Props {
  result: AnalysisResult;
  file?: File;
  onReset: () => void;
}

export default function ResultsPanel({ result, file, onReset }: Props) {
  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 animate-[fadeIn_0.4s_ease_both]">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <p className="text-xs text-slate-500 font-medium mb-1 truncate max-w-xs">{result.filename}</p>
          <h2 className="text-2xl font-bold text-white">Analysis Complete</h2>
        </div>
        <button
          onClick={onReset}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1e1e2a] hover:bg-[#2a2a3a] text-slate-300 text-sm font-medium transition-colors border border-[#2a2a3a] hover:border-indigo-500/40"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Analyze another
        </button>
      </div>

      {/* Hero cards — Key + BPM */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          label="Musical Key"
          value={`${result.key} ${scaleLabel(result.scale)}`}
          sub={`Camelot: ${result.camelot}`}
          icon={<Music2 className="w-4 h-4" />}
          accent
          confidence={result.key_confidence}
        />
        <StatCard
          label="Tempo"
          value={`${result.bpm} BPM`}
          sub={`Time signature: ${result.time_signature}`}
          icon={<Zap className="w-4 h-4" />}
          accent
          confidence={result.bpm_confidence}
        />
      </div>

      {/* Key Transposer + Waveform player */}
      {/* Waveform player + key transposer — only for local files */}
      {file && (
        <PitchShiftPlayer file={file} detectedKey={result.key} scale={result.scale} />
      )}

      {/* Chroma chart */}
      <div className="glass rounded-2xl p-5">
        <ChromaChart vector={result.chroma_vector} detectedKey={result.key} />
      </div>

      {/* Chord Progression */}
      <ChordProgressionPanel
        chords={result.chord_progression ?? []}
        duration={result.duration_sec}
        songKey={result.key}
        scale={result.scale}
      />

      {/* Secondary stats grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <StatCard
          label="Duration"
          value={result.duration_formatted}
          sub={`${result.duration_sec.toFixed(1)} seconds`}
          icon={<Clock className="w-4 h-4" />}
        />
        <StatCard
          label="Loudness"
          value={formatDb(result.loudness_dbfs)}
          sub={`RMS: ${result.loudness_rms.toFixed(4)}`}
          icon={<Volume2 className="w-4 h-4" />}
        />
        <StatCard
          label="Channels"
          value={channelLabel(result.channels)}
          sub={`Sample rate: ${(result.sample_rate / 1000).toFixed(1)} kHz`}
          icon={<Radio className="w-4 h-4" />}
        />
        <StatCard
          label="Spectral Centroid"
          value={formatHz(result.spectral_centroid_hz)}
          sub="Brightness of the sound"
          icon={<Activity className="w-4 h-4" />}
        />
        <StatCard
          label="Spectral Rolloff"
          value={formatHz(result.spectral_rolloff_hz)}
          sub="85% energy threshold"
          icon={<Activity className="w-4 h-4" />}
        />
        <StatCard
          label="Zero-Cross Rate"
          value={result.zero_crossing_rate.toFixed(4)}
          sub="Noisiness indicator"
          icon={<Activity className="w-4 h-4" />}
        />
      </div>

      {/* Scale badge */}
      <div className="flex flex-wrap gap-3">
        {[
          { label: result.scale === 'major' ? '🎵 Major Scale' : '🎵 Minor Scale', active: true },
          { label: `🎹 Root: ${result.key}`, active: false },
          { label: `🎡 Camelot: ${result.camelot}`, active: false },
          { label: `⏱ ${result.time_signature}`, active: false },
        ].map(({ label, active }) => (
          <span
            key={label}
            className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
              active
                ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                : 'bg-[#1e1e2a] border-[#2a2a3a] text-slate-400'
            }`}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface ChordSegment {
  chord: string;       // e.g. "Amaj", "Emin"
  start: number;       // seconds
  end: number;         // seconds
  confidence: number;  // 0–1
}

export interface AnalysisResult {
  success: boolean;
  filename: string;
  key: string;
  scale: string;
  camelot: string;
  key_confidence: number;
  bpm: number;
  bpm_confidence: number;
  duration_sec: number;
  duration_formatted: string;
  time_signature: string;
  loudness_rms: number;
  loudness_dbfs: number;
  spectral_centroid_hz: number;
  spectral_rolloff_hz: number;
  zero_crossing_rate: number;
  sample_rate: number;
  channels: number;
  chroma_vector: number[];
  chord_progression: ChordSegment[];
}

export type AnalysisState =
  | { status: 'idle' }
  | { status: 'uploading'; progress: number }
  | { status: 'analyzing' }
  | { status: 'done'; result: AnalysisResult }
  | { status: 'error'; message: string };

// ── Batch / multi-file types ────────────────────────────────────────────────

export type JobStatus = 'queued' | 'paused' | 'uploading' | 'analyzing' | 'done' | 'error';

export interface FileJob {
  id: string;          // unique per job
  file?: File;         // undefined for YouTube URL jobs
  sourceUrl?: string;  // set for YouTube URL jobs
  displayName: string; // filename or video title for display
  status: JobStatus;
  progress: number;    // 0-100 for uploading
  result?: AnalysisResult;
  error?: string;
}

export type SortKey = 'filename' | 'key' | 'bpm' | 'duration_sec' | 'loudness_dbfs';
export type SortDir = 'asc' | 'desc';

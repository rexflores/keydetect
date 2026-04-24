import { useEffect, useRef, useState } from 'react';
import * as Tone from 'tone';
import { Play, Pause, RotateCcw, Music, Download } from 'lucide-react';
import { cn, PITCH_CLASSES } from '../lib/utils';

interface Props {
  file: File;
  detectedKey: string;
  scale: string;
}

// Semitone distance between two pitch classes (shortest path, -6 to +6)
function calcSemitones(from: string, to: string): number {
  const fi = PITCH_CLASSES.indexOf(from);
  const ti = PITCH_CLASSES.indexOf(to);
  if (fi === -1 || ti === -1) return 0;
  let diff = ti - fi;
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;
  return diff;
}

function shiftedKey(root: string, semitones: number): string {
  const i = PITCH_CLASSES.indexOf(root);
  if (i === -1) return root;
  return PITCH_CLASSES[((i + semitones) % 12 + 12) % 12];
}

function formatTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

// Draw stereo-averaged waveform on canvas
function drawWaveform(
  canvas: HTMLCanvasElement,
  buffer: Tone.ToneAudioBuffer,
  progress = 0,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);

  const data = buffer.getChannelData(0);
  const step = Math.ceil(data.length / width);
  const mid = height / 2;

  for (let x = 0; x < width; x++) {
    let min = 0, max = 0;
    for (let j = 0; j < step; j++) {
      const v = data[x * step + j] ?? 0;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const played = x / width < progress;
    ctx.fillStyle = played ? '#6366f1' : '#2a2a3a';
    const barH = Math.max((max - min) * mid, 1);
    ctx.fillRect(x, mid - barH / 2, 1, barH);
  }
}

type Quality = 'draft' | 'balanced' | 'high';
const QUALITY_MAP: Record<Quality, { windowSize: number; label: string; hint: string }> = {
  draft:    { windowSize: 0.1,  label: 'Fast',    hint: 'Low latency, some artifacts' },
  balanced: { windowSize: 0.25, label: 'Balanced', hint: 'Good quality, minimal delay' },
  high:     { windowSize: 0.5,  label: 'High',    hint: 'Best quality, slight latency' },
};

export default function PitchShiftPlayer({ file, detectedKey, scale }: Props) {
  const [semitones, setSemitones] = useState(0);
  const [targetKey, setTargetKey]  = useState(detectedKey);
  const [playing, setPlaying]      = useState(false);
  const [ready, setReady]          = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration]    = useState(0);
  const [loading, setLoading]      = useState(true);
  const [quality, setQuality]      = useState<Quality>('balanced');

  const playerRef    = useRef<Tone.Player | null>(null);
  const pitchRef     = useRef<Tone.PitchShift | null>(null);
  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const rafRef       = useRef<number>(0);
  const startAcRef   = useRef(0); // AudioContext time when play started
  const offsetRef    = useRef(0); // seconds already played when last paused
  const durationRef  = useRef(0);

  // ── Setup Tone.js graph ──────────────────────────────────────────────────
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const ps = new Tone.PitchShift({ pitch: 0, windowSize: QUALITY_MAP['balanced'].windowSize, delayTime: 0, feedback: 0 });
    ps.toDestination();
    pitchRef.current = ps;

    const pl = new Tone.Player({
      url,
      onload: () => {
        setDuration(pl.buffer.duration);
        durationRef.current = pl.buffer.duration;
        setReady(true);
        setLoading(false);
        if (canvasRef.current) drawWaveform(canvasRef.current, pl.buffer, 0);
      },
    });
    pl.connect(ps);
    playerRef.current = pl;

    return () => {
      cancelAnimationFrame(rafRef.current);
      pl.stop();
      pl.dispose();
      ps.dispose();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // ── Update pitch shift in real time ─────────────────────────────────────
  useEffect(() => {
    if (pitchRef.current) pitchRef.current.pitch = semitones;
  }, [semitones]);

  // ── Update window size when quality changes ──────────────────────────────
  useEffect(() => {
    if (pitchRef.current) pitchRef.current.windowSize = QUALITY_MAP[quality].windowSize;
  }, [quality]);

  // ── Progress animation loop ──────────────────────────────────────────────
  // startAcRef always stores "AC time - playback position", so elapsed = AC time - startAcRef
  function tick() {
    const elapsed = Tone.getContext().currentTime - startAcRef.current;
    const dur = durationRef.current;

    if (elapsed >= dur) {
      setPlaying(false);
      setCurrentTime(dur);
      offsetRef.current = 0;
      if (canvasRef.current && playerRef.current?.buffer) {
        drawWaveform(canvasRef.current, playerRef.current.buffer, 1);
      }
      return;
    }

    setCurrentTime(elapsed);
    if (canvasRef.current && playerRef.current?.buffer) {
      drawWaveform(canvasRef.current, playerRef.current.buffer, elapsed / dur);
    }
    rafRef.current = requestAnimationFrame(tick);
  }

  // ── Play / Pause ─────────────────────────────────────────────────────────
  async function togglePlay() {
    if (!ready || !playerRef.current) return;
    await Tone.start(); // resume AudioContext on first gesture

    if (playing) {
      // Pause: save current playback position into offsetRef
      offsetRef.current = Tone.getContext().currentTime - startAcRef.current;
      if (offsetRef.current > durationRef.current) offsetRef.current = durationRef.current;
      playerRef.current.stop();
      cancelAnimationFrame(rafRef.current);
      setPlaying(false);
    } else {
      // Resume: set startAcRef so that (acTime - startAcRef) == offsetRef (current position)
      const offset = Math.min(offsetRef.current, durationRef.current - 0.01);
      startAcRef.current = Tone.getContext().currentTime - offset;
      playerRef.current.start(Tone.now(), offset);
      setPlaying(true);
      rafRef.current = requestAnimationFrame(tick);
    }
  }

  // ── Restart ──────────────────────────────────────────────────────────────
  function restart() {
    if (!playerRef.current) return;
    cancelAnimationFrame(rafRef.current);
    playerRef.current.stop();
    offsetRef.current = 0;
    setCurrentTime(0);
    setPlaying(false);
    if (canvasRef.current && playerRef.current.buffer) {
      drawWaveform(canvasRef.current, playerRef.current.buffer, 0);
    }
  }

  // ── Click waveform to seek ───────────────────────────────────────────────
  function onCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!ready || !playerRef.current?.buffer) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const pct = (e.clientX - rect.left) / rect.width;
    const seekTo = pct * durationRef.current;

    cancelAnimationFrame(rafRef.current);
    if (playing) playerRef.current.stop();
    offsetRef.current = seekTo;
    setCurrentTime(seekTo);

    if (canvasRef.current) drawWaveform(canvasRef.current, playerRef.current.buffer, pct);

    if (playing) {
      playerRef.current.start(Tone.now(), seekTo);
      startAcRef.current = Tone.getContext().currentTime - seekTo;
      rafRef.current = requestAnimationFrame(tick);
    }
  }

  // ── Key selector → semitones ─────────────────────────────────────────────
  function selectTargetKey(key: string) {
    setTargetKey(key);
    setSemitones(calcSemitones(detectedKey, key));
  }

  // ── Slider → update targetKey label ─────────────────────────────────────
  function onSliderChange(v: number) {
    setSemitones(v);
    setTargetKey(shiftedKey(detectedKey, v));
  }

  // ── Download pitch-shifted audio (offline render) ────────────────────────
  async function downloadShifted() {
    if (!playerRef.current?.buffer) return;
    const toneBuffer = playerRef.current.buffer;
    const originalBuffer = toneBuffer.get();
    if (!originalBuffer) return;

    const numCh = originalBuffer.numberOfChannels;
    const sr    = originalBuffer.sampleRate;
    const dur   = originalBuffer.duration;

    // Render offline using Tone.js — applies the PitchShift in offline mode
    const rendered = await Tone.Offline(() => {
      const ps = new Tone.PitchShift({ pitch: semitones, windowSize: QUALITY_MAP[quality].windowSize });
      ps.toDestination();
      new Tone.Player(toneBuffer).connect(ps).start(0);
    }, dur + 0.5, numCh, sr);

    const audioBuffer = rendered.get();
    if (!audioBuffer) return;

    const trimmedLength = Math.floor(dur * sr);
    const wavData = encodeWAV(audioBuffer, numCh, sr, trimmedLength);
    const blob = new Blob([wavData], { type: 'audio/wav' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const name = file.name.replace(/\.[^.]+$/, '');
    a.download = `${name}_${targetKey}_${scale}_${semitones >= 0 ? '+' : ''}${semitones}st.wav`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="glass rounded-2xl p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Music className="w-4 h-4 text-indigo-400" />
        <h3 className="text-sm font-semibold text-white">Key Transposer</h3>
        {loading && <span className="text-xs text-slate-500 ml-1">Loading audio…</span>}
        <div className="ml-auto flex items-center gap-1 rounded-lg bg-[#1e1e2a] border border-[#2a2a3a] p-0.5">
          {(Object.keys(QUALITY_MAP) as Quality[]).map((q) => (
            <button
              key={q}
              onClick={() => setQuality(q)}
              title={QUALITY_MAP[q].hint}
              className={cn(
                'px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all',
                quality === q
                  ? 'bg-indigo-500 text-white shadow'
                  : 'text-slate-400 hover:text-white',
              )}
            >
              {QUALITY_MAP[q].label}
            </button>
          ))}
        </div>
      </div>

      {/* Key display */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="text-center flex-1">
          <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Detected Key</p>
          <p className="text-3xl font-extrabold text-white">
            {detectedKey} <span className="text-slate-400 text-lg font-semibold">{scale === 'major' ? 'Maj' : 'Min'}</span>
          </p>
        </div>

        <div className="flex flex-col items-center gap-1 px-4">
          <div className="flex items-center gap-2">
            {semitones !== 0 && (
              <span className={cn(
                'text-xs font-bold px-2 py-0.5 rounded-full border',
                semitones > 0
                  ? 'bg-green-500/15 border-green-500/30 text-green-400'
                  : 'bg-orange-500/15 border-orange-500/30 text-orange-400',
              )}>
                {semitones > 0 ? '+' : ''}{semitones} st
              </span>
            )}
          </div>
          <div className="text-slate-600 text-lg">→</div>
        </div>

        <div className="text-center flex-1">
          <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">
            {semitones === 0 ? 'Same Key' : 'Transposed To'}
          </p>
          <p className={cn(
            'text-3xl font-extrabold',
            semitones === 0 ? 'text-slate-400' : 'gradient-text',
          )}>
            {targetKey} <span className="text-slate-400 text-lg font-semibold">{scale === 'major' ? 'Maj' : 'Min'}</span>
          </p>
        </div>
      </div>

      {/* Key grid */}
      <div>
        <p className="text-xs text-slate-500 uppercase tracking-wider mb-3">Select Target Key</p>
        <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
          {PITCH_CLASSES.map((note) => {
            const isDetected = note === detectedKey;
            const isTarget   = note === targetKey;
            const st = calcSemitones(detectedKey, note);
            return (
              <button
                key={note}
                onClick={() => selectTargetKey(note)}
                title={`${st >= 0 ? '+' : ''}${st} semitones`}
                className={cn(
                  'py-2 rounded-lg text-xs font-bold border transition-all duration-150',
                  isTarget && !isDetected
                    ? 'bg-indigo-500 border-indigo-500 text-white shadow-lg shadow-indigo-500/30'
                    : isDetected && isTarget
                    ? 'bg-indigo-500/30 border-indigo-500/60 text-indigo-300'
                    : isDetected
                    ? 'bg-[#1e1e2a] border-indigo-500/40 text-indigo-300'
                    : 'bg-[#1e1e2a] border-[#2a2a3a] text-slate-400 hover:border-indigo-500/40 hover:text-white',
                )}
              >
                {note}
              </button>
            );
          })}
        </div>
      </div>

      {/* Semitone slider */}
      <div>
        <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
          <span>Fine-tune (semitones)</span>
          <span className="tabular-nums font-mono">
            {semitones >= 0 ? '+' : ''}{semitones}
          </span>
        </div>
        <input
          type="range"
          min={-12}
          max={12}
          step={1}
          value={semitones}
          onChange={(e) => onSliderChange(Number(e.target.value))}
          className="w-full h-2 rounded-full appearance-none cursor-pointer
            bg-[#1e1e2a] accent-indigo-500"
        />
        <div className="flex justify-between text-[10px] text-slate-600 mt-1">
          <span>−12 (octave down)</span>
          <span>0</span>
          <span>+12 (octave up)</span>
        </div>
      </div>

      {/* Waveform canvas */}
      <div>
        <canvas
          ref={canvasRef}
          width={800}
          height={64}
          onClick={onCanvasClick}
          className={cn(
            'w-full h-16 rounded-lg',
            ready ? 'cursor-pointer' : 'opacity-40 cursor-not-allowed',
          )}
          style={{ imageRendering: 'pixelated' }}
        />
        <div className="flex items-center justify-between mt-1 text-xs text-slate-600 font-mono tabular-nums">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      {/* Playback controls */}
      <div className="flex items-center gap-3">
        <button
          onClick={togglePlay}
          disabled={!ready}
          className="w-10 h-10 rounded-full bg-indigo-500 hover:bg-indigo-600 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-indigo-500/25"
        >
          {playing
            ? <Pause className="w-4 h-4 text-white" />
            : <Play  className="w-4 h-4 text-white ml-0.5" />}
        </button>

        <button
          onClick={restart}
          disabled={!ready}
          className="w-8 h-8 rounded-full bg-[#1e1e2a] hover:bg-[#2a2a3a] border border-[#2a2a3a] flex items-center justify-center transition-colors disabled:opacity-40"
          title="Restart"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
        </button>

        <div className="flex-1" />

        {semitones !== 0 && (
          <button
            onClick={downloadShifted}
            disabled={!ready}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e1e2a] hover:bg-[#2a2a3a] border border-[#2a2a3a] hover:border-indigo-500/40 text-slate-300 hover:text-white text-xs font-medium transition-all disabled:opacity-40"
            title="Download pitch-shifted audio as WAV"
          >
            <Download className="w-3.5 h-3.5" />
            Export WAV
          </button>
        )}

        <button
          onClick={() => { setSemitones(0); setTargetKey(detectedKey); }}
          disabled={semitones === 0}
          className="px-3 py-1.5 rounded-lg bg-[#1e1e2a] border border-[#2a2a3a] text-slate-500 hover:text-slate-300 text-xs transition-all disabled:opacity-30 disabled:cursor-not-allowed"
        >
          Reset
        </button>
      </div>
    </div>
  );

}

// ── WAV encoder ──────────────────────────────────────────────────────────────
function encodeWAV(audioBuffer: AudioBuffer, numCh: number, sr: number, length: number): ArrayBuffer {
  const byteLength = 44 + length * numCh * 2;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);

  function writeString(offset: number, s: string) {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  }

  writeString(0, 'RIFF');
  view.setUint32(4, byteLength - 8, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);      // PCM chunk size
  view.setUint16(20, 1, true);       // PCM format
  view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * numCh * 2, true); // byte rate
  view.setUint16(32, numCh * 2, true);     // block align
  view.setUint16(34, 16, true);            // bits per sample
  writeString(36, 'data');
  view.setUint32(40, length * numCh * 2, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const sample = Math.max(-1, Math.min(1, audioBuffer.getChannelData(ch)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return buffer;
}

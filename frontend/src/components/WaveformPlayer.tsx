import { useEffect, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import { Play, Pause, Volume2, VolumeX } from 'lucide-react';

interface Props {
  file: File;
}

export default function WaveformPlayer({ file }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;

    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#2a2a3a',
      progressColor: '#6366f1',
      cursorColor: '#a78bfa',
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      height: 64,
      normalize: true,
      interact: true,
    });

    wsRef.current = ws;

    const url = URL.createObjectURL(file);
    ws.load(url);

    ws.on('ready', () => {
      setDuration(ws.getDuration());
      setReady(true);
    });
    ws.on('audioprocess', () => setCurrentTime(ws.getCurrentTime()));
    ws.on('play', () => setPlaying(true));
    ws.on('pause', () => setPlaying(false));
    ws.on('finish', () => { setPlaying(false); setCurrentTime(0); });

    return () => {
      ws.destroy();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  function formatTime(s: number) {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  }

  function togglePlay() {
    wsRef.current?.playPause();
  }

  function toggleMute() {
    if (!wsRef.current) return;
    const next = !muted;
    wsRef.current.setMuted(next);
    setMuted(next);
  }

  return (
    <div className="glass rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500">Waveform</h3>
        <span className="text-xs text-slate-500 truncate max-w-50">{file.name}</span>
      </div>

      {/* Waveform canvas */}
      <div ref={containerRef} className="w-full" />

      {/* Controls */}
      <div className="flex items-center gap-3">
        <button
          onClick={togglePlay}
          disabled={!ready}
          className="w-9 h-9 rounded-full bg-indigo-500 hover:bg-indigo-600 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {playing
            ? <Pause className="w-4 h-4 text-white" />
            : <Play className="w-4 h-4 text-white ml-0.5" />}
        </button>

        <span className="text-xs text-slate-400 font-mono tabular-nums">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>

        <div className="flex-1" />

        <button
          onClick={toggleMute}
          disabled={!ready}
          className="w-8 h-8 rounded-full bg-[#1e1e2a] hover:bg-[#2a2a3a] flex items-center justify-center transition-colors disabled:opacity-40"
        >
          {muted
            ? <VolumeX className="w-3.5 h-3.5 text-slate-400" />
            : <Volume2 className="w-3.5 h-3.5 text-slate-400" />}
        </button>
      </div>
    </div>
  );
}

import { useState } from 'react';
import type { ChordSegment } from '../types';
import { PITCH_CLASSES } from '../lib/utils';

interface Props {
  chords: ChordSegment[];
  duration: number;
  songKey: string;
  scale: string;
}

// ── Colour per pitch class (HSL hue wheel, 30° apart) ─────────────────────
const PITCH_HUE: Record<string, number> = {
  C: 0, 'C#': 30, D: 60, 'D#': 90, E: 120,
  F: 150, 'F#': 180, G: 210, 'G#': 240, A: 270, 'A#': 300, B: 330,
};

function chordColor(chord: string, alpha = 1): string {
  const root = chord.replace(/maj|min/, '');
  const hue  = PITCH_HUE[root] ?? 0;
  const isMaj = chord.endsWith('maj');
  const sat  = isMaj ? 70 : 55;
  const lit  = isMaj ? 55 : 42;
  return `hsla(${hue},${sat}%,${lit}%,${alpha})`;
}

// ── Pretty label: "Amaj" → "A", "Emin" → "Em" ────────────────────────────
function fmtChord(chord: string): { root: string; quality: string } {
  const isMaj = chord.endsWith('maj');
  const root  = chord.replace(/maj|min/, '');
  return { root, quality: isMaj ? '' : 'm' };
}

// ── Roman numeral analysis ─────────────────────────────────────────────────
const MAJOR_DEGREES: Record<number, string> = {
  0: 'I', 2: 'ii', 4: 'iii', 5: 'IV', 7: 'V', 9: 'vi', 11: 'vii°',
};
const MINOR_DEGREES: Record<number, string> = {
  0: 'i', 2: 'ii°', 3: 'III', 5: 'iv', 7: 'v', 8: 'VI', 10: 'VII',
};

function romanNumeral(chord: string, keyRoot: string, keyScale: string): string {
  const chordRoot = chord.replace(/maj|min/, '');
  const isMajChord = chord.endsWith('maj');
  const ki = PITCH_CLASSES.indexOf(keyRoot);
  const ci = PITCH_CLASSES.indexOf(chordRoot);
  if (ki === -1 || ci === -1) return '';
  const interval = (ci - ki + 12) % 12;
  const degreeMap = keyScale === 'major' ? MAJOR_DEGREES : MINOR_DEGREES;
  const roman = degreeMap[interval];
  if (!roman) return '';
  // Adjust case: uppercase for major chords, lowercase for minor
  return isMajChord ? roman.toUpperCase() : roman.toLowerCase();
}

function formatTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

export default function ChordProgressionPanel({ chords, duration, songKey, scale }: Props) {
  const [hovered, setHovered] = useState<number | null>(null);

  if (!chords || chords.length === 0) {
    return (
      <div className="glass rounded-2xl p-5">
        <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold mb-1">
          Chord Progression
        </p>
        <p className="text-slate-500 text-sm mt-3">No chord data available.</p>
      </div>
    );
  }

  // Deduplicate consecutive same chords for the sequence display
  const sequence: string[] = [];
  for (const seg of chords) {
    if (sequence[sequence.length - 1] !== seg.chord) sequence.push(seg.chord);
  }

  // Unique chords sorted by total duration
  const durMap: Record<string, number> = {};
  for (const seg of chords) {
    durMap[seg.chord] = (durMap[seg.chord] ?? 0) + (seg.end - seg.start);
  }
  const uniqueChords = Object.entries(durMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const maxDur = uniqueChords[0]?.[1] ?? 1;

  const hoveredSeg = hovered !== null ? chords[hovered] : null;

  return (
    <div className="glass rounded-2xl p-5 space-y-5">
      <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
        Chord Progression
      </p>

      {/* ── Timeline ───────────────────────────────────────────────────── */}
      <div>
        <p className="text-[11px] text-slate-500 mb-2">Timeline</p>
        <div className="relative h-10 flex rounded-lg overflow-hidden border border-[#2a2a3a]">
          {chords.map((seg, i) => {
            const widthPct = ((seg.end - seg.start) / duration) * 100;
            const { root, quality } = fmtChord(seg.chord);
            return (
              <div
                key={i}
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
                className="relative flex items-center justify-center overflow-hidden transition-all duration-100 cursor-default"
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: chordColor(seg.chord, hovered === i ? 1 : 0.8),
                  flexShrink: 0,
                }}
              >
                {widthPct > 3.5 && (
                  <span className="text-[10px] font-bold text-white/90 select-none whitespace-nowrap px-0.5">
                    {root}{quality}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Tooltip */}
        <div className="h-7 flex items-center mt-1.5">
          {hoveredSeg ? (
            <p className="text-xs text-slate-300">
              <span
                className="inline-block w-2.5 h-2.5 rounded-sm mr-1.5 align-middle"
                style={{ backgroundColor: chordColor(hoveredSeg.chord) }}
              />
              <span className="font-bold text-white">
                {fmtChord(hoveredSeg.chord).root}{fmtChord(hoveredSeg.chord).quality}
              </span>
              {' '}· {formatTime(hoveredSeg.start)} – {formatTime(hoveredSeg.end)}
              {' '}· {Math.round(hoveredSeg.confidence * 100)}% confidence
            </p>
          ) : (
            <p className="text-[11px] text-slate-600">Hover a segment for details</p>
          )}
        </div>
      </div>

      {/* ── Chord sequence ─────────────────────────────────────────────── */}
      <div>
        <p className="text-[11px] text-slate-500 mb-2">Sequence</p>
        <div className="flex flex-wrap gap-1.5">
          {sequence.slice(0, 32).map((chord, i) => {
            const { root, quality } = fmtChord(chord);
            const roman = romanNumeral(chord, songKey, scale);
            return (
              <div
                key={i}
                className="flex flex-col items-center rounded-lg px-2.5 py-1.5 border border-[#2a2a3a]"
                style={{ backgroundColor: chordColor(chord, 0.18), borderColor: chordColor(chord, 0.4) }}
              >
                <span className="text-sm font-bold leading-none" style={{ color: chordColor(chord) }}>
                  {root}
                  <span className="text-xs">{quality}</span>
                </span>
                {roman && (
                  <span className="text-[9px] text-slate-500 font-mono mt-0.5 leading-none">
                    {roman}
                  </span>
                )}
              </div>
            );
          })}
          {sequence.length > 32 && (
            <div className="flex items-center px-2 text-xs text-slate-600">
              +{sequence.length - 32} more
            </div>
          )}
        </div>
      </div>

      {/* ── Most common chords ─────────────────────────────────────────── */}
      <div>
        <p className="text-[11px] text-slate-500 mb-3">Most Common Chords</p>
        <div className="space-y-2">
          {uniqueChords.map(([chord, dur]) => {
            const { root, quality } = fmtChord(chord);
            const roman = romanNumeral(chord, songKey, scale);
            const pct = (dur / maxDur) * 100;
            const totalPct = Math.round((dur / duration) * 100);
            return (
              <div key={chord} className="flex items-center gap-3">
                <div className="w-14 flex items-baseline gap-0.5 shrink-0">
                  <span className="text-sm font-bold text-white">{root}</span>
                  <span className="text-xs text-white">{quality}</span>
                  {roman && (
                    <span className="text-[10px] text-slate-500 font-mono ml-1">{roman}</span>
                  )}
                </div>
                <div className="flex-1 h-2 bg-[#1e1e2a] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, backgroundColor: chordColor(chord) }}
                  />
                </div>
                <span className="text-xs text-slate-500 tabular-nums w-8 text-right">
                  {totalPct}%
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

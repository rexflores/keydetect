import { useEffect, useRef, useState } from 'react';
import {
  ChevronUp, ChevronDown, ChevronsUpDown, RefreshCw,
  Plus, XCircle, FileAudio, ArrowLeft, X, Download,
} from 'lucide-react';
import type { FileJob, SortKey, SortDir } from '../types';
import type { AnalysisResult } from '../types';
import ResultsPanel from './ResultsPanel';
import UploadZone from './UploadZone';
import { cn, formatDb, scaleLabel } from '../lib/utils';

interface Props {
  jobs: FileJob[];
  onAddMore: (files: File[]) => void;
  onAddMoreUrl: (url: string) => void;
  onReset: () => void;
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ChevronsUpDown className="w-3 h-3 text-slate-600" />;
  return dir === 'asc'
    ? <ChevronUp className="w-3 h-3 text-indigo-400" />
    : <ChevronDown className="w-3 h-3 text-indigo-400" />;
}

function makeExportStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${y}${m}${day}_${hh}${mm}${ss}`;
}

function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function csvEscape(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

type ExportRow = {
  source_type: string;
  source_name: string;
  source_url: string;
  analyzed_filename: string;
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
  chord_segments: number;
  chord_sequence: string;
};

function downloadBlobFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function truncateText(s: string, max: number): string {
  if (s.length <= max) return s;
  return `${s.slice(0, Math.max(0, max - 1))}…`;
}

function buildExportCanvas(rows: ExportRow[]): HTMLCanvasElement {
  const columns: Array<{ key: keyof ExportRow; label: string; width: number; align?: 'left' | 'right' }> = [
    { key: 'source_type', label: 'Source', width: 86 },
    { key: 'source_name', label: 'Name', width: 240 },
    { key: 'analyzed_filename', label: 'Analyzed', width: 220 },
    { key: 'key', label: 'Key', width: 52 },
    { key: 'scale', label: 'Scale', width: 62 },
    { key: 'bpm', label: 'BPM', width: 64, align: 'right' },
    { key: 'camelot', label: 'Camelot', width: 74 },
    { key: 'duration_formatted', label: 'Duration', width: 88 },
    { key: 'loudness_dbfs', label: 'dBFS', width: 78, align: 'right' },
    { key: 'time_signature', label: 'Time', width: 64 },
    { key: 'source_url', label: 'YouTube URL', width: 360 },
  ];

  const margin = 28;
  const titleH = 52;
  const headerH = 30;
  const rowH = 26;
  const width = columns.reduce((s, c) => s + c.width, 0) + margin * 2;
  const height = margin * 2 + titleH + headerH + Math.max(1, rows.length) * rowH;
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.scale(scale, scale);

  ctx.fillStyle = '#0f0f13';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 18px Inter, Segoe UI, Arial, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('KeyDetect Analysis Export', margin, margin);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText(`Exported: ${new Date().toLocaleString()}  |  Total tracks: ${rows.length}`, margin, margin + 24);

  const tableTop = margin + titleH;
  ctx.fillStyle = '#171723';
  ctx.fillRect(margin, tableTop, width - margin * 2, headerH);

  let x = margin;
  ctx.textBaseline = 'middle';
  for (const col of columns) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 11px Inter, Segoe UI, Arial, sans-serif';
    ctx.fillText(col.label, x + 8, tableTop + headerH / 2);
    x += col.width;
  }

  rows.forEach((row, i) => {
    const y = tableTop + headerH + i * rowH;
    ctx.fillStyle = i % 2 === 0 ? '#12121a' : '#101017';
    ctx.fillRect(margin, y, width - margin * 2, rowH);

    let cx = margin;
    for (const col of columns) {
      const raw = row[col.key] == null ? '' : String(row[col.key]);
      const text = truncateText(raw, col.key === 'source_url' ? 70 : 28);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px Inter, Segoe UI, Arial, sans-serif';
      if (col.align === 'right') {
        ctx.textAlign = 'right';
        ctx.fillText(text, cx + col.width - 8, y + rowH / 2);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(text, cx + 8, y + rowH / 2);
      }
      cx += col.width;
    }
  });

  ctx.strokeStyle = '#2a2a3a';
  ctx.lineWidth = 1;
  ctx.strokeRect(margin + 0.5, tableTop + 0.5, width - margin * 2 - 1, headerH + Math.max(1, rows.length) * rowH - 1);

  return canvas;
}

export default function BatchResultsTable({ jobs, onAddMore, onAddMoreUrl, onReset }: Props) {
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [sortKey, setSortKey]   = useState<SortKey>('filename');
  const [sortDir, setSortDir]   = useState<SortDir>('asc');
  const [selected, setSelected] = useState<{ job: FileJob; result: AnalysisResult } | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  function handleAddFiles(files: File[]) {
    onAddMore(files);
    setShowModal(false);
  }

  function handleAddUrl(url: string) {
    onAddMoreUrl(url);
    setShowModal(false);
  }

  const doneJobs  = jobs.filter(j => j.status === 'done' && j.result);
  const errorJobs = jobs.filter(j => j.status === 'error');
  const totalDone = doneJobs.length;
  const totalErr  = errorJobs.length;

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  const sorted = [...doneJobs].sort((a, b) => {
    const ra = a.result!;
    const rb = b.result!;
    let va: string | number;
    let vb: string | number;

    switch (sortKey) {
      case 'key':      va = `${ra.key} ${ra.scale}`; vb = `${rb.key} ${rb.scale}`; break;
      case 'bpm':      va = ra.bpm;            vb = rb.bpm;            break;
      case 'duration_sec': va = ra.duration_sec; vb = rb.duration_sec; break;
      case 'loudness_dbfs': va = ra.loudness_dbfs; vb = rb.loudness_dbfs; break;
      default:         va = ra.filename.toLowerCase(); vb = rb.filename.toLowerCase(); break;
    }

    if (va < vb) return sortDir === 'asc' ? -1 : 1;
    if (va > vb) return sortDir === 'asc' ?  1 : -1;
    return 0;
  });

  const exportRows = sorted.map((job) => {
    const r = job.result!;
    const sequence = (r.chord_progression ?? [])
      .map((seg) => seg.chord)
      .filter((chord, i, arr) => i === 0 || chord !== arr[i - 1])
      .join(' > ');

    return {
      source_type: job.sourceUrl ? 'youtube' : 'file',
      source_name: job.displayName,
      source_url: job.sourceUrl ?? '',
      analyzed_filename: r.filename,
      key: r.key,
      scale: r.scale,
      camelot: r.camelot,
      key_confidence: r.key_confidence,
      bpm: r.bpm,
      bpm_confidence: r.bpm_confidence,
      duration_sec: r.duration_sec,
      duration_formatted: r.duration_formatted,
      time_signature: r.time_signature,
      loudness_rms: r.loudness_rms,
      loudness_dbfs: r.loudness_dbfs,
      spectral_centroid_hz: r.spectral_centroid_hz,
      spectral_rolloff_hz: r.spectral_rolloff_hz,
      zero_crossing_rate: r.zero_crossing_rate,
      sample_rate: r.sample_rate,
      channels: r.channels,
      chord_segments: r.chord_progression?.length ?? 0,
      chord_sequence: sequence,
    } as ExportRow;
  });

  useEffect(() => {
    if (!showExportMenu) return;

    function onClickOutside(e: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    }

    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [showExportMenu]);

  function exportCsv() {
    if (!exportRows.length) return;
    setShowExportMenu(false);
    const headers = Object.keys(exportRows[0]);
    const lines = [headers.join(',')];
    for (const row of exportRows) {
      lines.push(headers.map((h) => csvEscape(row[h as keyof typeof row])).join(','));
    }
    downloadTextFile(
      lines.join('\r\n'),
      `keydetect_analysis_${makeExportStamp()}.csv`,
      'text/csv;charset=utf-8',
    );
  }

  function exportJson() {
    if (!exportRows.length) return;
    setShowExportMenu(false);
    const payload = {
      exported_at: new Date().toISOString(),
      total: exportRows.length,
      items: exportRows,
    };
    downloadTextFile(
      JSON.stringify(payload, null, 2),
      `keydetect_analysis_${makeExportStamp()}.json`,
      'application/json;charset=utf-8',
    );
  }

  async function exportPdf() {
    if (!exportRows.length) return;
    setShowExportMenu(false);

    const canvas = buildExportCanvas(exportRows);
    const imageData = canvas.toDataURL('image/jpeg', 0.92);
    const { jsPDF } = await import('jspdf');

    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 24;
    const renderWidth = pageWidth - margin * 2;
    const renderHeight = (canvas.height / canvas.width) * renderWidth;
    const pageContentHeight = pageHeight - margin * 2;

    let offset = 0;
    doc.addImage(imageData, 'JPEG', margin, margin - offset, renderWidth, renderHeight);

    while (offset + pageContentHeight < renderHeight) {
      offset += pageContentHeight;
      doc.addPage();
      doc.addImage(imageData, 'JPEG', margin, margin - offset, renderWidth, renderHeight);
    }

    doc.save(`keydetect_analysis_${makeExportStamp()}.pdf`);
  }

  function exportJpg() {
    if (!exportRows.length) return;
    setShowExportMenu(false);

    const canvas = buildExportCanvas(exportRows);
    canvas.toBlob((blob) => {
      if (!blob) return;
      downloadBlobFile(blob, `keydetect_analysis_${makeExportStamp()}.jpg`);
    }, 'image/jpeg', 0.95);
  }

  // ── Detail drill-down view ─────────────────────────────────────────────────
  if (selected) {
    return (
      <div className="w-full max-w-4xl mx-auto space-y-4">
        <button
          onClick={() => setSelected(null)}
          className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to all results
        </button>
        <ResultsPanel
          result={selected.result}
          file={selected.job.file}
          onReset={() => setSelected(null)}
        />
      </div>
    );
  }

  // ── Summary header ─────────────────────────────────────────────────────────
  const cols: { key: SortKey; label: string; className: string }[] = [
    { key: 'filename',     label: 'File',      className: 'text-left' },
    { key: 'key',         label: 'Key',       className: 'text-left' },
    { key: 'bpm',         label: 'BPM',       className: 'text-right' },
    { key: 'duration_sec',label: 'Duration',  className: 'text-right' },
    { key: 'loudness_dbfs',label: 'Loudness', className: 'text-right' },
  ];

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6">
      {/* ── Add-more modal ──────────────────────────────────────────────── */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}
        >
          <div className="relative w-full max-w-2xl glass rounded-2xl p-6 shadow-2xl border border-[#2a2a3a]">
            <button
              onClick={() => setShowModal(false)}
              className="absolute top-4 right-4 w-7 h-7 flex items-center justify-center rounded-full bg-[#1e1e2a] hover:bg-[#2a2a3a] border border-[#2a2a3a] text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <h3 className="text-white font-semibold text-lg mb-5">Add more to analyse</h3>
            <UploadZone onFiles={handleAddFiles} onUrl={handleAddUrl} />
          </div>
        </div>
      )}

      {/* Header bar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold text-white">Batch Results</h2>
          <p className="text-slate-400 text-sm mt-1">
            <span className="text-green-400 font-semibold">{totalDone}</span> analysed
            {totalErr > 0 && (
              <> · <span className="text-red-400 font-semibold">{totalErr}</span> failed</>
            )}
            {' '}· Click a row to see full details
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-semibold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add more
          </button>
          <div ref={exportMenuRef} className="relative">
            <button
              onClick={() => exportRows.length > 0 && setShowExportMenu(v => !v)}
              disabled={exportRows.length === 0}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1e1e2a] hover:bg-[#2a2a3a] text-slate-300 text-sm font-medium transition-colors border border-[#2a2a3a] hover:border-emerald-500/40 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              Export
              <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', showExportMenu && 'rotate-180')} />
            </button>

            {showExportMenu && (
              <div className="absolute right-0 mt-2 w-44 rounded-xl border border-[#2a2a3a] bg-[#12121a] shadow-2xl z-20 p-1">
                <button
                  onClick={exportCsv}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm text-slate-200 hover:bg-[#1e1e2a]"
                >
                  Export CSV
                </button>
                <button
                  onClick={exportJson}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm text-slate-200 hover:bg-[#1e1e2a]"
                >
                  Export JSON
                </button>
                <button
                  onClick={exportPdf}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm text-slate-200 hover:bg-[#1e1e2a]"
                >
                  Export PDF
                </button>
                <button
                  onClick={exportJpg}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm text-slate-200 hover:bg-[#1e1e2a]"
                >
                  Export JPG
                </button>
              </div>
            )}
          </div>
          <button
            onClick={onReset}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1e1e2a] hover:bg-[#2a2a3a] text-slate-300 text-sm font-medium transition-colors border border-[#2a2a3a] hover:border-indigo-500/40"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Start over
          </button>
        </div>
      </div>

      {/* Sortable table */}
      <div className="glass rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#2a2a3a]">
                {cols.map(col => (
                  <th
                    key={col.key}
                    onClick={() => toggleSort(col.key)}
                    className={cn(
                      'px-4 py-3 font-semibold text-xs uppercase tracking-wider text-slate-500 cursor-pointer',
                      'hover:text-slate-300 transition-colors select-none',
                      col.className,
                    )}
                  >
                    <span className="inline-flex items-center gap-1">
                      {col.label}
                      <SortIcon active={sortKey === col.key} dir={sortDir} />
                    </span>
                  </th>
                ))}
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Camelot
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((job) => {
                const r = job.result!;
                return (
                  <tr
                    key={job.id}
                    onClick={() => setSelected({ job, result: r })}
                    className="border-b border-[#2a2a3a] last:border-0 hover:bg-indigo-500/5 cursor-pointer transition-colors group"
                  >
                    {/* Filename */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 max-w-xs">
                        <FileAudio className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="text-white font-medium truncate group-hover:text-indigo-300 transition-colors">
                          {r.filename}
                        </span>
                      </div>
                    </td>

                    {/* Key + scale */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-indigo-300">{r.key}</span>
                        <span className="text-slate-400 text-xs">{scaleLabel(r.scale)}</span>
                      </div>
                    </td>

                    {/* BPM */}
                    <td className="px-4 py-3 text-right">
                      <span className="text-white font-semibold">{r.bpm}</span>
                      <span className="text-slate-500 text-xs ml-1">BPM</span>
                    </td>

                    {/* Duration */}
                    <td className="px-4 py-3 text-right text-slate-300 font-mono tabular-nums">
                      {r.duration_formatted}
                    </td>

                    {/* Loudness */}
                    <td className="px-4 py-3 text-right text-slate-400 font-mono tabular-nums text-xs">
                      {formatDb(r.loudness_dbfs)}
                    </td>

                    {/* Camelot */}
                    <td className="px-4 py-3 text-right">
                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-semibold">
                        {r.camelot}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Failed files */}
      {errorJobs.length > 0 && (
        <div className="glass rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2a2a3a]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-red-400">
              Failed Files ({errorJobs.length})
            </h3>
          </div>
          <div className="divide-y divide-[#2a2a3a]">
            {errorJobs.map(job => (
              <div key={job.id} className="px-4 py-3 flex items-start gap-3">
                <XCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm text-white font-medium">{job.displayName}</p>
                  <p className="text-xs text-red-300 mt-0.5">{job.error ?? 'Unknown error'}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stats footer */}
      {doneJobs.length > 1 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(() => {
            const results = doneJobs.map(j => j.result!);
            const avgBpm = results.reduce((s, r) => s + r.bpm, 0) / results.length;
            const keyCounts: Record<string, number> = {};
            results.forEach(r => {
              const k = `${r.key} ${r.scale}`;
              keyCounts[k] = (keyCounts[k] ?? 0) + 1;
            });
            const mostCommonKey = Object.entries(keyCounts).sort((a, b) => b[1] - a[1])[0];
            const totalDurationSec = results.reduce((s, r) => s + r.duration_sec, 0);
            const mm = Math.floor(totalDurationSec / 60);
            const ss = Math.floor(totalDurationSec % 60);

            return [
              { label: 'Avg BPM', value: avgBpm.toFixed(1) },
              { label: 'Most Common Key', value: mostCommonKey[0] },
              { label: 'Total Duration', value: `${mm}:${ss.toString().padStart(2, '0')}` },
              { label: 'Files Analysed', value: String(results.length) },
            ].map(({ label, value }) => (
              <div key={label} className="glass rounded-xl p-4 text-center">
                <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider">{label}</p>
                <p className="text-lg font-bold text-white mt-1">{value}</p>
              </div>
            ));
          })()}
        </div>
      )}
    </div>
  );
}

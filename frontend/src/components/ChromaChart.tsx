import { PITCH_CLASSES } from '../lib/utils';

interface Props {
  vector: number[];
  detectedKey: string;
}

export default function ChromaChart({ vector, detectedKey }: Props) {
  const max = Math.max(...vector, 0.001);

  return (
    <div className="w-full">
      <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-4">
        Chroma Energy
      </h3>
      <div className="flex items-end gap-1.5 h-24">
        {PITCH_CLASSES.map((note, i) => {
          const height = Math.max((vector[i] / max) * 100, 4);
          const isKey = note === detectedKey;
          return (
            <div key={note} className="flex-1 flex flex-col items-center gap-1">
              <div
                className="bar-grow w-full rounded-t-sm"
                style={{
                  height: `${height}%`,
                  background: isKey
                    ? 'linear-gradient(to top, #6366f1, #a78bfa)'
                    : 'linear-gradient(to top, #2a2a3a, #3a3a50)',
                  animationDelay: `${i * 30}ms`,
                  boxShadow: isKey ? '0 0 8px rgba(99,102,241,0.5)' : 'none',
                }}
              />
              <span
                className={`text-[9px] font-medium ${isKey ? 'text-indigo-400' : 'text-slate-600'}`}
              >
                {note}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

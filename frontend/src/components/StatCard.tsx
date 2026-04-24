import type { ReactNode } from 'react';
import { cn } from '../lib/utils';

interface Props {
  label: string;
  value: string | number;
  sub?: string;
  icon?: ReactNode;
  accent?: boolean;
  className?: string;
  confidence?: number;
}

export default function StatCard({ label, value, sub, icon, accent, className, confidence }: Props) {
  return (
    <div
      className={cn(
        'glass rounded-2xl p-5 flex flex-col gap-2 transition-all duration-200 hover:border-indigo-500/30',
        accent && 'border-indigo-500/40 bg-indigo-500/5',
        className,
      )}
    >
      <div className="flex items-center gap-2">
        {icon && <span className="text-indigo-400">{icon}</span>}
        <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">{label}</span>
      </div>

      <p className={cn('text-2xl font-bold', accent ? 'gradient-text' : 'text-white')}>{value}</p>

      {sub && <p className="text-xs text-slate-500">{sub}</p>}

      {confidence !== undefined && (
        <div className="mt-1">
          <div className="flex justify-between text-[10px] text-slate-600 mb-1">
            <span>Confidence</span>
            <span>{Math.round(confidence * 100)}%</span>
          </div>
          <div className="h-1 bg-[#1e1e2a] rounded-full overflow-hidden">
            <div
              className="h-full bg-linear-to-r from-indigo-500 to-purple-500 rounded-full"
              style={{ width: `${confidence * 100}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

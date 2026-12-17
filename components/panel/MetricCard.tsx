import type { ReactNode } from 'react';

type MetricCardProps = {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
};

export default function MetricCard({ label, value, hint }: MetricCardProps) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-white/10 bg-dark-100/70 p-4">
      <p className="text-xs font-medium tracking-wide text-light-200 uppercase">{label}</p>
      <p className="font-schibsted-grotesk text-2xl font-bold text-light-100">{value}</p>
      {hint && <p className="text-xs text-light-200">{hint}</p>}
    </div>
  );
}

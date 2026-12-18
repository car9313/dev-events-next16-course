type OccupancyBarProps = {
  percent: number | null;
  label: string;
};

export default function OccupancyBar({ percent, label }: OccupancyBarProps) {
  if (percent === null) {
    return <p className="text-xs text-light-200">Sin límite de cupo</p>;
  }

  return (
    <div className="flex flex-col gap-1">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-dark-200"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-xs text-light-200">{percent}% de ocupación</p>
    </div>
  );
}

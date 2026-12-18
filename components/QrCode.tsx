import { buildQrGraphic } from '@/lib/checkin/qr';

type QrCodeProps = {
  value: string;
  label: string;
  className?: string;
};

/** QR en SVG server-compatible: fondo blanco para escanear sobre tema oscuro. */
export default function QrCode({ value, label, className = 'size-48' }: QrCodeProps) {
  const { size, path } = buildQrGraphic(value);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#030708" />
    </svg>
  );
}

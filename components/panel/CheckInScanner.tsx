'use client';

import { AlertCircle, Camera, CheckCircle2, Loader2 } from 'lucide-react';
import type { FormEvent } from 'react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { checkInByEmail, checkInByToken } from '@/lib/actions/checkin.actions';
import type { CheckInResult } from '@/lib/actions/checkin.actions';
import { formatEventTime } from '@/lib/datetime';

type CheckInScannerProps = {
  eventId: string;
};

type DetectedBarcode = { rawValue: string };
type BarcodeDetectorInstance = { detect(source: HTMLVideoElement): Promise<DetectedBarcode[]> };
type BarcodeDetectorConstructor = new (options?: {
  formats?: string[];
}) => BarcodeDetectorInstance;

type Feedback = {
  tone: 'success' | 'already' | 'error';
  title: string;
  detail?: string;
};

type SupportState = 'checking' | 'ready' | 'unsupported';
type CameraState = 'idle' | 'starting' | 'scanning' | 'error';

const SCAN_INTERVAL_MS = 250;
const SAME_CODE_COOLDOWN_MS = 3000;

function getBarcodeDetectorConstructor(): BarcodeDetectorConstructor | null {
  if (typeof window === 'undefined') return null;
  const candidate = (
    window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
  ).BarcodeDetector;
  return typeof candidate === 'function' ? candidate : null;
}

function subscribeCameraSupport(): () => void {
  return () => {};
}

function getClientCameraSupport(): SupportState {
  if (typeof window === 'undefined') return 'checking';
  const supported =
    Boolean(getBarcodeDetectorConstructor()) &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function';
  return supported ? 'ready' : 'unsupported';
}

export default function CheckInScanner({ eventId }: CheckInScannerProps) {
  const support = useSyncExternalStore(
    subscribeCameraSupport,
    getClientCameraSupport,
    () => 'checking' as SupportState,
  );
  const [cameraState, setCameraState] = useState<CameraState>('idle');
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pending, setPending] = useState(false);
  const [email, setEmail] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<BarcodeDetectorInstance | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const lastScanRef = useRef<{ value: string; at: number } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeRef.current = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  function showResult(result: CheckInResult) {
    if (result.ok) {
      const name = result.checkIn.attendeeName || result.checkIn.attendeeEmail;
      const time = `${formatEventTime(new Date(result.checkIn.checkedInAt))} UTC`;
      if (result.alreadyCheckedIn) {
        setFeedback({
          tone: 'already',
          title: `Ya tenía check-in: ${name}`,
          detail: `${result.checkIn.attendeeEmail} · registrado a las ${time}. No se duplicó.`,
        });
      } else {
        setFeedback({
          tone: 'success',
          title: `Check-in registrado: ${name}`,
          detail: `${result.checkIn.attendeeEmail} · ${time}`,
        });
      }
      return;
    }
    setFeedback({ tone: 'error', title: result.message });
  }

  async function processCode(rawValue: string) {
    const code = rawValue.trim();
    if (!code || busyRef.current) return;
    const now = Date.now();
    const last = lastScanRef.current;
    if (last && last.value === code && now - last.at < SAME_CODE_COOLDOWN_MS) return;

    busyRef.current = true;
    lastScanRef.current = { value: code, at: now };
    setPending(true);
    try {
      const result = await checkInByToken(eventId, code);
      if (mountedRef.current) showResult(result);
    } catch {
      if (mountedRef.current) {
        setFeedback({
          tone: 'error',
          title: 'No se pudo conectar con el servidor. Probá de nuevo.',
        });
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setPending(false);
    }
  }

  function clearLoop() {
    activeRef.current = false;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function stopTracks() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    detectorRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  function stopCamera() {
    clearLoop();
    stopTracks();
    if (mountedRef.current) setCameraState('idle');
  }

  async function startCamera() {
    const Detector = getBarcodeDetectorConstructor();
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      return;
    }

    clearLoop();
    stopTracks();
    lastScanRef.current = null;
    setCameraMessage(null);
    setCameraState('starting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      detectorRef.current = new Detector({ formats: ['qr_code'] });
      activeRef.current = true;
      if (mountedRef.current) setCameraState('scanning');

      const loop = async () => {
        if (!activeRef.current) return;
        const video = videoRef.current;
        const detector = detectorRef.current;
        if (video && detector && video.readyState >= 2) {
          try {
            const found = await detector.detect(video);
            const raw = found[0]?.rawValue;
            if (raw) void processCode(raw);
          } catch {
            // frame no listo o detector ocupado: se reintenta en el próximo tick
          }
        }
        if (activeRef.current) {
          timerRef.current = window.setTimeout(() => {
            void loop();
          }, SCAN_INTERVAL_MS);
        }
      };
      void loop();
    } catch (error) {
      stopTracks();
      activeRef.current = false;
      if (!mountedRef.current) return;
      setCameraState('error');
      const name = error instanceof DOMException ? error.name : '';
      setCameraMessage(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'No se dio permiso para usar la cámara. Usá la entrada manual por email.'
          : name === 'NotFoundError'
            ? 'No se encontró una cámara disponible. Usá la entrada manual por email.'
            : 'No se pudo abrir la cámara. Usá la entrada manual por email.',
      );
    }
  }

  async function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;

    busyRef.current = true;
    setPending(true);
    try {
      const result = await checkInByEmail(eventId, email);
      if (!mountedRef.current) return;
      showResult(result);
      if (result.ok) setEmail('');
    } catch {
      if (mountedRef.current) {
        setFeedback({
          tone: 'error',
          title: 'No se pudo conectar con el servidor. Probá de nuevo.',
        });
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setPending(false);
    }
  }

  const feedbackTone =
    feedback?.tone === 'error'
      ? 'border-red-400/40 bg-red-400/10 text-red-200'
      : feedback?.tone === 'already'
        ? 'border-blue/40 bg-blue/10 text-light-100'
        : 'border-primary/40 bg-primary/10 text-light-100';

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-white/10 bg-dark-100/70 p-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-schibsted-grotesk text-xl font-semibold">Registrar llegada</h2>
        <p className="text-sm text-light-200">
          Escaneá el QR del asistente o usá el email como respaldo.
        </p>
      </div>

      {support === 'checking' && (
        <p className="text-sm text-light-200" role="status">
          Comprobando cámara…
        </p>
      )}

      {support === 'unsupported' && (
        <p className="flex items-start gap-2 rounded-lg border border-white/10 bg-dark-200/60 p-3 text-sm text-light-200">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Este navegador no permite escanear QR con la cámara (se necesita Chrome/Edge con
          `BarcodeDetector` y cámara en localhost o HTTPS). Usá la entrada manual por email.
        </p>
      )}

      {support === 'ready' && (
        <div className="flex flex-col gap-3">
          <div className="relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-black">
            <video
              ref={videoRef}
              muted
              playsInline
              aria-label="Vista de la cámara para escanear el QR"
              className={`size-full object-cover ${cameraState === 'scanning' ? '' : 'opacity-0'}`}
            />
            {cameraState !== 'scanning' && (
              <div className="absolute inset-0 flex items-center justify-center bg-dark-200/40 p-4 text-center text-xs text-light-200">
                {cameraState === 'starting'
                  ? 'Abriendo cámara…'
                  : cameraState === 'error'
                    ? 'Cámara no disponible'
                    : 'Activá la cámara para escanear el QR'}
              </div>
            )}
          </div>

          {cameraState === 'scanning' ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100"
            >
              Detener cámara
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startCamera()}
              disabled={cameraState === 'starting'}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 text-base font-semibold text-black transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {cameraState === 'starting' ? (
                <Loader2
                  aria-hidden="true"
                  className="size-5 animate-spin motion-reduce:animate-none"
                />
              ) : (
                <Camera aria-hidden="true" className="size-5" />
              )}
              {cameraState === 'starting'
                ? 'Abriendo cámara…'
                : cameraState === 'error'
                  ? 'Reintentar cámara'
                  : 'Activar cámara'}
            </button>
          )}

          {cameraMessage && (
            <p role="alert" className="text-sm text-red-400">
              {cameraMessage}
            </p>
          )}
        </div>
      )}

      <div className="border-t border-white/10 pt-4">
        <form onSubmit={(event) => void handleManualSubmit(event)} className="flex flex-col gap-2">
          <label htmlFor="checkin-email" className="text-sm font-medium text-light-100">
            Entrada manual · Email del asistente
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="checkin-email"
              type="email"
              required
              autoComplete="off"
              placeholder="asistente@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-11 w-full rounded-lg border border-white/10 bg-dark-200/70 px-4 text-base text-light-100 placeholder:text-light-200/50 transition outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100"
            />
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-primary/60 bg-primary/10 px-4 text-sm font-semibold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending && (
                <Loader2
                  aria-hidden="true"
                  className="size-4 animate-spin motion-reduce:animate-none"
                />
              )}
              Registrar llegada
            </button>
          </div>
        </form>
      </div>

      <div aria-live="polite">
        {feedback && (
          <div
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`flex items-start gap-2 rounded-lg border p-3 ${feedbackTone}`}
          >
            {feedback.tone === 'error' ? (
              <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            )}
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-medium">{feedback.title}</p>
              {feedback.detail && <p className="text-xs opacity-90">{feedback.detail}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

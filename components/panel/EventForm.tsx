'use client';

import { Loader2 } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useActionState } from 'react';

import ErrorSummary from '@/components/forms/ErrorSummary';
import {
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  textareaClass,
} from '@/components/forms/field-styles';
import {
  createEventAction,
  updateEventAction,
  type EventField,
  type EventFormState,
  type EventWithDetails,
} from '@/lib/actions/event.actions';
import { formatEventDateInput, formatEventTimeInput } from '@/lib/datetime';

const initialState: EventFormState = { ok: false };

const FIELD_LABELS: Partial<Record<EventField, string>> = {
  title: 'Título',
  description: 'Descripción',
  overview: 'Resumen',
  date: 'Fecha',
  time: 'Hora de inicio',
  endTime: 'Hora de fin',
  venue: 'Lugar',
  location: 'Ubicación',
  mode: 'Modalidad',
  audience: 'Audiencia',
  capacity: 'Cupo',
  tags: 'Tags',
  agenda: 'Agenda',
  image: 'Imagen',
  slug: 'Slug',
};

const primaryButtonClass =
  'inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-5 text-base font-semibold text-black transition-colors duration-200 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100 disabled:cursor-not-allowed disabled:opacity-60';
const secondaryLinkClass =
  'inline-flex h-11 items-center justify-center rounded-lg border border-white/10 px-5 text-sm text-light-100 transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';
const fileInputClass =
  'block w-full text-sm text-light-200 file:mr-4 file:cursor-pointer file:rounded-lg file:border-0 file:bg-dark-200 file:px-4 file:py-2 file:text-sm file:font-medium file:text-light-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-dark-100';

type EventFormProps =
  | { mode: 'create'; event?: undefined }
  | { mode: 'edit'; event: EventWithDetails };

function FieldError({ field, message }: { field: EventField; message?: string }) {
  if (!message) return null;
  return (
    <p id={`${field}-error`} className={fieldErrorClass}>
      {message}
    </p>
  );
}

export default function EventForm(props: EventFormProps) {
  const { mode } = props;
  const event = props.mode === 'edit' ? props.event : undefined;
  const [state, formAction, isPending] = useActionState(
    mode === 'create' ? createEventAction : updateEventAction,
    initialState,
  );

  const errorOf = (field: EventField) => state.fieldErrors?.[field];
  const ariaProps = (field: EventField, hintId?: string) => ({
    'aria-invalid': errorOf(field) ? true : undefined,
    'aria-describedby':
      [hintId, errorOf(field) ? `${field}-error` : undefined].filter(Boolean).join(' ') || undefined,
  });

  const isCreate = mode === 'create';

  return (
    <form action={formAction} aria-busy={isPending} className="flex flex-col gap-5">
      {event && <input type="hidden" name="eventId" value={event.id} />}

      <ErrorSummary state={state} labels={FIELD_LABELS} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="title" className={labelClass}>
          Título *
        </label>
        <input
          id="title"
          name="title"
          type="text"
          required
          defaultValue={event?.title}
          placeholder="Nombre del evento"
          aria-describedby={ariaProps('title')['aria-describedby']}
          aria-invalid={ariaProps('title')['aria-invalid']}
          className={inputClass}
        />
        <FieldError field="title" message={errorOf('title')} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="description" className={labelClass}>
          Descripción *
        </label>
        <textarea
          id="description"
          name="description"
          required
          rows={3}
          defaultValue={event?.description}
          placeholder="De qué se trata el evento"
          aria-describedby={ariaProps('description')['aria-describedby']}
          aria-invalid={ariaProps('description')['aria-invalid']}
          className={textareaClass}
        />
        <FieldError field="description" message={errorOf('description')} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="overview" className={labelClass}>
          Resumen
        </label>
        <textarea
          id="overview"
          name="overview"
          rows={3}
          defaultValue={event?.overview}
          placeholder="Detalle más extenso (opcional)"
          {...ariaProps('overview', 'overview-hint')}
          className={textareaClass}
        />
        <p id="overview-hint" className={hintClass}>
          Si lo dejás vacío se usa la descripción.
        </p>
        <FieldError field="overview" message={errorOf('overview')} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="date" className={labelClass}>
            Fecha *
          </label>
          <input
            id="date"
            name="date"
            type="date"
            required
            defaultValue={formatEventDateInput(event?.startsAt)}
            aria-invalid={ariaProps('date')['aria-invalid']}
            aria-describedby={ariaProps('date')['aria-describedby']}
            className={`${inputClass} [color-scheme:dark]`}
          />
          <FieldError field="date" message={errorOf('date')} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="time" className={labelClass}>
            Hora de inicio
          </label>
          <input
            id="time"
            name="time"
            type="time"
            defaultValue={formatEventTimeInput(event?.startsAt)}
            aria-invalid={ariaProps('time')['aria-invalid']}
            aria-describedby={ariaProps('time')['aria-describedby']}
            className={`${inputClass} [color-scheme:dark]`}
          />
          <FieldError field="time" message={errorOf('time')} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="endTime" className={labelClass}>
            Hora de fin
          </label>
          <input
            id="endTime"
            name="endTime"
            type="time"
            defaultValue={formatEventTimeInput(event?.endsAt)}
            aria-invalid={ariaProps('endTime')['aria-invalid']}
            aria-describedby={ariaProps('endTime')['aria-describedby']}
            className={`${inputClass} [color-scheme:dark]`}
          />
          <FieldError field="endTime" message={errorOf('endTime')} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="venue" className={labelClass}>
            Lugar
          </label>
          <input
            id="venue"
            name="venue"
            type="text"
            defaultValue={event?.venue}
            placeholder="Ej.: Auditorio Principal"
            aria-invalid={ariaProps('venue')['aria-invalid']}
            aria-describedby={ariaProps('venue')['aria-describedby']}
            className={inputClass}
          />
          <FieldError field="venue" message={errorOf('venue')} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="location" className={labelClass}>
            Ubicación
          </label>
          <input
            id="location"
            name="location"
            type="text"
            defaultValue={event?.location}
            placeholder="Ciudad, País"
            aria-invalid={ariaProps('location')['aria-invalid']}
            aria-describedby={ariaProps('location')['aria-describedby']}
            className={inputClass}
          />
          <FieldError field="location" message={errorOf('location')} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="mode" className={labelClass}>
            Modalidad
          </label>
          <input
            id="mode"
            name="mode"
            type="text"
            defaultValue={event?.mode}
            placeholder="Presencial, Híbrido u Online"
            aria-invalid={ariaProps('mode')['aria-invalid']}
            aria-describedby={ariaProps('mode')['aria-describedby']}
            className={inputClass}
          />
          <FieldError field="mode" message={errorOf('mode')} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="audience" className={labelClass}>
            Audiencia
          </label>
          <input
            id="audience"
            name="audience"
            type="text"
            defaultValue={event?.audience}
            placeholder="Desarrolladores, estudiantes…"
            aria-invalid={ariaProps('audience')['aria-invalid']}
            aria-describedby={ariaProps('audience')['aria-describedby']}
            className={inputClass}
          />
          <FieldError field="audience" message={errorOf('audience')} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="capacity" className={labelClass}>
            Cupo
          </label>
          <input
            id="capacity"
            name="capacity"
            type="number"
            min={1}
            step={1}
            defaultValue={event?.capacity ?? ''}
            placeholder="Sin límite"
            {...ariaProps('capacity', 'capacity-hint')}
            className={inputClass}
          />
          <p id="capacity-hint" className={hintClass}>
            Dejalo vacío si no tiene cupo máximo.
          </p>
          <FieldError field="capacity" message={errorOf('capacity')} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="tags" className={labelClass}>
            Tags
          </label>
          <input
            id="tags"
            name="tags"
            type="text"
            defaultValue={event?.tags.join(', ')}
            placeholder="react, frontend, conference"
            {...ariaProps('tags', 'tags-hint')}
            className={inputClass}
          />
          <p id="tags-hint" className={hintClass}>
            Separados por coma.
          </p>
          <FieldError field="tags" message={errorOf('tags')} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="agenda" className={labelClass}>
          Agenda
        </label>
        <textarea
          id="agenda"
          name="agenda"
          rows={4}
          defaultValue={event?.agenda.join('\n')}
          placeholder={'09:00 — Apertura\n11:00 — Charla principal'}
          {...ariaProps('agenda', 'agenda-hint')}
          className={textareaClass}
        />
        <p id="agenda-hint" className={hintClass}>
          Un ítem por línea.
        </p>
        <FieldError field="agenda" message={errorOf('agenda')} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="slug" className={labelClass}>
          Slug (URL)
        </label>
        <input
          id="slug"
          name="slug"
          type="text"
          defaultValue={event?.slug ?? ''}
          placeholder="se-genera-desde-el-titulo"
          {...ariaProps('slug', 'slug-hint')}
          className={inputClass}
        />
        <p id="slug-hint" className={hintClass}>
          {isCreate
            ? 'Opcional. Si lo dejás vacío se genera desde el título.'
            : 'Opcional. Cambialo solo si querés otra URL.'}
        </p>
        <FieldError field="slug" message={errorOf('slug')} />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="image" className={labelClass}>
          Imagen {isCreate ? '*' : '(opcional)'}
        </label>
        {event && (
          <div className="flex items-center gap-3">
            <Image
              src={event.imageUrl}
              alt="Imagen actual del evento"
              width={128}
              height={72}
              className="h-16 w-28 rounded-lg border border-white/10 object-cover"
            />
            <span className={hintClass}>Imagen actual</span>
          </div>
        )}
        <input
          id="image"
          name="image"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required={isCreate}
          {...ariaProps('image', 'image-hint')}
          className={fileInputClass}
        />
        <p id="image-hint" className={hintClass}>
          JPG, PNG o WebP. Máximo 5 MB.
          {!isCreate && ' Dejá el campo vacío para conservar la imagen actual.'}
        </p>
        <FieldError field="image" message={errorOf('image')} />
      </div>

      <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link href="/panel" className={secondaryLinkClass}>
          Cancelar
        </Link>
        <button type="submit" disabled={isPending} className={primaryButtonClass}>
          {isPending && (
            <Loader2
              aria-hidden="true"
              className="size-5 animate-spin motion-reduce:animate-none"
            />
          )}
          {isPending ? (isCreate ? 'Creando evento…' : 'Guardando…') : isCreate ? 'Crear evento' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  );
}

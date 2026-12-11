# 00 — Producto

> **Fecha:** 2026-12-11 · **Estado:** propuesta, pendiente de aprobación antes de escribir código.

---

## 1. El problema

Organizar un evento de developers hoy se resuelve con un formulario de Google, una planilla, un grupo
de WhatsApp y una planilla aparte para el día del evento. El organizador descubre cuánta gente vino
**después**, cuando ya no sirve de nada, y no puede cruzar "quién reservó" con "quién apareció".

Del lado del asistente, descubrir qué eventos hay y reservar plaza suele terminar en un link a un
formulario que no confirma nada.

## 2. Para quién

| Persona | Quién es | Qué necesita |
| --- | --- | --- |
| **Asistente** | Developer que busca qué hacer el fin de semana | Ver eventos con fecha, lugar y agenda reales; reservar en menos de dos minutos; saber que su plaza está confirmada |
| **Organizador** | Quien corre el meetup o la conferencia | Publicar el evento sin depender de nadie; ver reservas; controlar cupo; registrar quién llegó el día del evento |
| **Admin** | Dueño de la plataforma | Gestionar usuarios y roles; ver métricas globales |

## 3. Propuesta de valor

Una sola herramienta que ata las tres puntas del ciclo de un evento: **publicar → reservar → saber
quién vino**. La pieza que casi nadie tiene es la última: check-in por QR el día del evento y un
tablero de asistencia que se actualiza en vivo.

## 4. Alcance

- Explorar y filtrar eventos; detalle con agenda, tags, ubicación y organizador.
- Reserva con email, control de cupo y sin duplicados por evento.
- Autenticación con roles `attendee`, `organizer`, `admin`.
- Panel del organizador: CRUD de sus propios eventos, subida de imagen validada.
- Check-in por QR con tablero de asistencia en vivo.
- Export CSV de reservas y asistencia.

## 5. No-alcance (explícito)

Decidido para no inflar el proyecto:

- **Pagos.** Gratis o con link externo; no se procesa dinero.
- **Multi-tenant.** No hay organizaciones ni equipos; un organizador es un usuario.
- **Emails transaccionales.** La confirmación se ve en pantalla; no hay proveedor de correo.
- **App móvil.** El escaneo de QR es web, responsive.
- **i18n.** Español; no se parametriza idioma.

## 6. Historias de usuario y criterios de aceptación

**HU-1 · Explorar.** Como asistente quiero ver los próximos eventos con imagen, fecha y lugar.
- La home lista los eventos ordenados por fecha de inicio ascendente.
- Si no hay eventos, se ve un estado vacío explícito, no una sección en blanco.

**HU-2 · Reservar.** Como asistente quiero reservar mi plaza con mi email.
- Un email solo puede reservar una vez el mismo evento (constraint único, no solo validación de UI).
- Si el evento alcanzó su cupo, la reserva se rechaza con un mensaje claro.
- La reserva confirmada es visible en la pantalla de detalle.

**HU-3 · Publicar.** Como organizador quiero crear un evento mío.
- Sin sesión con rol `organizer` o `admin`, la operación se rechaza en el servidor.
- Un organizador no puede editar ni borrar eventos de otro organizador.
- La imagen se acepta solo si es `image/*` y no supera el tamaño máximo configurado; el resto se
  rechaza **antes** de subirla al CDN.

**HU-4 · Check-in.** Como organizador quiero registrar la llegada de un asistente.
- Cada reserva tiene un código único; escanearlo marca la asistencia una sola vez
  (idempotente: el segundo escaneo no duplica ni rompe).
- El tablero muestra reservados, presentes y ausentes sin recargar la página.

## 7. Métricas de éxito

El producto se mide contra su propia demo:

1. Un visitante reserva una plaza en **menos de 2 minutos** desde que abre la home.
2. Un organizador registra un check-in en **menos de 5 segundos** desde que escanea.
3. El tablero de asistencia refleja un check-in en **menos de 2 segundos**.

## 8. Estado actual (punto de partida)

Lo que ya existe y se conserva:

- Home con grilla de eventos, detalle por slug, agenda, tags y tarjeta de reserva (`components/`).
- Modelos `Event` y `Booking` con validaciones cuidadas (email RFC 5322, existencia del evento antes
  de reservar).
- Subida de imagen a ImageKit (`lib/imagekit-upload.ts`).
- Descarga de fuentes vía proxy corporativo (`scripts/fetch-google-font.sh`) y `next/font/local`.

Lo que falta y justifica el plan:

- Base de datos con integridad real y migraciones (hoy MongoDB sin migraciones).
- Autenticación, roles y cualquier tipo de autorización.
- Reservas: hoy el modelo permite duplicados y no conoce el cupo.
- Tests, CI y typecheck en el gate.
- El `POST /api/events` es anónimo y sube cualquier archivo a ImageKit.

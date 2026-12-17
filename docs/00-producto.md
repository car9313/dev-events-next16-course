# 00 — Producto

> **Fecha:** 2026-12-11 · **Estado:** aprobado. Es la fuente de alcance, criterios de aceptación y no-alcance.

---

## 1. El problema

Organizar un evento de developers hoy se resuelve con cuatro herramientas que no se hablan entre sí: un
formulario de Google para inscribirse, una planilla para llevar la cuenta, un grupo de WhatsApp para
avisar y **otra planilla distinta** para el día del evento. Cada una vive en un lado, y nadie las cruza.

El costo aparece en tres momentos concretos:

1. **Al publicar.** El organizador arma el formulario a mano, lo comparte por donde puede y no tiene
   control del cupo: se entera de que se llenó cuando ya se llenó.
2. **Al reservar.** El asistente descubre qué eventos hay de casualidad, y cuando se inscribe recibe un
   "gracias" que no confirma nada. No sabe si tiene plaza ni cuánta gente va.
3. **El día del evento.** Se toma asistencia en una planilla aparte, con lo que "quién reservó" y
   "quién apareció" quedan en dos lugares que nunca se comparan. El organizador descubre cuánta gente
   vino **después**, cuando ya no sirve de nada: no puede ajustar el catering, ni el tamaño de la sala,
   ni avisar a quien quedó afuera de que se liberó un lugar.

Ese último punto es el agujero real. La mayoría de las herramientas resuelve publicar y reservar; casi
ninguna cierra el ciclo, porque registrar la llegada exige una herramienta más y alguien que la opere el
día del evento.

La propuesta de DevEvents es atar las tres puntas en un solo lugar: **publicar → reservar → saber quién
vino**, con el check-in por QR y el tablero de asistencia en vivo como la pieza que no se consigue en
otro lado.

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
- Panel de administración (F2.5): solicitudes de rol, gestión de usuarios y auditoría de cambios.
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

## 8. Estado actual (2026-12-16)

Lo que ya está construido y se conserva:

- Base de datos SQLite/libSQL con Drizzle, migraciones versionadas, seed y tests contra el DDL real (F0).
- Home con la grilla de próximos eventos leída de la base y detalle por slug con agenda, tags,
  organizador y horario.
- API pública de lectura: `GET /api/events` y `GET /api/events/[slug]`.
- Subida de imagen a ImageKit (`lib/imagekit-upload.ts`), todavía sin validar (F2).
- Fuentes self-hosted con `next/font/local` y gate `pnpm verify` en CI.

Lo que falta y justifica el plan (detalle en [`03-plan-fases.md`](03-plan-fases.md)):

- Autenticación, roles y autorización en el servidor (F1).
- Panel del organizador: CRUD de eventos propios e imagen validada (F2).
- Reservas reales: hoy la tarjeta de reserva no persiste nada y el contador es fijo (F3).
- Check-in por QR y tablero de asistencia en vivo (F4).
- Calidad y despliegue (F5).

import { hashPassword } from 'better-auth/crypto';

import { db, resolveDatabaseUrl } from './client';
import { accounts, eventAgenda, eventTags, events, users, type NewEvent } from './schema';

/**
 * Datos de ejemplo (reemplaza a `lib/constants.ts`).
 *
 * Es idempotente: se puede correr las veces que haga falta sin duplicar nada.
 *
 *   pnpm db:migrate && pnpm db:seed
 */

const ORGANIZER_ID = 'usr_seed_organizer';
const ADMIN_ID = 'usr_seed_admin';

/** Contraseñas de desarrollo (README). Solo en base local y fuera de producción. */
const DEV_CREDENTIALS = [
  { accountId: 'acc_seed_organizer', userId: ORGANIZER_ID, password: 'dev-organizer-2026' },
  { accountId: 'acc_seed_admin', userId: ADMIN_ID, password: 'dev-admin-2026' },
] as const;

type SeedEvent = Omit<NewEvent, 'createdAt' | 'updatedAt'> & {
  tags: string[];
  agenda: string[];
};

const seedEvents: SeedEvent[] = [
  {
    id: 'evt_react_conf',
    slug: 'react-conf-2026',
    title: 'React Conf 2026',
    description:
      'Dos días de charlas sobre React 19, Server Components y el nuevo modelo de datos del framework.',
    overview:
      'El evento anual de la comunidad React. Este año el eje son los Server Components en producción: qué cambió, qué se rompió y qué aprendimos migrando aplicaciones reales.',
    imageUrl: '/images/event1.png',
    venue: 'Moscone West',
    location: 'San Francisco, CA',
    startsAt: new Date('2026-03-15T09:00:00Z'),
    endsAt: new Date('2026-03-15T18:00:00Z'),
    mode: 'Presencial',
    audience: 'Frontend developers',
    capacity: 400,
    organizerId: ORGANIZER_ID,
    tags: ['react', 'frontend', 'conference'],
    agenda: [
      '09:00 — Apertura y estado de React',
      '11:00 — Server Components en producción',
      '14:00 — Taller: data fetching sin overfetching',
      '17:00 — Panel de cierre',
    ],
  },
  {
    id: 'evt_nextjs_summit',
    slug: 'nextjs-summit-2026',
    title: 'Next.js Summit',
    description:
      'Un día completo sobre el App Router, cacheado y despliegue en el borde con Next.js 16.',
    overview:
      'Charla y laboratorio sobre las decisiones que más duelen al escalar una app de Next: qué cachear, dónde poner la frontera entre servidor y cliente, y cómo medir el resultado.',
    imageUrl: '/images/event2.png',
    venue: 'Austin Convention Center',
    location: 'Austin, TX',
    startsAt: new Date('2026-04-22T10:00:00Z'),
    endsAt: new Date('2026-04-22T17:00:00Z'),
    mode: 'Presencial',
    audience: 'Fullstack developers',
    capacity: 250,
    organizerId: ORGANIZER_ID,
    tags: ['nextjs', 'react', 'fullstack'],
    agenda: [
      '10:00 — App Router sin mitos',
      '12:30 — Cacheado y revalidación en la práctica',
      '15:00 — Laboratorio de despliegue',
    ],
  },
  {
    id: 'evt_javascript_world',
    slug: 'javascript-world-2026',
    title: 'JavaScript World Conference',
    description:
      'El estado del lenguaje, los runtimes y las herramientas que cambiaron el ecosistema en el último año.',
    overview:
      'Tres tracks simultáneos: lenguaje y estándares, runtimes y herramientas, y performance medible. Sin charlas de sponsors.',
    imageUrl: '/images/event3.png',
    venue: 'Javits Center',
    location: 'New York, NY',
    startsAt: new Date('2026-05-08T08:30:00Z'),
    endsAt: new Date('2026-05-08T19:00:00Z'),
    mode: 'Presencial',
    audience: 'Developers en general',
    capacity: 800,
    organizerId: ORGANIZER_ID,
    tags: ['javascript', 'conference', 'performance'],
    agenda: [
      '08:30 — Acreditación',
      '09:30 — Keynote: estado del lenguaje',
      '11:30 — Runtimes comparados',
      '15:00 — Performance con números',
      '18:00 — Cierre',
    ],
  },
  {
    id: 'evt_ai_hackathon',
    slug: 'ai-hackathon-2026',
    title: 'AI Innovation Hackathon',
    description: '48 horas para construir un producto con modelos de lenguaje, con mentoría técnica.',
    overview:
      'Equipos de hasta cuatro personas. Se evalúan problema real, calidad del código y que la demo funcione sin red.',
    imageUrl: '/images/event4.png',
    venue: 'Seattle Convention Center',
    location: 'Seattle, WA',
    startsAt: new Date('2026-06-14T18:00:00Z'),
    endsAt: new Date('2026-06-16T18:00:00Z'),
    mode: 'Presencial',
    audience: 'Equipos de 1 a 4 personas',
    capacity: 120,
    organizerId: ORGANIZER_ID,
    tags: ['hackathon', 'ai', 'machine-learning'],
    agenda: [
      'Viernes 18:00 — Presentación de desafíos',
      'Sábado 10:00 — Mentoría técnica',
      'Domingo 15:00 — Demos y jurado',
    ],
  },
  {
    id: 'evt_web3_meetup',
    slug: 'web3-developer-meetup-2026',
    title: 'Web3 Developer Meetup',
    description: 'Meetup mensual de contratos inteligentes, con revisión de código en vivo.',
    overview:
      'Sin promesas de inversión: solo código. Cada mes un equipo presenta su contrato y la sala lo revisa buscando vulnerabilidades.',
    imageUrl: '/images/event5.png',
    venue: 'The LAB Miami',
    location: 'Miami, FL',
    startsAt: new Date('2026-07-20T18:00:00Z'),
    endsAt: new Date('2026-07-20T21:00:00Z'),
    mode: 'Híbrido',
    audience: 'Backend developers',
    capacity: null,
    organizerId: ORGANIZER_ID,
    tags: ['web3', 'meetup', 'security'],
    agenda: [
      '18:00 — Networking',
      '18:45 — Revisión de contrato en vivo',
      '20:15 — Preguntas y cierre',
    ],
  },
  {
    id: 'evt_fullstack_conf',
    slug: 'fullstack-conference-2026',
    title: 'Full Stack Conference',
    description: 'Del schema a la pantalla: un día sobre decisiones que atraviesan toda la pila.',
    overview:
      'Enfocada en el trabajo real de un equipo chico: cómo elegir base de datos, cómo testear sin mentirse y cómo desplegar sin sorpresas.',
    imageUrl: '/images/event6.png',
    venue: 'Colorado Convention Center',
    location: 'Denver, CO',
    startsAt: new Date('2026-08-12T09:00:00Z'),
    endsAt: new Date('2026-08-12T18:00:00Z'),
    mode: 'Presencial',
    audience: 'Fullstack developers',
    capacity: 350,
    organizerId: ORGANIZER_ID,
    tags: ['fullstack', 'conference', 'architecture'],
    agenda: [
      '09:00 — Elegir base de datos sin religión',
      '11:30 — Tests que sí atajan algo',
      '14:30 — Despliegue sin sorpresas',
    ],
  },
];

async function main() {
  // Nunca en una base remota (Turso) ni en producción: las contraseñas de
  // desarrollo están publicadas en el README y no deben existir al desplegar.
  const seedDevCredentials =
    process.env.NODE_ENV !== 'production' && resolveDatabaseUrl().startsWith('file:');

  await db
    .insert(users)
    .values([
      {
        id: ORGANIZER_ID,
        email: 'organizador@devevents.dev',
        name: 'Equipo DevEvents',
        role: 'organizer',
      },
      {
        id: ADMIN_ID,
        email: 'admin@devevents.dev',
        name: 'Admin DevEvents',
        role: 'admin',
      },
    ])
    .onConflictDoNothing();

  if (seedDevCredentials) {
    for (const credential of DEV_CREDENTIALS) {
      const password = await hashPassword(credential.password);
      await db
        .insert(accounts)
        .values({
          id: credential.accountId,
          accountId: credential.userId,
          providerId: 'credential',
          userId: credential.userId,
          password,
        })
        .onConflictDoUpdate({ target: accounts.id, set: { password, updatedAt: new Date() } });
    }
  }

  for (const { tags, agenda, ...event } of seedEvents) {
    await db.insert(events).values(event).onConflictDoNothing();

    if (tags.length > 0) {
      await db
        .insert(eventTags)
        .values(tags.map((tag) => ({ eventId: event.id, tag })))
        .onConflictDoNothing();
    }

    if (agenda.length > 0) {
      await db
        .insert(eventAgenda)
        .values(agenda.map((item, i) => ({ eventId: event.id, position: i + 1, item })))
        .onConflictDoNothing();
    }
  }

  console.log(
    `Seed listo: ${seedEvents.length} eventos, 2 usuarios.` +
      (seedDevCredentials ? ' Cuentas dev con contraseña documentada en el README.' : ''),
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Seed falló:', error);
    process.exit(1);
  });

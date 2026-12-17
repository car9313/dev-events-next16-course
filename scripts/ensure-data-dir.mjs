// En un clon nuevo o en CI el directorio `.data/` no existe (está git-ignored):
// SQLite no crea el directorio padre por sí solo y `db:migrate` fallaba.
import { mkdirSync } from 'node:fs';

mkdirSync('.data', { recursive: true });

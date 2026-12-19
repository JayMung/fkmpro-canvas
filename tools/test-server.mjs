// Starts the app on a test data folder (.testdata) without opening a browser — used for QA.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.FKM_DATA ||= path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.testdata');
process.env.FKM_NO_OPEN = '1';
await import('../server.mjs');

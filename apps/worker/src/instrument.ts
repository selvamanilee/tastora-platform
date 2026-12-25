import { loadRootEnvFile } from '@tastora/config';
import { startErrorTracking } from '@tastora/observability';

// Imported before everything else, so that traces see the database, Redis and other servers.
loadRootEnvFile();
startErrorTracking('worker');

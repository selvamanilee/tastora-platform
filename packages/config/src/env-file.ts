import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Loads the repository's root `.env`, if there is one. Variables that are already set win,
 * so containers and hosting platforms are unaffected.
 */
export function loadRootEnvFile(from: string = process.cwd()): void {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      const file = join(dir, '.env');
      if (existsSync(file)) process.loadEnvFile(file);
      return;
    }
    if (dirname(dir) === dir) return;
  }
}

/** Neon names its file storage as Amazon's tools do. Imported before anything reads the settings. */
import { env } from 'node:process';

env.STORAGE_ENDPOINT ??= env.AWS_ENDPOINT_URL_S3;
env.STORAGE_REGION ??= env.AWS_REGION;
env.STORAGE_ACCESS_KEY_ID ??= env.AWS_ACCESS_KEY_ID;
env.STORAGE_SECRET_ACCESS_KEY ??= env.AWS_SECRET_ACCESS_KEY;

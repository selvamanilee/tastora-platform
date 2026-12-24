import { S3Client } from '@aws-sdk/client-s3';
import type { Env } from '../config/config.module';

type StorageEnv = Pick<
  Env,
  'STORAGE_REGION' | 'STORAGE_ACCESS_KEY_ID' | 'STORAGE_SECRET_ACCESS_KEY'
>;

export const createS3Client = (env: StorageEnv, endpoint: string): S3Client =>
  new S3Client({
    endpoint,
    region: env.STORAGE_REGION,
    credentials: {
      accessKeyId: env.STORAGE_ACCESS_KEY_ID,
      secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
    },
    forcePathStyle: true,
    // A checksum cannot be known when signing a link for a file we have not seen.
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });

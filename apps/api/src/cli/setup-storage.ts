import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutBucketLifecycleConfigurationCommand,
} from '@aws-sdk/client-s3';
import { loadRootEnvFile } from '@tastora/config';
import { createS3Client } from '../storage/s3-client';

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}.`);
  return value;
};

/** Creates the bucket if needed, and sets the rules the API relies on. Safe to run again. */
async function main(): Promise<void> {
  loadRootEnvFile();
  const Bucket = required('STORAGE_BUCKET');
  const client = createS3Client(
    {
      STORAGE_REGION: process.env.STORAGE_REGION ?? 'ap-south-1',
      STORAGE_ACCESS_KEY_ID: required('STORAGE_ACCESS_KEY_ID'),
      STORAGE_SECRET_ACCESS_KEY: required('STORAGE_SECRET_ACCESS_KEY'),
    },
    required('STORAGE_ENDPOINT'),
  );

  try {
    await client.send(new HeadBucketCommand({ Bucket }));
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status !== 404) throw error;
    await client.send(new CreateBucketCommand({ Bucket }));
  }
  await client.send(
    new PutBucketCorsCommand({
      Bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: required('CORS_ORIGINS')
              .split(',')
              .map((origin) => origin.trim()),
            AllowedMethods: ['PUT'],
            AllowedHeaders: ['content-type'],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
  await client.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket,
      LifecycleConfiguration: {
        Rules: [
          {
            ID: 'abandoned-uploads',
            Status: 'Enabled',
            Filter: { Prefix: 'pending/' },
            Expiration: { Days: 1 },
          },
        ],
      },
    }),
  );
  console.log(`Storage bucket ${Bucket} is ready.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

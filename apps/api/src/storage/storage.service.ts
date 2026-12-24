import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ENV, type Env } from '../config/config.module';
import { createS3Client } from './s3-client';

const UPLOAD_LINK_SECONDS = 5 * 60;
const DOWNLOAD_LINK_SECONDS = 60;

/** A private S3-compatible bucket. Browsers reach it only through short-lived signed links. */
@Injectable()
export class StorageService implements OnApplicationShutdown {
  private readonly logger = new Logger(StorageService.name);
  private readonly bucket: string;
  private readonly client: S3Client;
  /** Signs links with the address browsers use, which is part of the signature. */
  private readonly linkClient: S3Client;

  constructor(@Inject(ENV) env: Env) {
    this.bucket = env.STORAGE_BUCKET;
    this.client = createS3Client(env, env.STORAGE_ENDPOINT);
    this.linkClient = createS3Client(env, env.STORAGE_PUBLIC_ENDPOINT ?? env.STORAGE_ENDPOINT);
  }

  onApplicationShutdown(): void {
    this.client.destroy();
    this.linkClient.destroy();
  }

  /** The storage refuses a file of any other type or size: both are signed. */
  uploadLink(key: string, contentType: string, sizeBytes: number): Promise<string> {
    return getSignedUrl(
      this.linkClient,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: sizeBytes,
      }),
      {
        expiresIn: UPLOAD_LINK_SECONDS,
        signableHeaders: new Set(['host', 'content-type', 'content-length']),
      },
    );
  }

  /** Always downloads, so that nothing uploaded can run as a page. */
  downloadLink(key: string, fileName: string): Promise<string> {
    const encoded = encodeURIComponent(fileName).replace(
      /['()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    return getSignedUrl(
      this.linkClient,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: `attachment; filename*=UTF-8''${encoded}`,
      }),
      { expiresIn: DOWNLOAD_LINK_SECONDS },
    );
  }

  /** Null when there is no such file. */
  async read(key: string): Promise<Buffer | null> {
    try {
      const { Body } = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return Body ? Buffer.from(await Body.transformToByteArray()) : null;
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  async write(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  /** For files nothing refers to any more. A failure only wastes space, so it is not passed on. */
  async discard(key: string): Promise<void> {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      this.logger.warn({ err: error, key }, 'Could not delete a file');
    }
  }
}

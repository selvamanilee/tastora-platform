import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { CreateUploadInput } from '@tastora/schemas';
import type { UploadKind, UploadTicket } from '@tastora/types';
import { RedisService } from '../cache/redis.service';
import { ApiException } from '../common/api-exception';
import { matchesType, normalizeImage } from './files';
import { StorageService } from './storage.service';

/** Longer than the upload link lasts, so a slow upload can still be used. */
const TICKET_SECONDS = 15 * 60;

const ticketKey = (userId: string, kind: UploadKind, id: string) =>
  `upload:${userId}:${kind}:${id}`;
const pendingKey = (id: string) => `pending/${id}`;
export const imageKey = (id: string) => `images/${id}.webp`;
export const documentKey = (id: string) => `documents/${id}`;

/**
 * Files go from the browser straight to `pending/` in the storage. Using one checks what it
 * really contains and moves it to its final place; setup-storage.ts makes the rest expire.
 */
@Injectable()
export class UploadsService {
  constructor(
    private readonly redis: RedisService,
    private readonly storage: StorageService,
  ) {}

  async start(
    userId: string,
    { kind, contentType, sizeBytes }: CreateUploadInput,
  ): Promise<UploadTicket> {
    const uploadId = randomUUID();
    await this.redis.set(ticketKey(userId, kind, uploadId), contentType, 'EX', TICKET_SECONDS);
    const url = await this.storage.uploadLink(pendingKey(uploadId), contentType, sizeBytes);
    return { uploadId, url };
  }

  /** Returns the id of the stored picture. */
  async acceptImage(userId: string, uploadId: string): Promise<string> {
    const { bytes } = await this.take(userId, 'image', uploadId);
    const image = await normalizeImage(bytes);
    if (!image) throw invalidFile('We couldn’t read this image. Use a JPEG, PNG or WebP file.');
    const id = randomUUID();
    await this.storage.write(imageKey(id), image, 'image/webp');
    return id;
  }

  /** Returns the id of the stored document. */
  async acceptDocument(userId: string, uploadId: string): Promise<string> {
    const { bytes, contentType } = await this.take(userId, 'document', uploadId);
    if (!matchesType(bytes, contentType)) {
      throw invalidFile('We couldn’t read this file. Use a PDF, JPEG or PNG.');
    }
    const id = randomUUID();
    await this.storage.write(documentKey(id), bytes, contentType);
    return id;
  }

  /** Each upload can be used once, only by the person who started it. */
  private async take(userId: string, kind: UploadKind, uploadId: string) {
    const contentType = await this.redis.getdel(ticketKey(userId, kind, uploadId));
    const bytes = contentType ? await this.storage.read(pendingKey(uploadId)) : null;
    if (!contentType || !bytes) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'UPLOAD_NOT_FOUND',
        'The file didn’t arrive. Choose it again.',
      );
    }
    await this.storage.discard(pendingKey(uploadId));
    return { bytes, contentType };
  }
}

const invalidFile = (message: string) =>
  new ApiException(HttpStatus.BAD_REQUEST, 'INVALID_FILE', message);

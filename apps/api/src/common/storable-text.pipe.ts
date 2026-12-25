import { type ArgumentMetadata, HttpStatus, Injectable, type PipeTransform } from '@nestjs/common';
import { ApiException } from './api-exception';

/** Half of a character that needs two, which UTF-8 cannot express. */
const HALF_CHARACTER = /\p{Surrogate}/u;

function isStorable(value: unknown): boolean {
  if (typeof value === 'string') return !value.includes('\0') && !HALF_CHARACTER.test(value);
  if (typeof value !== 'object' || value === null) return true;
  return Object.entries(value).every(([key, inner]) => isStorable(key) && isStorable(inner));
}

/** Refuses text that PostgreSQL cannot hold, wherever it is in the value. */
export function checkStorable(value: unknown): void {
  if (isStorable(value)) return;
  throw new ApiException(
    HttpStatus.BAD_REQUEST,
    'INVALID_INPUT',
    'Some of the text has characters that can’t be saved.',
  );
}

/** Checks path parameters and headers. `ValidBody` and `ValidQuery` check the rest. */
@Injectable()
export class StorableTextPipe implements PipeTransform<unknown, unknown> {
  transform(value: unknown, { type }: ArgumentMetadata): unknown {
    // Among the custom ones is the signed-in person, who does not come from outside.
    if (type !== 'custom') checkStorable(value);
    return value;
  }
}

import { HttpException, type HttpStatus } from '@nestjs/common';

/** An error with its own code, for cases a client has to tell apart. */
export class ApiException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
    readonly details?: string[],
  ) {
    super(message, status);
  }
}

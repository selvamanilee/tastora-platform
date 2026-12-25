import { randomUUID } from 'node:crypto';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { reportError } from '@tastora/observability';
import type { ApiErrorBody } from '@tastora/types';
import type { Request, Response } from 'express';
import { ApiException } from './api-exception';

/** Gives every error the same body and keeps internal details out of responses. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    // The logger gives ids under /api/v1 only.
    const requestId = String(http.getRequest<Request>().id ?? randomUUID());

    const status = statusOf(exception);
    if (status >= 500) {
      this.logger.error(exception);
      reportError(exception, { requestId });
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    response.status(status).json({ error: { ...describe(exception, status), requestId } });
  }
}

function statusOf(exception: unknown): number {
  if (exception instanceof HttpException) return exception.getStatus();
  // Express middleware (body parsing, for example) throws http-errors, not HttpException.
  const status = (exception as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500
    ? status
    : HttpStatus.INTERNAL_SERVER_ERROR;
}

function describe(exception: unknown, status: number): Omit<ApiErrorBody['error'], 'requestId'> {
  const code = HttpStatus[status] ?? 'ERROR';
  if (!(exception instanceof HttpException)) {
    return status >= 500
      ? { code, message: 'Something went wrong on our side. Please try again.' }
      : { code, message: 'The request could not be read.' };
  }

  if (exception instanceof ApiException) {
    const { message, details } = exception;
    return { code: exception.code, message, ...(details && { details }) };
  }
  return { code, message: exception.message };
}

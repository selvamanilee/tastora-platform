import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiErrorBody } from '@tastora/types';
import type { Request, Response } from 'express';

/** Gives every error the same body and keeps internal details out of responses. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const requestId = String(http.getRequest<Request>().id);

    const status = statusOf(exception);
    if (status >= 500) this.logger.error(exception);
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

  const body = exception.getResponse();
  const message = typeof body === 'object' && 'message' in body ? body.message : undefined;
  // ValidationPipe reports one message per failed rule.
  if (Array.isArray(message)) {
    return { code, message: 'Some fields need attention.', details: message.map(String) };
  }
  return { code, message: exception.message };
}

import {
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  SetMetadata,
} from '@nestjs/common';
import { APP_HEADER, type AppName, APPS, type CurrentUser, type Permission } from '@tastora/types';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception';

export interface Principal {
  sessionId: string;
  user: CurrentUser;
}

export type AuthenticatedRequest = Request & { principal?: Principal };

export const IS_PUBLIC = 'access:public';
export const REQUIRED_PERMISSION = 'access:permission';

/** Opens an endpoint to everyone. Without it, every endpoint needs a signed-in user. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** With several, any one of them is enough. */
export const RequirePermission = (...permissions: [Permission, ...Permission[]]) =>
  SetMetadata(REQUIRED_PERMISSION, permissions);

/** The signed-in user and session. Not usable on `@Public()` endpoints. */
export const Auth = createParamDecorator((_: unknown, context: ExecutionContext): Principal => {
  const { principal } = context.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!principal) throw new Error('@Auth() was used on a public endpoint');
  return principal;
});

/** The app a request comes from. See APP_HEADER for why it is mandatory. */
export const RequestApp = createParamDecorator((_: unknown, context: ExecutionContext): AppName => {
  const value = context.switchToHttp().getRequest<Request>().headers[APP_HEADER];
  const app = APPS.find((name) => name === value);
  if (!app) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      'APP_REQUIRED',
      `Send the ${APP_HEADER} header with one of: ${APPS.join(', ')}.`,
    );
  }
  return app;
});

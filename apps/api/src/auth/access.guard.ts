import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { type AuthenticatedRequest, IS_PUBLIC, REQUIRED_PERMISSION } from './access.decorators';
import { SessionsService } from './sessions.service';

/** Applied to every endpoint: signed-in unless `@Public()`, plus any `@RequirePermission()`. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Socket.IO handlers do their own checks.
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    const principal = token ? await this.sessions.authenticate(token) : null;
    if (!principal) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Sign in to continue.');
    }

    const permissions = this.reflector.getAllAndOverride<Permission[]>(
      REQUIRED_PERMISSION,
      targets,
    );
    const has = (permission: Permission) => principal.user.permissions.includes(permission);
    if (permissions && !permissions.some(has)) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Your account doesn’t have access to this.',
      );
    }
    request.principal = principal;
    return true;
  }
}

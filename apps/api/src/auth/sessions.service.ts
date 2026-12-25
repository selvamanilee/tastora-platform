import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AppName, AuthResult, SessionInfo } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import type { Principal } from './access.decorators';
import { toCurrentUser, withRoles } from './user-view';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** How long a session lasts without being used. */
const SESSION_IDLE_MS: Record<AppName, number> = {
  customer: 30 * DAY_MS,
  partner: 30 * DAY_MS,
  delivery: 30 * DAY_MS,
  admin: 12 * HOUR_MS,
};

/**
 * A token presented again this soon is a lost response or a second tab, not theft, so it gets a
 * fresh token instead of ending the session.
 */
const REUSE_GRACE_MS = 30_000;
const USED_TOKEN_RETENTION_MS = 7 * DAY_MS;
const ENDED_SESSION_RETENTION_MS = 30 * DAY_MS;

export interface IssuedSession extends AuthResult {
  refreshToken: string;
  refreshExpiresAt: Date;
}

interface AccessClaims {
  sub: string;
  sid: string;
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

const sessionEnded = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    'SESSION_ENDED',
    'Your session has ended. Sign in again.',
  );

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async start(userId: string, app: AppName, userAgent: string | undefined): Promise<IssuedSession> {
    const now = Date.now();
    const cutoff = new Date(now - ENDED_SESSION_RETENTION_MS);
    await this.prisma.session.deleteMany({
      where: { userId, OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] },
    });

    const refreshToken = newToken();
    const session = await this.prisma.session.create({
      data: {
        userId,
        app,
        userAgent: userAgent?.slice(0, 300),
        expiresAt: new Date(now + SESSION_IDLE_MS[app]),
        refreshTokens: { create: { tokenHash: hash(refreshToken) } },
      },
      include: { user: { include: withRoles } },
    });
    return this.issue(session, refreshToken);
  }

  async refresh(refreshToken: string, app: AppName): Promise<IssuedSession> {
    const now = new Date();
    const token = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hash(refreshToken) },
      include: { session: { include: { user: true } } },
    });
    const session = token?.session;
    if (
      !token ||
      !session ||
      session.app !== app ||
      session.revokedAt ||
      session.expiresAt <= now ||
      session.user.status !== 'active'
    ) {
      throw sessionEnded();
    }

    // Conditional, so that of two simultaneous requests only one is the first use.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: token.id, usedAt: null },
      data: { usedAt: now },
    });
    if (count === 0) {
      const usedAt =
        token.usedAt ??
        (await this.prisma.refreshToken.findUnique({ where: { id: token.id } }))?.usedAt;
      if (!usedAt || now.getTime() - usedAt.getTime() > REUSE_GRACE_MS) {
        this.logger.warn(`Refresh token replayed; ending session ${session.id}`);
        await this.revoke(session.id);
        throw sessionEnded();
      }
    }

    const next = newToken();
    const [updated] = await this.prisma.$transaction([
      this.prisma.session.update({
        where: { id: session.id },
        data: { lastUsedAt: now, expiresAt: new Date(now.getTime() + SESSION_IDLE_MS[app]) },
        include: { user: { include: withRoles } },
      }),
      this.prisma.refreshToken.create({ data: { sessionId: session.id, tokenHash: hash(next) } }),
      this.prisma.refreshToken.deleteMany({
        where: {
          sessionId: session.id,
          usedAt: { lt: new Date(now.getTime() - USED_TOKEN_RETENTION_MS) },
        },
      }),
    ]);
    // Revoked while we were working: the new token is useless, so don't hand it out.
    if (updated.revokedAt) throw sessionEnded();
    return this.issue(updated, next);
  }

  /**
   * Reads the session and roles on every request rather than trusting the token's lifetime, so
   * signing out, suspension and role changes take effect at once.
   */
  async authenticate(accessToken: string): Promise<Principal | null> {
    let claims: Partial<AccessClaims>;
    try {
      claims = await this.jwt.verifyAsync<Partial<AccessClaims>>(accessToken);
    } catch {
      return null;
    }
    // Prisma leaves out a condition that is undefined, which would match any session.
    if (!claims.sid || !claims.sub) return null;
    const session = await this.prisma.session.findFirst({
      where: {
        id: claims.sid,
        userId: claims.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { status: 'active' },
      },
      include: { user: { include: withRoles } },
    });
    return session && { sessionId: session.id, user: toCurrentUser(session.user, session.app) };
  }

  async list(userId: string, currentId: string): Promise<SessionInfo[]> {
    const sessions = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
    });
    return sessions.map((session) => ({
      id: session.id,
      app: session.app,
      userAgent: session.userAgent,
      createdAt: session.createdAt.toISOString(),
      lastUsedAt: session.lastUsedAt.toISOString(),
      isCurrent: session.id === currentId,
    }));
  }

  /** Ends the session a refresh token belongs to. An unknown token is not an error. */
  async endByRefreshToken(refreshToken: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { revokedAt: null, refreshTokens: { some: { tokenHash: hash(refreshToken) } } },
      data: { revokedAt: new Date() },
    });
  }

  /** Returns false when the user has no such active session. */
  async end(userId: string, sessionId: string): Promise<boolean> {
    const { count } = await this.prisma.session.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return count > 0;
  }

  private async revoke(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issue(
    session: {
      id: string;
      app: AppName;
      expiresAt: Date;
      user: Parameters<typeof toCurrentUser>[0];
    },
    refreshToken: string,
  ): Promise<IssuedSession> {
    const claims: AccessClaims = { sub: session.user.id, sid: session.id };
    return {
      accessToken: await this.jwt.signAsync(claims),
      user: toCurrentUser(session.user, session.app),
      refreshToken,
      refreshExpiresAt: session.expiresAt,
    };
  }
}

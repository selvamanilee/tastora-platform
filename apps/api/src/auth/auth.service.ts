import { hash, verify } from '@node-rs/argon2';
import { HttpStatus, Injectable, type OnModuleInit } from '@nestjs/common';
import type {
  ConfirmEmailInput,
  LoginInput,
  RegisterInput,
  VerifyOtpInput,
} from '@tastora/schemas';
import { APP_ROLES, type AppName, type CurrentUser, type OtpSent } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { isUniqueViolation } from '../database/errors';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { AttemptLimiter } from './attempt-limiter.service';
import { OtpService } from './otp.service';
import { type IssuedSession, SessionsService } from './sessions.service';
import { type UserWithRoles, roleNames, withRoles } from './user-view';

/** OWASP's recommended Argon2id settings. Argon2id is this library's default variant. */
const ARGON2 = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };
const LOGIN_WINDOW_SECONDS = 15 * 60;

export interface Client {
  app: AppName;
  ip: string;
  userAgent: string | undefined;
}

@Injectable()
export class AuthService implements OnModuleInit {
  private decoyHash: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly otp: OtpService,
    private readonly limiter: AttemptLimiter,
  ) {}

  async onModuleInit(): Promise<void> {
    this.decoyHash = await hash('decoy', ARGON2);
  }

  /** New accounts are always customers. Every other role is granted by someone else. */
  async register(input: RegisterInput, client: Client): Promise<IssuedSession> {
    if (client.app === 'admin') throw appNotAllowed();
    const passwordHash = await hash(input.password, ARGON2);
    try {
      const user = await this.prisma.user.create({
        data: { name: input.name, email: input.email, passwordHash, ...asCustomer },
      });
      return await this.sessions.start(user.id, client.app, client.userAgent);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ApiException(
        HttpStatus.CONFLICT,
        'EMAIL_TAKEN',
        'An account with this email already exists. Sign in instead.',
      );
    }
  }

  async login({ email, password }: LoginInput, client: Client): Promise<IssuedSession> {
    // The tighter limit is per address, so a stranger cannot easily lock the owner out.
    const perAddress = {
      key: `login:${email}:${client.ip}`,
      max: 10,
      windowSeconds: LOGIN_WINDOW_SECONDS,
    };
    const perAccount = { key: `login:${email}`, max: 50, windowSeconds: LOGIN_WINDOW_SECONDS };
    await this.limiter.consume([perAddress, perAccount]);

    const user = await this.prisma.user.findUnique({ where: { email }, include: withRoles });
    // Always verify something, so response time does not reveal which emails have accounts.
    const matches = await verify(user?.passwordHash ?? this.decoyHash, password);
    if (!user?.passwordHash || !matches) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INCORRECT_CREDENTIALS',
        'That email and password don’t match an account.',
      );
    }
    await this.limiter.reset([perAddress]);
    return this.signIn(user, client);
  }

  /** Signs in the owner of a phone number, creating a customer account on first use. */
  async loginWithOtp({ phone, code }: VerifyOtpInput, client: Client): Promise<IssuedSession> {
    await this.otp.verify(phone, code);
    const user =
      client.app === 'admin'
        ? await this.prisma.user.findUnique({ where: { phone }, include: withRoles })
        : await this.prisma.user.upsert({
            where: { phone },
            update: {},
            create: { phone, ...asCustomer },
            include: withRoles,
          });
    if (!user) throw appNotAllowed();
    return this.signIn(user, client);
  }

  async linkPhone(userId: string, { phone, code }: VerifyOtpInput): Promise<void> {
    await this.otp.verify(phone, code);
    try {
      await this.prisma.user.update({ where: { id: userId }, data: { phone } });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ApiException(
        HttpStatus.CONFLICT,
        'PHONE_TAKEN',
        'This number belongs to another Tastora account.',
      );
    }
  }

  /** Sends a code to the person's own address, or to a first one. */
  async sendEmailCode(user: CurrentUser, email: string): Promise<OtpSent> {
    checkOwnEmail(user, email);
    return this.otp.sendByEmail(user.id, email);
  }

  async confirmEmail(user: CurrentUser, { email, code }: ConfirmEmailInput): Promise<void> {
    checkOwnEmail(user, email);
    await this.otp.verifyEmail(user.id, email, code);
    try {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { email, emailConfirmedAt: new Date() },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ApiException(
        HttpStatus.CONFLICT,
        'EMAIL_TAKEN',
        'This address belongs to another Tastora account.',
      );
    }
  }

  private signIn(user: UserWithRoles, client: Client): Promise<IssuedSession> {
    if (user.status !== 'active') {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_SUSPENDED',
        'This account is suspended. Contact Tastora support.',
      );
    }
    // Anyone may sign in to the partner and delivery apps, where they will apply to join.
    if (client.app === 'admin' && !roleNames(user).some((r) => APP_ROLES.admin.includes(r))) {
      throw appNotAllowed();
    }
    return this.sessions.start(user.id, client.app, client.userAgent);
  }
}

/** An address signs people in, so replacing one takes more than being signed in. */
function checkOwnEmail(user: CurrentUser, email: string): void {
  if (!user.email || user.email === email) return;
  throw new ApiException(
    HttpStatus.CONFLICT,
    'EMAIL_FIXED',
    'Your account has another email address. Contact support to change it.',
  );
}

const asCustomer = {
  roles: { create: { role: { connect: { name: 'customer' } } } },
} satisfies Pick<Prisma.UserCreateInput, 'roles'>;

const appNotAllowed = () =>
  new ApiException(
    HttpStatus.FORBIDDEN,
    'APP_NOT_ALLOWED',
    'This account can’t use Tastora Admin. Ask an administrator for access.',
  );

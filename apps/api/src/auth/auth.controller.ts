import {
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  authResultSchema,
  currentUserSchema,
  type LoginInput,
  loginSchema,
  otpSentSchema,
  type RegisterInput,
  registerSchema,
  confirmEmailSchema,
  type ConfirmEmailInput,
  sendEmailCodeSchema,
  type SendEmailCodeInput,
  type SendOtpInput,
  sendOtpSchema,
  sessionListSchema,
  type UpdateProfileInput,
  updateProfileSchema,
  type VerifyOtpInput,
  verifyOtpSchema,
} from '@tastora/schemas';
import {
  APP_HEADER,
  type AppName,
  APPS,
  type AuthResult,
  type CurrentUser,
  type OtpSent,
  type SessionInfo,
} from '@tastora/types';
import type { CookieOptions, Request, Response } from 'express';
import { ApiException } from '../common/api-exception';
import { ApiContract, ValidBody } from '../common/zod';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import { Auth, type Principal, Public, RequestApp } from './access.decorators';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { type IssuedSession, SessionsService } from './sessions.service';

/** For endpoints that guess at, or create, credentials. */
const Sensitive = () => Throttle({ default: { ttl: 60_000, limit: 20 } });

/** One cookie per app, so signing in to one does not sign you in to, or out of, another. */
const cookieName = (app: AppName) => `tastora_refresh_${app}`;

@ApiTags('Authentication')
@ApiBearerAuth()
@ApiHeader({ name: APP_HEADER, enum: APPS, required: false })
@Controller('auth')
export class AuthController {
  private readonly cookie: CookieOptions;

  constructor(
    @Inject(ENV) env: Env,
    private readonly auth: AuthService,
    private readonly otp: OtpService,
    private readonly sessions: SessionsService,
    private readonly prisma: PrismaService,
  ) {
    this.cookie = {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/api/v1/auth',
    };
  }

  @Post('register')
  @Public()
  @Sensitive()
  @ApiOperation({ summary: 'Create a customer account and sign in' })
  @ApiContract({ body: registerSchema, response: authResultSchema })
  async register(
    @ValidBody(registerSchema) input: RegisterInput,
    @RequestApp() app: AppName,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResult> {
    return this.deliver(app, await this.auth.register(input, { app, ip, userAgent }), response);
  }

  @Post('login')
  @Public()
  @Sensitive()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiContract({ body: loginSchema, response: authResultSchema })
  async login(
    @ValidBody(loginSchema) input: LoginInput,
    @RequestApp() app: AppName,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResult> {
    return this.deliver(app, await this.auth.login(input, { app, ip, userAgent }), response);
  }

  @Post('send-otp')
  @Public()
  @Sensitive()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Text a one-time code to a phone' })
  @ApiContract({ body: sendOtpSchema, response: otpSentSchema })
  sendOtp(@ValidBody(sendOtpSchema) input: SendOtpInput, @Ip() ip: string): Promise<OtpSent> {
    return this.otp.send(input.phone, ip);
  }

  @Post('verify-otp')
  @Public()
  @Sensitive()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with a one-time code. Creates a customer on first use' })
  @ApiContract({ body: verifyOtpSchema, response: authResultSchema })
  async verifyOtp(
    @ValidBody(verifyOtpSchema) input: VerifyOtpInput,
    @RequestApp() app: AppName,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResult> {
    return this.deliver(app, await this.auth.loginWithOtp(input, { app, ip, userAgent }), response);
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Swap the refresh cookie for a new access token and cookie' })
  @ApiContract({ response: authResultSchema })
  async refresh(
    @RequestApp() app: AppName,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResult> {
    const token = readCookie(request, app);
    if (!token) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Sign in to continue.');
    }
    return this.deliver(app, await this.sessions.refresh(token, app), response);
  }

  // Public because an expired access token must not stop someone signing out.
  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'End this session' })
  async logout(
    @RequestApp() app: AppName,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = readCookie(request, app);
    if (token) await this.sessions.endByRefreshToken(token);
    response.clearCookie(cookieName(app), this.cookie);
  }

  @Get('me')
  @ApiOperation({ summary: 'The signed-in user' })
  @ApiContract({ response: currentUserSchema })
  me(@Auth() { user }: Principal): CurrentUser {
    return user;
  }

  @Patch('me')
  @ApiOperation({ summary: 'Change your name' })
  @ApiContract({ body: updateProfileSchema, response: currentUserSchema })
  async updateMe(
    @Auth() { user }: Principal,
    @ValidBody(updateProfileSchema) { name }: UpdateProfileInput,
  ): Promise<CurrentUser> {
    await this.prisma.user.update({ where: { id: user.id }, data: { name } });
    return { ...user, name };
  }

  @Put('me/phone')
  @Sensitive()
  @ApiOperation({ summary: 'Set your phone number, proved by a code from send-otp' })
  @ApiContract({ body: verifyOtpSchema, response: currentUserSchema })
  async linkPhone(
    @Auth() { user }: Principal,
    @ValidBody(verifyOtpSchema) input: VerifyOtpInput,
  ): Promise<CurrentUser> {
    await this.auth.linkPhone(user.id, input);
    return { ...user, phone: input.phone };
  }

  @Post('me/email-code')
  @Sensitive()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Email a code that proves the address is yours' })
  @ApiContract({ body: sendEmailCodeSchema, response: otpSentSchema })
  sendEmailCode(
    @Auth() { user }: Principal,
    @ValidBody(sendEmailCodeSchema) { email }: SendEmailCodeInput,
  ): Promise<OtpSent> {
    return this.auth.sendEmailCode(user, email);
  }

  @Put('me/email')
  @Sensitive()
  @ApiOperation({ summary: 'Confirm your email address with a code from me/email-code' })
  @ApiContract({ body: confirmEmailSchema, response: currentUserSchema })
  async confirmEmail(
    @Auth() { user }: Principal,
    @ValidBody(confirmEmailSchema) input: ConfirmEmailInput,
  ): Promise<CurrentUser> {
    await this.auth.confirmEmail(user, input);
    return { ...user, email: input.email };
  }

  @Get('sessions')
  @ApiOperation({ summary: 'Everywhere you are signed in' })
  @ApiContract({ response: sessionListSchema })
  listSessions(@Auth() { user, sessionId }: Principal): Promise<SessionInfo[]> {
    return this.sessions.list(user.id, sessionId);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign out one of your sessions' })
  async endSession(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    if (await this.sessions.end(user.id, id)) return;
    throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'That session has already ended.');
  }

  /** The refresh token goes only into the cookie, where page scripts cannot read it. */
  private deliver(app: AppName, issued: IssuedSession, response: Response): AuthResult {
    response.cookie(cookieName(app), issued.refreshToken, {
      ...this.cookie,
      expires: issued.refreshExpiresAt,
    });
    response.setHeader('Cache-Control', 'no-store');
    return { accessToken: issued.accessToken, user: issued.user };
  }
}

function readCookie(request: Request, app: AppName): string | undefined {
  const value: unknown = request.cookies?.[cookieName(app)];
  return typeof value === 'string' ? value : undefined;
}

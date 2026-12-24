import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ENV, type Env } from '../config/config.module';
import { SmsModule } from '../sms/sms.module';
import { AttemptLimiter } from './attempt-limiter.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { SessionsService } from './sessions.service';

const ISSUER = 'tastora-api';

@Module({
  imports: [
    SmsModule,
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.AUTH_SECRET,
        signOptions: { algorithm: 'HS256', expiresIn: '15m', issuer: ISSUER },
        verifyOptions: { algorithms: ['HS256'], issuer: ISSUER },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, SessionsService, OtpService, AttemptLimiter],
  exports: [SessionsService, AttemptLimiter],
})
export class AuthModule {}

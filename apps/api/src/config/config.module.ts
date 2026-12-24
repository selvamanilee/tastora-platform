import { Global, Module } from '@nestjs/common';
import { parseApiEnv, type ApiEnv } from '@tastora/config';

/** Injection token for the validated environment. */
export const ENV = Symbol('ENV');
export type Env = ApiEnv;

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => parseApiEnv(process.env) }],
  exports: [ENV],
})
export class ConfigModule {}

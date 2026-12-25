import { randomUUID } from 'node:crypto';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';
import { ENV, type Env } from '../config/config.module';

const SAFE_REQUEST_ID = /^[\w-]{8,64}$/;

/** Where people are is not written to the log: it can say who they are. */
export const hideLocation = (url: string): string =>
  url.replace(/([?&](?:latitude|longitude)=)[^&]*/gi, '$1hidden');

function withoutLocation(request: { url?: string; query?: unknown }) {
  // The query repeats what is in the URL.
  return { ...request, url: request.url && hideLocation(request.url), query: undefined };
}

export const LoggerModule = PinoLoggerModule.forRootAsync({
  inject: [ENV],
  useFactory: (env: Env) => ({
    pinoHttp: {
      level: env.LOG_LEVEL,
      base: { service: 'api' },
      serializers: { req: withoutLocation },
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
      genReqId: (request, response) => {
        const incoming = request.headers['x-request-id'];
        const id =
          typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
        response.setHeader('x-request-id', id);
        return id;
      },
      autoLogging: { ignore: (request) => request.url?.startsWith('/api/v1/health') ?? false },
    },
  }),
});

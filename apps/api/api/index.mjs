/**
 * The API as a Vercel Function, for the test site. It serves what `nest build` made. Production runs
 * `dist/main.js` in a container instead.
 */
import './_storage.mjs';
import '../dist/instrument.js';
import { NestFactory } from '@nestjs/core';
import appModule from '../dist/app.module.js';
import configure from '../dist/configure-app.js';

const app = await NestFactory.create(appModule.AppModule, { bufferLogs: true, rawBody: true });
configure.configureApp(app);
await app.init();

export default app.getHttpServer();

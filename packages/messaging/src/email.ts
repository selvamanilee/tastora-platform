import { createTransport, type Transporter } from 'nodemailer';
import { SendError, type Sent } from './send-error';

export interface Email {
  /** The same for every try, so that mail programs can recognise a copy. */
  id: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

export abstract class EmailSender {
  abstract send(email: Email): Promise<Sent>;
  close(): void {}
}

const TIMEOUT_MS = 15_000;

/** Any provider with an SMTP address. */
export class SmtpEmailSender extends EmailSender {
  private readonly transport: Transporter;
  private readonly domain: string;

  constructor(
    url: string,
    private readonly from: string,
  ) {
    super();
    this.domain = /@([^\s>]+)/.exec(from)![1]!;
    const { protocol, hostname, port, username, password, searchParams } = new URL(url);
    const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
    this.transport = createTransport({
      host: hostname,
      port: Number(port) || (protocol === 'smtps:' ? 465 : 587),
      secure: protocol === 'smtps:',
      // Passwords and messages never cross the internet in the open.
      requireTLS: protocol === 'smtp:' && !isLocal,
      ignoreTLS: isLocal && searchParams.get('tls') === 'off',
      auth: username
        ? { user: decodeURIComponent(username), pass: decodeURIComponent(password) }
        : undefined,
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }

  async send({ id, to, subject, text, html }: Email): Promise<Sent> {
    const messageId = `<${id}@${this.domain}>`;
    try {
      await this.transport.sendMail({
        from: this.from,
        to,
        subject,
        text,
        html,
        messageId,
        headers: { 'Auto-Submitted': 'auto-generated' },
      });
      return { providerId: messageId };
    } catch (error) {
      const { code, responseCode, command } = error as {
        code?: string;
        responseCode?: number;
        command?: string;
      };
      if (responseCode) {
        // 5xx is final in SMTP. A wrong password is final too, but someone can put it right.
        const isFinal = responseCode >= 500 && code !== 'EAUTH';
        throw new SendError(
          isFinal ? 'permanent' : 'temporary',
          `The email server refused it with ${responseCode}.`,
        );
      }
      if (command === 'DATA') {
        throw new SendError('unknown', 'The email server did not answer. It may have been sent.');
      }
      throw new SendError('temporary', `The email server could not be used (${code ?? 'error'}).`);
    }
  }

  override close(): void {
    this.transport.close();
  }
}

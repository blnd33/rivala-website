import { config } from '../config';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  /** Primary call-to-action link included in the message, if any. */
  link?: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/**
 * Development/test mailer: logs messages and keeps them in memory so tests and
 * developers can follow reset links. Production sets SMTP_URL to use SMTP instead.
 */
class ConsoleMailer implements Mailer {
  readonly outbox: MailMessage[] = [];
  async send(message: MailMessage) {
    this.outbox.push(message);
    if (!config.isTest) console.info(`[mail] to=${message.to} subject="${message.subject}" link=${message.link ?? '-'}`);
  }
}

class SmtpMailer implements Mailer {
  readonly outbox: MailMessage[] = [];
  private transport: Promise<{ sendMail(o: object): Promise<unknown> }>;
  constructor(url: string) {
    this.transport = import('nodemailer').then((m) => m.default.createTransport(url));
  }
  async send(message: MailMessage) {
    const t = await this.transport;
    await t.sendMail({ from: config.MAIL_FROM, to: message.to, subject: message.subject, text: message.text });
  }
}

export const mailer: Mailer & { outbox: MailMessage[] } = config.SMTP_URL
  ? new SmtpMailer(config.SMTP_URL)
  : new ConsoleMailer();

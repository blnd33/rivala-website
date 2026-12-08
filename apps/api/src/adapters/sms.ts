import { config } from '../config';

export interface SmsSender {
  send(to: string, text: string): Promise<void>;
}

/** Placeholder transport until an SMS provider for Iraq is chosen; logs in development. */
class ConsoleSms implements SmsSender {
  readonly outbox: { to: string; text: string }[] = [];
  async send(to: string, text: string) {
    this.outbox.push({ to, text });
    if (!config.isTest) console.info(`[sms] to=${to} ${text}`);
  }
}

export const sms = new ConsoleSms();

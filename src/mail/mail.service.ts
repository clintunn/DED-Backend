import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';

export interface SendInviteEmailParams {
  to: string;
  inviteToken: string;
  organizationName: string;
}

export interface SendPasswordResetEmailParams {
  to: string;
  resetToken: string;
}

/** Generic transactional email for automation / notifications */
export interface SendNotificationEmailParams {
  to: string;
  subject: string;
  text: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter<SMTPTransport.SentMessageInfo> | null =
    null;

  constructor(private readonly config: ConfigService) {}

  private formatMailError(error: unknown): string {
    if (error instanceof Error) {
      return `${error.name}: ${error.message}`;
    }
    return String(error);
  }

  private getFromAddress(): string {
    const mailFrom = this.config.get<string>('MAIL_FROM')?.trim();
    if (mailFrom) {
      return mailFrom;
    }
    const smtpUser = this.config.get<string>('SMTP_USER')?.trim();
    if (smtpUser) {
      return smtpUser;
    }
    throw new Error(
      'Missing mail sender config: set MAIL_FROM (preferred) or SMTP_USER',
    );
  }

  private isMailDisabled(): boolean {
    return this.config.get<string>('MAIL_DISABLED') === 'true';
  }

  private getTransporter(): nodemailer.Transporter<SMTPTransport.SentMessageInfo> {
    if (this.transporter) {
      return this.transporter;
    }
    const host = this.config.getOrThrow<string>('SMTP_HOST');
    const portRaw = this.config.getOrThrow<string>('SMTP_PORT');
    const port = Number.parseInt(portRaw, 10);
    if (Number.isNaN(port)) {
      throw new Error('SMTP_PORT must be a number');
    }
    const secure = this.config.get<string>('SMTP_SECURE') === 'true';
    const user = this.config.getOrThrow<string>('SMTP_USER');
    const pass = this.config.getOrThrow<string>('SMTP_PASS');
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });
    return this.transporter;
  }

  /**
   * Sends a transactional notification email when MAIL_DISABLED is false.
   * @returns `'sent'` if delivered, `'skipped'` if mail is disabled globally.
   * @throws on SMTP/transporter failures (caller should persist FAILED on notification).
   */
  async sendNotificationEmail(
    params: SendNotificationEmailParams,
  ): Promise<'sent' | 'skipped'> {
    if (this.isMailDisabled()) {
      return 'skipped';
    }
    const from = this.getFromAddress();
    const html = `<p>${escapeHtml(params.text)}</p>`;
    const transporter = this.getTransporter();
    try {
      await transporter.sendMail({
        from,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html,
      });
      return 'sent';
    } catch (err) {
      this.logger.warn(`Failed to send notification email to ${params.to}`);
      throw err;
    }
  }

  async sendPasswordResetEmail(
    params: SendPasswordResetEmailParams,
  ): Promise<void> {
    if (this.isMailDisabled()) {
      return;
    }

    const passwordResetBaseUrl =
      this.config.get<string>('PASSWORD_RESET_APP_BASE_URL') ??
      this.config.getOrThrow<string>('INVITE_APP_BASE_URL');
    const baseUrl = passwordResetBaseUrl.replace(/\/$/, '');
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(params.resetToken)}`;
    const from = this.getFromAddress();
    const subject = 'Reset your Derin password';
    const text = [
      'You requested a password reset.',
      '',
      'Open this link to choose a new password (valid for 1 hour):',
      resetUrl,
      '',
      'If you did not request this, you can ignore this email.',
    ].join('\n');
    const html = `
<p>You requested a password reset.</p>
<p><a href="${escapeHtml(resetUrl)}">Reset password</a></p>
<p>If the link does not work, copy and paste this URL into your browser:</p>
<p>${escapeHtml(resetUrl)}</p>
<p>This link expires in 1 hour.</p>
<p>If you did not request this, you can ignore this email.</p>
`.trim();

    const transporter = this.getTransporter();
    try {
      await transporter.sendMail({
        from,
        to: params.to,
        subject,
        text,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Failed to send password reset email: ${this.formatMailError(err)}`,
      );
      throw err;
    }
  }

  async sendInviteEmail(params: SendInviteEmailParams): Promise<void> {
    if (this.isMailDisabled()) {
      return;
    }

    const baseUrl = this.config
      .getOrThrow<string>('INVITE_APP_BASE_URL')
      .replace(/\/$/, '');
    const acceptUrl = `${baseUrl}/accept-invite?token=${encodeURIComponent(params.inviteToken)}`;
    const from = this.getFromAddress();
    const subject = `You're invited to join ${params.organizationName}`;
    const text = [
      `You've been invited to join ${params.organizationName}.`,
      '',
      `Accept your invite by opening this link (or paste it into your browser):`,
      acceptUrl,
      '',
      'This link expires in 7 days.',
    ].join('\n');
    const html = `
<p>You've been invited to join <strong>${escapeHtml(params.organizationName)}</strong>.</p>
<p><a href="${escapeHtml(acceptUrl)}">Accept invitation</a></p>
<p>If the link does not work, copy and paste this URL into your browser:</p>
<p>${escapeHtml(acceptUrl)}</p>
<p>This link expires in 7 days.</p>
`.trim();

    const transporter = this.getTransporter();
    try {
      await transporter.sendMail({
        from,
        to: params.to,
        subject,
        text,
        html,
      });
    } catch (err) {
      this.logger.error(
        `Failed to send invite email: ${this.formatMailError(err)}`,
      );
      throw err;
    }
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

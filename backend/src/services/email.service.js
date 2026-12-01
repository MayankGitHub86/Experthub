import config from '../config/environment.js';
import { logger } from '../utils/logger.js';

/**
 * Transactional email delivery service.
 * Uses SendGrid v3 API when SENDGRID_API_KEY is configured.
 * Reports EMAIL_PROVIDER_NOT_CONFIGURED honestly when no provider key exists.
 */
class EmailService {
  isConfigured() {
    return Boolean(config.email?.sendgrid?.apiKey && config.email.sendgrid.apiKey !== 'test-key');
  }

  async sendMail({ to, subject, text, html }) {
    if (!this.isConfigured()) {
      logger.warn('Email delivery skipped: SENDGRID_API_KEY not configured', { to, subject });
      return { sent: false, reason: 'EMAIL_PROVIDER_NOT_CONFIGURED' };
    }

    const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.email.sendgrid.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: to }] }],
        from: { email: config.email.from },
        subject,
        content: [
          { type: 'text/plain', value: text },
          ...(html ? [{ type: 'text/html', value: html }] : []),
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      logger.error('Email provider error', { status: response.status, errorText });
      return { sent: false, reason: `PROVIDER_HTTP_${response.status}` };
    }

    return { sent: true };
  }

  async sendVerificationEmail(to, token) {
    const verifyUrl = `${config.frontendUrl}/verify-email?token=${encodeURIComponent(token)}`;
    return this.sendMail({
      to,
      subject: 'Verify your ExpertHub email address',
      text: `Verify your ExpertHub email by visiting: ${verifyUrl}`,
      html: `<p>Verify your ExpertHub email address by clicking <a href="${verifyUrl}">here</a>.</p>`,
    });
  }

  async sendPasswordResetEmail(to, token) {
    const resetUrl = `${config.frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;
    return this.sendMail({
      to,
      subject: 'Reset your ExpertHub password',
      text: `Reset your ExpertHub password (valid for 1 hour): ${resetUrl}`,
      html: `<p>Reset your ExpertHub password (valid for 1 hour) by clicking <a href="${resetUrl}">here</a>.</p>`,
    });
  }
}

export default new EmailService();

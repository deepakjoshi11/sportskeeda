import nodemailer from 'nodemailer';

export const ownerRecoveryEmail = process.env.SK_RECOVERY_EMAIL?.trim();
const { SK_SMTP_HOST: host, SK_SMTP_USER: user, SK_SMTP_PASSWORD: pass, SK_SMTP_FROM: from } = process.env;
const port = Number(process.env.SK_SMTP_PORT || 587);
const transport = host && user && pass && from && [465, 587, 2525].includes(port) && nodemailer.createTransport({
  host, port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass },
  connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 12000,
});
export const recoveryAvailable = Boolean(transport);
export async function sendRecoveryCode(recipient, username, code) {
  if (!transport) throw Error('SMTP is not configured.');
  await transport.sendMail({
    from, to: { address: recipient, name: "" }, subject: 'Sports Keeda CMS recovery code',
    text: `A password reset was requested for CMS account ${username}. Your code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`,
  });
}

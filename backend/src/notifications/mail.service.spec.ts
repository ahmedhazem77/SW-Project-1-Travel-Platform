import { jest } from '@jest/globals';
import { MailService } from './mail.service';

type SendMail = (opts: Record<string, unknown>) => Promise<unknown>;

class TestMailService extends MailService {
  sendMail = jest.fn<SendMail>(async () => ({}));
  protected buildTransport() {
    return { sendMail: (o: Record<string, unknown>) => this.sendMail(o) };
  }
}

describe('MailService', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('sends with from/to/subject/text when SMTP is configured', async () => {
    process.env.SMTP_HOST = 'smtp.test';
    process.env.SMTP_FROM = 'noreply@test.com';
    const mail = new TestMailService();
    await mail.send('a@b.com', 'Hi', 'Body');
    expect(mail.sendMail).toHaveBeenCalledWith({
      from: 'noreply@test.com',
      to: 'a@b.com',
      subject: 'Hi',
      text: 'Body',
    });
  });

  it('does nothing and does not throw when SMTP_HOST is unset', async () => {
    delete process.env.SMTP_HOST;
    const mail = new TestMailService();
    await expect(mail.send('a@b.com', 'Hi', 'Body')).resolves.toBeUndefined();
    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('swallows transport errors', async () => {
    process.env.SMTP_HOST = 'smtp.test';
    const mail = new TestMailService();
    mail.sendMail.mockRejectedValue(new Error('smtp down'));
    await expect(mail.send('a@b.com', 'Hi', 'Body')).resolves.toBeUndefined();
  });
});

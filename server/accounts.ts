import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt) as (value: string, salt: string, length: number) => Promise<Buffer>;
const token = () => randomBytes(32).toString('hex');
const minute = 60000;
type Channel = 'email' | 'phone';
type Account = { email: string; phone: string; salt: string; hash: Buffer; version: number };

export async function deliver(channel: Channel, to: string, otp: string) {
  const { RESEND_API_KEY, OTP_FROM_EMAIL, TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: secret, TWILIO_FROM_NUMBER: from } = process.env;
  const text = 'Your Stock ERP password reset code is ' + otp + '. It expires in 5 minutes. Do not share it.';
  const options = { method: 'POST', signal: AbortSignal.timeout(12000) };
  if (channel === 'email' && RESEND_API_KEY && OTP_FROM_EMAIL) {
    return fetch('https://api.resend.com/emails', {
      ...options, headers: { Authorization: 'Bearer ' + RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: OTP_FROM_EMAIL, to: [to], subject: 'Stock ERP password reset', text }),
    });
  }
  if (channel === 'phone' && sid && secret && from) {
    return fetch('https://api.twilio.com/2010-04-01/Accounts/' + sid + '/Messages.json', {
      ...options, headers: { Authorization: 'Basic ' + Buffer.from(sid + ':' + secret).toString('base64') },
      body: new URLSearchParams({ From: from, To: to, Body: text }),
    });
  }
  return null;
}

export function accountRouter(db: DatabaseSync, send = deliver) {
  db.exec('CREATE TABLE IF NOT EXISTS accounts(email TEXT PRIMARY KEY, phone TEXT, salt TEXT, hash BLOB, version INTEGER DEFAULT 1)');
  const find = (email: string) => db.prepare('SELECT * FROM accounts WHERE email=?').get(email) as Account | undefined;
  type Ticket = { email: string; version: number; expires: number; kind: string; otp?: string; attempts: number };
  const tickets = new Map<string, Ticket>();
  const limits = new Map<string, { count: number; expires: number }>();
  setInterval(() => {
    for (const collection of [limits, tickets]) {
      for (const [key, value] of collection) if (value.expires <= Date.now()) collection.delete(key);
    }
  }, minute).unref();

  function limited(key: string, max: number, minutes: number) {
    let limit = limits.get(key);
    if (!limit || limit.expires <= Date.now()) {
      limit = { expires: Date.now() + minutes * minute, count: 0 };
      limits.set(key, limit);
    }
    return ++limit.count > max;
  }
  function issue(account: Account, kind: string, minutes: number, otp?: string) {
    const id = token();
    tickets.set(id, { email: account.email, version: account.version, kind, otp, attempts: 0, expires: Date.now() + minutes * minute });
    return id;
  }
  function valid(id: string, kind: string) {
    const ticket = tickets.get(id);
    return ticket && ticket.kind === kind && ticket.expires > Date.now() &&
      find(ticket.email)?.version === ticket.version ? ticket : undefined;
  }

  const router = express.Router();
  router.post('/auth/:action', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const fail = (error: string, status = 400) => { res.status(status).json({ error }); };
    const action = req.params.action;
    const input = (key: string): string => typeof req.body?.[key] === 'string' ? req.body[key] : '';
    const email = input('email').trim().toLowerCase();
    const phone = input('phone').replace(/[ ()-]/g, '');
    const password = input('password');
    const id = input('ticket');
    const session = req.get('authorization')?.replace(/^Bearer /, '') || '';
    const ok = (data = {}) => { res.json(data); };
    if (action === 'logout') {
      tickets.delete(session);
      return ok();
    }
    if (action === 'session') return ok({ active: !!valid(session, 'session') });
    const slow = () => fail('Too many attempts. Please try again later.', 429);
    if (limited('ip:' + req.ip, 60, 5)) return slow();
    if (password.length > 256 || email.length > 254) return fail('Input too long.');
    if (action === 'register' || action === 'reset') {
      if (password.length < 8) return fail('Use at least 8 characters.');
      const grant = valid(id, 'reset');
      if (action === 'reset') {
        if (!grant) return fail('Reset expired. Start again.');
        if (password !== input('confirm')) return fail('Passwords do not match.');
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+[1-9]\d{7,14}$/.test(phone)) {
        return fail('Enter a valid email and phone with country code, such as +91.');
      }
      const salt = token();
      const hash = await derive(password, salt, 64);
      if (action === 'register') {
        const result = db.prepare('INSERT OR IGNORE INTO accounts(email,phone,salt,hash) VALUES(?,?,?,?)').run(email, phone, salt, hash);
        if (!result.changes) return fail('Email already registered.');
      } else if (grant) {
        if (!valid(id, 'reset')) return fail('Reset expired. Start again.');
        db.prepare('UPDATE accounts SET salt=?,hash=?,version=version+1 WHERE email=?').run(salt, hash, grant.email);
        for (const [key, t] of tickets) if (t.email === grant.email) tickets.delete(key);
      }
      return ok();
    }
    if (action === 'verify') {
      const challenge = valid(id, 'otp');
      if (!challenge) return fail('Code expired. Request another code.');
      if (++challenge.attempts >= 5) tickets.delete(id);
      if (challenge.otp !== input('otp')) return fail('Incorrect code. After five attempts request a new code.');
      tickets.delete(id);
      return ok({ ticket: issue(find(challenge.email)!, 'reset', 5) });
    }
    const account = find(email);
    if (action === 'login') {
      if (limited('login:' + email, 15, 5)) return slow();
      const hash = await derive(password, account?.salt || token(), 64);
      if (!account || !timingSafeEqual(hash, account.hash)) return fail('Incorrect email or password.');
      return ok({ session: issue(account, 'session', 720) });
    }
    if (!account) return fail('Account not found. Check the registered email.');
    if (action === 'lookup') {
      const [name, domain] = email.split('@');
      const masked = name.length <= 3 ? name : name.slice(0, 2) + '*'.repeat(name.length - 3) + name.slice(-1);
      const phone = account.phone ? '*'.repeat(account.phone.length - 4) + account.phone.slice(-3) : '';
      return ok({ email: masked + '@' + domain, phone });
    }
    if (action !== 'send') return fail('Invalid request.');
    const channel = input('channel');
    if (channel !== 'phone' && channel !== 'email') return fail('Choose email or phone.');
    const destination = account[channel];
    if (!destination) return fail('This recovery option is unavailable.');
    if (destination !== (channel === 'email' ? input('contact').trim().toLowerCase() : input('contact').replace(/[ ()-]/g, '')))
      return fail('Details do not match the selected contact.');
    if (limited('send:' + destination, 1, 1) || limited('hour:' + destination, 5, 60)) return slow();
    const otp = randomInt(1000000).toString().padStart(6, '0');
    const response = await send(channel, destination, otp).catch(() => undefined);
    if (response === null) return fail('Delivery is not configured for this option.', 503);
    if (!response?.ok) return fail('Unable to send the code. Try again later.', 502);
    for (const [key, t] of tickets) if (t.email === email && t.kind === 'otp') tickets.delete(key);
    return ok({ ticket: issue(account, 'otp', 5, otp) });
  });
  router.use((req, res, next) => {
    if (valid(req.get('authorization')?.replace(/^Bearer /, '') || '', 'session')) next();
    else res.status(401).json({ error: 'Please sign in again.' });
  });
  return router;
}


import { expect, it } from 'vitest';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { accountRouter } from '../server/accounts.ts';

it.each(['email', 'phone'] as const)('resets using %s and revokes existing sessions', async channel => {
  const db = new DatabaseSync(':memory:');
  const app = express();
  const deliveries: string[][] = [];
  app.use(express.json(), accountRouter(db, async (...args) => {
    deliveries.push(args);
    return new Response();
  }));
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', () => resolve(true)));
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const account = { email: 'stockuser@example.org', phone: '+919876543210', password: 'original-pass' };
  const post = async (action: string, data = {}, session = '') => {
    const response = await fetch(url + '/auth/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session },
      body: JSON.stringify(data),
    });
    return response.json();
  };
  try {
    expect(await post('register', account)).toEqual({});
    const first = await post('login', account);
    const second = await post('login', account);
    expect((await post('session', {}, first.session)).active).toBe(true);
    const email = account.email;
    expect(await post('lookup', { email })).toEqual({ email: 'st******r@example.org', phone: '*********210' });
    expect((await post('send', { email, channel, contact: 'wrong' })).error).toBeTruthy();
    expect(deliveries).toHaveLength(0);
    const request = { email, channel, contact: account[channel] };
    const { ticket } = await post('send', request);
    expect(deliveries).toEqual([[channel, account[channel], expect.stringMatching(/^\d{6}$/)]]);
    expect((await post('send', request)).error).toBeTruthy();
    const otp = deliveries[0][2];
    expect((await post('verify', { ticket, otp: otp === '000000' ? '111111' : '000000' })).error).toBeTruthy();
    const password = 'replacement-pass';
    expect((await post('reset', { ticket, password, confirm: password })).error).toBeTruthy();
    const verified = await post('verify', { ticket, otp });
    expect((await post('verify', { ticket, otp })).error).toBeTruthy();
    expect((await post('reset', { ...verified, password, confirm: 'wrong' })).error).toBeTruthy();
    const reset = { ...verified, password, confirm: password };
    expect(await post('reset', reset)).toEqual({});
    expect((await post('reset', reset)).error).toBeTruthy();
    for (const { session } of [first, second]) expect((await post('session', {}, session)).active).toBe(false);
    expect((await post('login', account)).error).toBeTruthy();
    expect((await post('login', { email, password })).session).toBeTruthy();
  } finally {
    server.close();
    db.close();
  }
});

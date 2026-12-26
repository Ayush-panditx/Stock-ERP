import assert from 'node:assert/strict';
import { it } from 'node:test';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { accountRouter } from '../server/accounts.ts';

for (const channel of ['email', 'phone'] as const) it(`resets using ${channel} and revokes existing sessions`, async () => {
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
    assert.deepEqual(await post('register', account), {});
    const first = await post('login', account);
    const second = await post('login', account);
    assert.equal((await post('session', {}, first.session)).active, true);
    const email = account.email;
    assert.deepEqual(await post('lookup', { email }), { email: 'st******r@example.org', phone: '*********210' });
    assert.ok((await post('send', { email, channel, contact: 'wrong' })).error);
    assert.equal(deliveries.length, 0);
    const request = { email, channel, contact: account[channel] };
    const { ticket } = await post('send', request);
    assert.equal(deliveries.length, 1);
    assert.deepEqual(deliveries[0].slice(0, 2), [channel, account[channel]]);
    assert.match(deliveries[0][2], /^\d{6}$/);
    assert.ok((await post('send', request)).error);
    const otp = deliveries[0][2];
    assert.ok((await post('verify', { ticket, otp: otp === '000000' ? '111111' : '000000' })).error);
    const password = 'replacement-pass';
    assert.ok((await post('reset', { ticket, password, confirm: password })).error);
    const verified = await post('verify', { ticket, otp });
    assert.ok((await post('verify', { ticket, otp })).error);
    assert.ok((await post('reset', { ...verified, password, confirm: 'wrong' })).error);
    const reset = { ...verified, password, confirm: password };
    assert.deepEqual(await post('reset', reset), {});
    assert.ok((await post('reset', reset)).error);
    for (const { session } of [first, second]) assert.equal((await post('session', {}, session)).active, false);
    assert.ok((await post('login', account)).error);
    assert.ok((await post('login', { email, password })).session);
  } finally {
    server.close();
    db.close();
  }
});

import { Capacitor, CapacitorHttp } from '@capacitor/core';

export async function auth(action: string, data: Record<string, unknown> = {}) {
  const native = Capacitor.isNativePlatform();
  const base = native ? process.env.NEXT_PUBLIC_AUTH_URL : '';
  if (native && !base?.startsWith('https://')) throw new Error('Configure the HTTPS account server for Android.');
  const url = base + '/api/auth/' + action;
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sessionStorage.getItem('stock.session') };
  const result = native
    ? (await CapacitorHttp.post({ url, headers, data })).data
    : await (await fetch(url, { method: 'POST', headers, body: JSON.stringify(data) })).json();
  if (result.error) throw new Error(result.error);
  return result;
}

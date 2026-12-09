// Deliberately fixed to demo. No order endpoints or live base URL are imported.
export const DEMO_BASE = 'https://demo.tradelocker.com/backend-api';

export async function demoRequest(path, {method = 'GET', token, body, developerKey, fetcher = fetch} = {}) {
  if (!['/auth/jwt/token', '/auth/jwt/refresh', '/auth/jwt/all-accounts'].includes(path)) {
    throw new Error('This TradeLocker endpoint is not allowed.');
  }
  const headers = {'Accept': 'application/json'};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (developerKey) headers['tl-developer-api-key'] = developerKey;
  const response = await fetcher(DEMO_BASE + path, {method, headers, body: body ? JSON.stringify(body) : undefined,
                                                  redirect: 'error', signal: AbortSignal.timeout(8000)});
  if (!response.ok) throw Object.assign(new Error(response.status === 401 || response.status === 400
    ? 'TradeLocker demo rejected the connection details.' : 'TradeLocker demo is unavailable.'), {status: 502});
  return response.json();
}

export async function connectDemo({email, password, server}, developerKey, fetcher = fetch) {
  if (!email || !password || !server || server.length > 120) throw Object.assign(new Error('Enter demo email, password and server.'), {status: 400});
  const tokens = await demoRequest('/auth/jwt/token', {method: 'POST', body: {email, password, server}, developerKey, fetcher});
  if (!tokens.accessToken || !tokens.refreshToken) throw Object.assign(new Error('TradeLocker demo returned incomplete credentials.'), {status: 502});
  const accounts = await demoRequest('/auth/jwt/all-accounts', {token: tokens.accessToken, developerKey, fetcher});
  return {tokens, accounts};
}

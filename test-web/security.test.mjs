import test from 'node:test';
import assert from 'node:assert/strict';
import {passwordHash, verifyPassword, encrypt, decrypt, sessionCookie, requireSameOrigin} from '../worker/security.mjs';
import {connectDemo, demoRequest, DEMO_BASE} from '../worker/tradelocker.mjs';

test('password verifier accepts only the original password', async () => {
  const hash = await passwordHash('a sufficiently long password');
  assert.ok(hash.startsWith('pbkdf2-sha256x3$100000$'));
  assert.equal(await verifyPassword('a sufficiently long password', hash), true);
  assert.equal(await verifyPassword('incorrect password', hash), false);
});

test('demo tokens are encrypted for their owner and cookies are scoped', async () => {
  const secret = 'test-only-secret-with-at-least-thirty-two-characters';
  const cipher = await encrypt({refreshToken:'sensitive'}, secret, 'user-1');
  assert.equal(cipher.includes('sensitive'), false);
  assert.deepEqual(await decrypt(cipher, secret, 'user-1'), {refreshToken:'sensitive'});
  await assert.rejects(decrypt(cipher, secret, 'user-2'));
  assert.match(sessionCookie('sample'), /Secure; HttpOnly; SameSite=Strict/);
});

test('state changing requests require same origin JSON and custom header', () => {
  const request = new Request('https://apq.example/api/demo/connect', {method:'POST',
    headers:{Origin:'https://evil.example','Content-Type':'application/json','X-APQ-Request':'1'}, body:'{}'});
  assert.throws(() => requireSameOrigin(request), /Invalid request origin/);
});

test('TradeLocker connector calls demo auth and account list only', async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({url, options});
    return Response.json(url.endsWith('/token')
      ? {accessToken:'access',refreshToken:'refresh',expireDate:'2030-01-01'}
      : {accounts:[{id:42,accNum:1}]});
  };
  const result = await connectDemo({email:'demo@example.com',password:'demo-password',server:'DemoServer'},'developer-key',fakeFetch);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.url.startsWith(DEMO_BASE)));
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[1].options.headers.Authorization, 'Bearer access');
  assert.deepEqual(result.accounts.accounts[0].accNum, 1);
  await assert.rejects(demoRequest('/trade/accounts/1/orders', {fetcher:fakeFetch}), /not allowed/);
});

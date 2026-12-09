import {now, passwordHash, verifyPassword, sha, random, encrypt, readCookie, sessionCookie, requireSameOrigin} from './security.mjs';
import {connectDemo} from './tradelocker.mjs';
import {marketSnapshot} from './market.mjs';
import {paperStudy, runPaperTick} from './paper.mjs';

const reply = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), {
  status, headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
                    'X-Content-Type-Options': 'nosniff', ...headers},
});
const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
const one = (env, query, ...args) => env.DB.prepare(query).bind(...args).first();
const run = (env, query, ...args) => env.DB.prepare(query).bind(...args).run();
const safeEmail = value => String(value || '').trim().toLowerCase();

async function body(request, limit = 250_000) {
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > limit) fail(413, 'Request too large.');
  const raw = await request.text();
  if (raw.length > limit) fail(413, 'Request too large.');
  try { return JSON.parse(raw); } catch { return fail(400, 'Invalid JSON.'); }
}

async function userFromSession(request, env) {
  const token = readCookie(request);
  if (!token) return null;
  return one(env, `SELECT users.id, users.email FROM sessions
    JOIN users ON users.id=sessions.user_id WHERE token_hash=? AND expires_at>?`, await sha(token), now());
}

async function requiredUser(request, env) {
  const user = await userFromSession(request, env);
  if (!user) fail(401, 'Sign in to continue.');
  return user;
}

async function checkLoginLimit(env, identity) {
  const item = await one(env, 'SELECT failures,reset_at FROM login_limits WHERE identity=?', identity);
  if (item && item.reset_at > now() && item.failures >= 7) fail(429, 'Too many attempts. Try again later.');
}

async function failedLogin(env, identity) {
  await run(env, `INSERT INTO login_limits(identity,failures,reset_at) VALUES (?,1,?)
    ON CONFLICT(identity) DO UPDATE SET failures=CASE WHEN reset_at<? THEN 1 ELSE failures+1 END,
    reset_at=CASE WHEN reset_at<? THEN excluded.reset_at ELSE reset_at END`, identity, now() + 900, now(), now());
}

async function issueSession(env, user) {
  const token = random();
  await run(env, 'INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)',
            await sha(token), user.id, now() + 7 * 86400);
  return reply({user}, 200, {'Set-Cookie': sessionCookie(token)});
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
  if (method === 'GET' && path === '/api/me') {
    const user = await userFromSession(request, env);
    if (!user) return reply({user: null, demo: null, latest: null});
    const demo = await one(env, 'SELECT server,accounts_json,updated_at FROM demo_connections WHERE user_id=?', user.id);
    const latest = await one(env, 'SELECT id,created_at FROM research_runs WHERE user_id=? ORDER BY created_at DESC LIMIT 1', user.id);
    return reply({user, demo: demo ? {server: demo.server, accounts: JSON.parse(demo.accounts_json), updated_at: demo.updated_at} : null, latest});
  }
  if (method === 'GET' && path === '/api/research/latest') {
    const user = await requiredUser(request, env);
    const latest = await one(env, 'SELECT id,created_at,report_json FROM research_runs WHERE user_id=? ORDER BY created_at DESC LIMIT 1', user.id);
    return reply({run: latest ? {id: latest.id, created_at: latest.created_at, report: JSON.parse(latest.report_json)} : null});
  }
  if (method === 'GET' && path === '/api/market/snapshot') {
    await requiredUser(request, env);
    try { return reply(await marketSnapshot()); }
    catch { return reply({error: 'Public order books are temporarily unavailable.'}, 503); }
  }
  if (method === 'GET' && path === '/api/paper/study') {
    await requiredUser(request, env);
    try {
      return reply(await paperStudy(env, url.searchParams.get('symbol'),
        Number(url.searchParams.get('fee')), Number(url.searchParams.get('hours') || 24)));
    } catch (error) {
      if (/^Unsupported /.test(error.message)) fail(400, error.message);
      throw error;
    }
  }
  if (method !== 'POST') fail(404, 'Endpoint not found.');
  requireSameOrigin(request);
  if (path === '/api/signup') {
    const value = await body(request);
    const email = safeEmail(value.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail(400, 'Enter a valid email.');
    if (typeof value.password !== 'string' || value.password.length < 12 || value.password.length > 200) fail(400, 'Use a password of 12–200 characters.');
    await checkLoginLimit(env, `email:${email}`);
    const signupKey = `signup:${request.headers.get('CF-Connecting-IP') || 'local'}`;
    await checkLoginLimit(env, signupKey);
    const hashed = await passwordHash(value.password);
    const user = {id: crypto.randomUUID(), email};
    try {
      await run(env, 'INSERT INTO users(id,email,password_hash,created_at) VALUES (?,?,?,?)', user.id, email, hashed, now());
    } catch { fail(409, 'An account with this email already exists.'); }
    await failedLogin(env, signupKey);
    return issueSession(env, user);
  }
  if (path === '/api/login') {
    const value = await body(request);
    const email = safeEmail(value.email);
    const key = `email:${email}`;
    const ipKey = `login:${request.headers.get('CF-Connecting-IP') || 'local'}`;
    await checkLoginLimit(env, key);
    await checkLoginLimit(env, ipKey);
    const row = await one(env, 'SELECT id,email,password_hash FROM users WHERE email=?', email);
    if (!row || !await verifyPassword(value.password, row.password_hash)) {
      await failedLogin(env, key);
      await failedLogin(env, ipKey);
      fail(401, 'Incorrect email or password.');
    }
    await run(env, 'DELETE FROM login_limits WHERE identity=?', key);
    return issueSession(env, {id: row.id, email: row.email});
  }
  if (path === '/api/logout') {
    const token = readCookie(request);
    if (token) await run(env, 'DELETE FROM sessions WHERE token_hash=?', await sha(token));
    return reply({ok: true}, 200, {'Set-Cookie': sessionCookie('', 0)});
  }
  const user = await requiredUser(request, env);
  if (path === '/api/demo/connect') {
    if (!env.AP_QUANT_TOKEN_ENCRYPTION_KEY) fail(503, 'Demo connection is not configured yet.');
    const connectKey = `demo:${user.id}`;
    await checkLoginLimit(env, connectKey);
    await failedLogin(env, connectKey);
    const input = await body(request, 5000);
    const result = await connectDemo(input, env.AP_QUANT_TRADELOCKER_DEVELOPER_KEY);
    const encrypted = await encrypt(result.tokens, env.AP_QUANT_TOKEN_ENCRYPTION_KEY, user.id);
    await run(env, `INSERT INTO demo_connections(user_id,encrypted_tokens,server,accounts_json,updated_at)
      VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET encrypted_tokens=excluded.encrypted_tokens,
      server=excluded.server,accounts_json=excluded.accounts_json,updated_at=excluded.updated_at`,
      user.id, encrypted, input.server, JSON.stringify(result.accounts), now());
    return reply({ok: true, accounts: result.accounts});
  }
  if (path === '/api/demo/disconnect') {
    await run(env, 'DELETE FROM demo_connections WHERE user_id=?', user.id);
    return reply({ok: true});
  }
  if (path === '/api/research/upload') {
    const report = await body(request);
    if (report.simulation_only !== true || !report.data?.sha256 || !report.period?.start || !report.metrics?.strategy) {
      fail(400, 'Upload a report.json created by the AP Quant CLI.');
    }
    const id = crypto.randomUUID();
    await run(env, 'INSERT INTO research_runs(id,user_id,created_at,report_json) VALUES (?,?,?,?)',
              id, user.id, now(), JSON.stringify(report));
    return reply({ok: true, id});
  }
  fail(404, 'Endpoint not found.');
}

export default {
  async fetch(request, env) {
    try { return await route(request, env); }
    catch (error) {
      if (!error.status || error.status >= 500) console.error('AP Quant request failed:', error.message);
      return reply({error: error.status && error.status < 500 ? error.message : 'Service temporarily unavailable.'}, error.status || 500);
    }
  },
  async scheduled(_controller, env) {
    try { await runPaperTick(env); }
    catch (error) { console.error('AP Quant paper tick failed:', error); throw error; }
  },
};

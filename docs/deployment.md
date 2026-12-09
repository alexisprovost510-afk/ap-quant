# Deployment plan

AP Quant is separate from AP Clip Studio and uses its own Cloudflare Worker and D1 database. Do not share cookies, databases, or broker credentials across products. Account signup, login, logout and research upload were tested locally. A real TradeLocker demo connection still needs an eligible demo account and a deployed encryption secret before it can be marked verified.

## Cloudflare setup

1. Run `npm install` in this repository.
2. Log in to your Cloudflare account with `npx wrangler login`.
3. Create a separate database with `npx wrangler d1 create ap-quant-db`, then replace the placeholder `database_id` in `wrangler.jsonc` with the returned ID.
4. Apply `npx wrangler d1 execute ap-quant-db --remote --file worker/schema.sql`.
5. Set the encryption secret: `npx wrangler secret put AP_QUANT_TOKEN_ENCRYPTION_KEY`. Enter a new random value of at least 32 characters in the prompt. Do not paste it into chat or a tracked file.
6. Run `npx wrangler deploy`. Test signup, sign-in, report import, demo account connection, and disconnect on the deployed HTTPS domain.

Do not attach the AP Clip Studio D1 database or copy its secrets. Keep the `__Host-apq-session` cookie name separate.

Set `AP_QUANT_TOKEN_ENCRYPTION_KEY` as a Cloudflare secret with at least 32 random characters. It encrypts TradeLocker demo tokens at rest. Add `AP_QUANT_TRADELOCKER_DEVELOPER_KEY` if TradeLocker grants one for multi-user API usage. Never expose these in browser code or a repository.

The TradeLocker demo connect form sends the user's demo email, password, and server over HTTPS directly to the Worker. The Worker exchanges them for tokens and discards the password. The refresh token is encrypted before D1 storage. No live TradeLocker endpoint or order endpoint is called.

TradingView is planned as an **alert source**, not account login. Its webhook receiver must validate origin and a per-user capability token before accepting an alert; alerts are research events only and cannot place orders. Do not put credentials in TradingView alert bodies.

Public GitHub publication should follow a secret scan and deployment testing. The initial documented backtest is a sourced local simulation, not an independent audit. No performance result should be presented as live or independently verified.


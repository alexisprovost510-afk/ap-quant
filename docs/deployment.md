# Deployment

AP Quant is live at <https://ap-quant.apclipstudio.workers.dev>. It uses the `ap-quant` Worker and its own `ap-quant-db` D1 database, separate from AP Clip Studio. Account signup, login, logout and research upload were checked against the deployed site on 2026-12-09; the temporary account and report were removed afterward. A real TradeLocker demo connection still needs an eligible demo account before it can be marked verified.

On 2026-12-09, the liquidity radar fetched public Kraken Level 2 books for four CAD pairs on the hosted Worker. The signed-in UI displayed sourced spreads, depth, break-even maker fees and modeled net quote edge. Starting the paper maker showed two-sided quotes when a pair qualified; raising the fee scenario removed eligibility and reset the local paper session. The synthetic QA account was deleted afterward. No exchange fill, live order or realized return was verified.

## Cloudflare setup

The D1 binding is recorded in `wrangler.jsonc`, the schema in `worker/schema.sql` has been applied remotely, and `AP_QUANT_TOKEN_ENCRYPTION_KEY` is set as a Worker secret. To publish later code updates, run `npx wrangler whoami` and `npx wrangler deploy` from this repository. Apply future D1 migrations before deploying code that requires them.

For a new Cloudflare account, create a separate D1 database, update its ID in `wrangler.jsonc`, apply `worker/schema.sql`, and set a new random `AP_QUANT_TOKEN_ENCRYPTION_KEY` secret of at least 32 characters. Do not paste the secret into chat or a tracked file.

Do not attach the AP Clip Studio D1 database or copy its secrets. Keep the `__Host-apq-session` cookie name separate.

Set `AP_QUANT_TOKEN_ENCRYPTION_KEY` as a Cloudflare secret with at least 32 random characters. It encrypts TradeLocker demo tokens at rest. Add `AP_QUANT_TRADELOCKER_DEVELOPER_KEY` if TradeLocker grants one for multi-user API usage. Never expose these in browser code or a repository.

The TradeLocker demo connect form sends the user's demo email, password, and server over HTTPS directly to the Worker. The Worker exchanges them for tokens and discards the password. The refresh token is encrypted before D1 storage. No live TradeLocker endpoint or order endpoint is called.

TradingView is planned as an **alert source**, not account login. Its webhook receiver must validate origin and a per-user capability token before accepting an alert; alerts are research events only and cannot place orders. Do not put credentials in TradingView alert bodies.

Public GitHub publication should follow a secret scan and deployment testing. The initial documented backtest is a sourced local simulation, not an independent audit. No performance result should be presented as live or independently verified.


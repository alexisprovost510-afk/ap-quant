const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const pct = value => typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(2)}%` : '—';
const money = value => typeof value === 'number' && Number.isFinite(value) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(value) : '—';
let me = null, report = null, page = 'overview', signup = false;
const authScenes = [...document.querySelectorAll('.auth-scene')];
const authDots = [...document.querySelectorAll('.auth-dot')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let sceneIndex = 0, scenePaused = reducedMotion.matches, sceneTimer;

function scheduleScene() {
  clearTimeout(sceneTimer);
  if (scenePaused || document.hidden || $('authScreen').classList.contains('hidden')) return;
  sceneTimer = setTimeout(() => showScene((sceneIndex + 1) % authScenes.length), 5000);
}
function showScene(next) {
  sceneIndex = next;
  authScenes.forEach((scene, index) => scene.classList.toggle('is-current', index === next));
  authDots.forEach((dot, index) => dot.setAttribute('aria-pressed', String(index === next)));
  scheduleScene();
}
function updateSceneMotion() {
  const label = scenePaused ? 'Play background images' : 'Pause background images';
  $('authMotion').textContent = scenePaused ? 'Play' : 'Pause';
  $('authMotion').setAttribute('aria-label', label);
  $('authMotion').setAttribute('aria-pressed', String(scenePaused));
}
authDots.forEach((dot, index) => dot.addEventListener('click', () => showScene(index)));
$('authMotion').addEventListener('click', () => { scenePaused = !scenePaused; updateSceneMotion(); scheduleScene(); });
document.addEventListener('visibilitychange', scheduleScene);
reducedMotion.addEventListener('change', event => { scenePaused = event.matches; updateSceneMotion(); scheduleScene(); });
updateSceneMotion();

async function api(path, method = 'GET', data) {
  const response = await fetch(path, {method, credentials:'same-origin', headers: method === 'POST'
    ? {'Content-Type':'application/json','X-APQ-Request':'1'} : {}, body: method === 'POST' ? JSON.stringify(data || {}) : undefined});
  const output = await response.json();
  if (!response.ok) throw new Error(output.error || 'Request failed.');
  return output;
}

function showAuth() {
  $('authScreen').classList.remove('hidden'); $('terminal').classList.add('hidden');
  $('authBackdrop').classList.remove('hidden'); document.body.classList.add('auth-view'); scheduleScene();
  $('userBadge').classList.add('hidden'); $('logout').classList.add('hidden');
}
function showTerminal() {
  $('authScreen').classList.add('hidden'); $('terminal').classList.remove('hidden');
  $('authBackdrop').classList.add('hidden'); document.body.classList.remove('auth-view'); clearTimeout(sceneTimer);
  $('userBadge').textContent = me.user.email; $('userBadge').classList.remove('hidden'); $('logout').classList.remove('hidden');
  render();
}
function empty(title, description, action = '') {
  return `<div class="empty"><span class="empty-icon">⌁</span><strong>${esc(title)}</strong><p>${esc(description)}</p>${action}</div>`;
}
function tile(label, value, sub) {
  return `<div class="panel tile"><div class="tile-label">${esc(label)}</div><div class="tile-value">${esc(value)}</div><div class="tile-sub">${esc(sub)}</div></div>`;
}
function section(title, tag='') {return `<div class="section-title"><h2>${esc(title)}</h2><span>${esc(tag)}</span></div>`;}
function metric(label, value) {return `<div class="metric-row"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;}
const fixed = (value, digits = 2) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—';
const signed = value => typeof value === 'number' && Number.isFinite(value) ? `${value > 0 ? '+' : ''}${pct(value)}` : '—';
const tone = value => typeof value === 'number' ? (value < 0 ? 'negative' : value > 0 ? 'positive' : '') : '';
function kpi(label, value, detail, valueTone = '') {
  return `<div class="desk-kpi"><div class="desk-kpi-label">${esc(label)}</div><strong class="${esc(valueTone)}">${esc(value)}</strong><span>${esc(detail)}</span></div>`;
}
function lineChart(points) {
  if (!Array.isArray(points) || points.length < 2) return empty('No chart data','Import a new CLI report to see the historical equity curve.');
  const keys = ['strategy','SPY','QQQ'];
  const values = points.flatMap(point => keys.map(key => Number(point[key]))).filter(Number.isFinite);
  if (!values.length) return empty('No chart data','The imported report has no usable equity series.');
  const low = Math.floor(Math.min(...values) / 50) * 50;
  const high = Math.ceil(Math.max(...values) / 50) * 50 || 100;
  const width = 820, height = 300, left = 55, top = 20, innerW = 730, innerH = 232;
  const x = index => left + index / Math.max(1, points.length - 1) * innerW;
  const y = value => top + innerH - (value - low) / Math.max(1, high - low) * innerH;
  const grid = Array.from({length:5}, (_, i) => {
    const value = low + (high - low) * i / 4;
    const py = y(value);
    return `<line class="chart-grid" x1="${left}" y1="${py}" x2="${left+innerW}" y2="${py}"/><text class="chart-axis" x="${left-12}" y="${py+4}" text-anchor="end">${fixed(value,0)}</text>`;
  }).join('');
  const paths = keys.map(key => `<polyline class="chart-line ${key.toLowerCase()}" points="${points.map((point,index) => `${x(index).toFixed(1)},${y(Number(point[key])).toFixed(1)}`).join(' ')}"/>`).join('');
  const labels = [points[0], points[Math.floor((points.length-1)/2)], points.at(-1)].map((point,index) => `<text class="chart-axis" x="${[left,left+innerW/2,left+innerW][index]}" y="${top+innerH+29}" text-anchor="${['start','middle','end'][index]}">${esc(point.date?.slice(0,7) || '')}</text>`).join('');
  return `<div class="chart-wrap"><div class="chart-top"><div><span class="tile-label">GROWTH OF $100</span><h2>Strategy vs benchmarks</h2></div><div class="legend"><span class="strategy-key">Strategy</span><span class="spy-key">SPY</span><span class="qqq-key">QQQ</span></div></div><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Historical simulated strategy equity compared with SPY and QQQ, normalized to 100">${grid}${paths}${labels}</svg><div class="chart-foot">Monthly observations · adjusted closes · simulation only</div></div>`;
}
function rankingsTable(items, limit = 7) {
  if (!Array.isArray(items) || !items.length) return empty('No rankings yet','Import a research report to inspect factor scores.');
  return `<div class="table-wrap"><table><thead><tr><th>RANK</th><th>ASSET</th><th>SECTOR</th><th class="right">SCORE</th></tr></thead><tbody>${items.slice(0,limit).map((item,index)=>`<tr><td class="muted mono">${String(index+1).padStart(2,'0')}</td><td class="ticker">${esc(item.symbol)}</td><td>${esc(item.sector)}</td><td class="right mono">${fixed(item.score,3)}</td></tr>`).join('')}</tbody></table></div>`;
}
function tradesTable(items, limit = 8) {
  if (!Array.isArray(items) || !items.length) return empty('No simulated trades','Trade events appear after a research run is imported.');
  return `<div class="table-wrap"><table><thead><tr><th>FILL DATE</th><th>SYMBOL</th><th>SIDE</th><th class="right">WEIGHT Δ</th><th class="right">EST. COST</th></tr></thead><tbody>${items.slice(-limit).reverse().map(item=>`<tr><td class="mono muted">${esc(item.fill_date)}</td><td class="ticker">${esc(item.symbol)}</td><td><span class="side ${item.weight_change >= 0 ? 'buy' : 'sell'}">${item.weight_change >= 0 ? 'ADD' : 'REDUCE'}</span></td><td class="right mono ${tone(item.weight_change)}">${signed(item.weight_change)}</td><td class="right mono">${money(item.estimated_cost)}</td></tr>`).join('')}</tbody></table></div>`;
}
function demoAccountsTable(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.accounts) ? raw.accounts : Array.isArray(raw?.d) ? raw.d : [];
  if (!list.length) return '<p class="small">Demo account linked. No account rows were returned yet.</p>';
  return `<div class="table-wrap"><table><thead><tr><th>ACCOUNT</th><th>LABEL</th><th class="right">ACC NUM</th></tr></thead><tbody>${list.map(item=>`<tr><td class="ticker">${esc(item.id ?? item.accountId ?? '—')}</td><td>${esc(item.name ?? item.accountName ?? item.server ?? 'TradeLocker demo')}</td><td class="right mono">${esc(item.accNum ?? '—')}</td></tr>`).join('')}</tbody></table></div>`;
}
function statusTile() {
  return `<div class="panel wide-card"><div class="tile-label">TRADELOCKER DEMO</div><h2>${me.demo ? 'Demo account connected' : 'Connect your demo account'}</h2>
    <p class="small">${me.demo ? `Server: ${esc(me.demo.server)} · Connected ${new Date(me.demo.updated_at*1000).toLocaleDateString()}` : 'Link a TradeLocker demo account to inspect its account list. This workspace cannot send orders.'}</p>
    ${me.demo ? `<div class="notice">Demo account details are read only. Order submission is disabled.</div>${demoAccountsTable(me.demo.accounts)}<button id="disconnectDemo" class="muted-button">Disconnect demo</button>`
      : `<form id="connectForm" class="connect-form"><label>Demo email<input name="email" type="email" required autocomplete="off"></label><label>Demo password<input name="password" type="password" required autocomplete="off"></label><label>Broker server<input name="server" required autocomplete="off"></label><button class="primary" type="submit">Connect demo</button></form><div class="notice">Your TradeLocker password is used only for token exchange. A demo login is required; live credentials cannot connect here.</div>`}
    <p id="connectError" class="error" role="status"></p></div>`;
}
function overview() {
  if (!report) return `<div class="desk-banner"><span class="signal-light"></span> RESEARCH DESK <span class="desk-banner-sep">/</span> NO RUN LOADED <span class="desk-banner-right">ORDERS DISABLED</span></div>
    <div class="panel no-run">${empty('Your research desk is ready','Import a report generated from historical data to populate performance, risk, rankings and the equity chart.','<button class="secondary" data-go="backtests">Open backtesting →</button>')}</div>
    <div class="grid two lower-grid"><div class="panel wide-card"><div class="tile-label">DATA DISCIPLINE</div><h2>Signals after the close</h2><p class="small">Factors use completed daily bars. A rebalance signal fills at the next session close, with estimated costs and explicit risk limits.</p></div>${statusTile()}</div>`;
  const m = report.metrics.strategy, spy = report.metrics.SPY_buy_hold;
  const snap = report.snapshot || {};
  const gap = m.cagr - spy.cagr;
  const decision = snap.latest_decision;
  return `<div class="desk-banner"><span class="signal-light"></span> ETF ROTATION / RESEARCH RUN <span class="desk-banner-sep">/</span> ${esc(report.period.start)} — ${esc(report.period.end)} <span class="desk-banner-right">SIMULATION · NOT LIVE</span></div>
    <div class="kpi-strip">${kpi('SIMULATED NAV',money(snap.simulated_nav_usd),`Initial ${money(report.config?.initial_capital)}`,tone(m.total_return))}
      ${kpi('STRATEGY CAGR',pct(m.cagr),`${signed(m.total_return)} total return`,tone(m.cagr))}
      ${kpi('VS SPY / YEAR',signed(gap),`SPY CAGR ${pct(spy.cagr)}`,tone(gap))}
      ${kpi('MAX DRAWDOWN',pct(m.max_drawdown),`Risk limit ${pct(report.config?.risk?.max_drawdown)}`,tone(m.max_drawdown))}</div>
    <div class="desk-main"><div class="panel chart-panel">${lineChart(report.equity_chart)}</div><div class="panel risk-panel"><div class="panel-heading"><div><span class="tile-label">RISK MONITOR</span><h2>Strategy controls</h2></div><span class="status-pill">RESEARCH</span></div>
      ${metric('Gross exposure',pct(snap.gross_exposure))}${metric('Cash allocation',pct(snap.cash_weight))}${metric('Latest regime',decision ? (decision.risk?.regime_on ? 'RISK ON' : 'RISK OFF') : '—')}${metric('Drawdown at signal',decision ? pct(decision.risk?.drawdown) : '—')}${metric('Orders submitted','0')}
      <div class="risk-foot">As of ${esc(snap.as_of || report.period.end)} · Model values only</div></div></div>
    <div class="desk-bottom"><div class="panel"><div class="panel-heading pad"><div><span class="tile-label">CROSS-SECTION</span><h2>Factor ranking</h2></div><span class="subtle">${esc(snap.as_of || '')}</span></div>${rankingsTable(snap.rankings,6)}</div>
      <div class="panel"><div class="panel-heading pad"><div><span class="tile-label">EXECUTION LOG</span><h2>Recent simulated changes</h2></div><span class="subtle">NO BROKER ORDERS</span></div>${tradesTable(snap.recent_simulated_trades,6)}</div></div>
    <div class="research-disclaimer">Source: ${esc(report.data?.provider)} · Uploaded research simulation. Data and performance have not been independently audited.</div>`;
}
function research() {
  const weights = report?.config?.strategy?.factor_weights;
  const labels = {'momentum_3m':'3-month momentum','momentum_6m':'6-month momentum','momentum_12m':'12-month momentum',relative_strength:'Relative strength',trend:'20 / 50 / 200-day trend',rsi:'RSI',low_volatility:'Low volatility',volume:'Trading volume',risk_adjusted_momentum:'Risk-adjusted momentum'};
  return `<div class="desk-banner"><span class="signal-light"></span> FACTOR RESEARCH <span class="desk-banner-sep">/</span> ${esc(report?.snapshot?.as_of || 'AWAITING DATA')} <span class="desk-banner-right">POINT-IN-TIME MODEL</span></div>
    <div class="desk-bottom research-grid"><div class="panel"><div class="panel-heading pad"><div><span class="tile-label">RANKED UNIVERSE</span><h2>Relative factor strength</h2></div><span class="subtle">SCORE / 1.000</span></div>${rankingsTable(report?.snapshot?.rankings,14)}</div>
    <div class="panel wide-card"><span class="tile-label">MODEL COMPOSITION</span><h2>Factor weights</h2><p class="small">Daily cross-sectional percentile ranks. A higher score is a model ranking, not a forecast of return.</p>${weights ? Object.entries(weights).map(([k,v]) => `<div class="factor-row"><span>${esc(labels[k] || k)}</span><b class="mono">${pct(v)}</b></div><div class="bar"><progress max="0.20" value="${Math.min(0.20,Math.max(0,Number(v)||0))}"></progress></div>`).join('') : empty('No factor configuration','Import a CLI report to inspect this run’s settings.')}</div></div>
    <div class="panel wide-card lower-grid"><span class="tile-label">RESEARCH METHOD</span><h2>How scores become allocations</h2><div class="process-row"><span>01 · DATA</span><span>Adjusted daily ETF closes and volume</span><span>02 · SIGNAL</span><span>Momentum, trend, strength and volatility ranks</span><span>03 · RISK</span><span>Position, sector, regime and drawdown caps</span><span>04 · FILL</span><span>Next session close, with costs</span></div><p class="small">All scores use information available at the completed bar. The fixed ETF list still carries selection bias.</p></div>`;
}
function backtests() {
  const m = report?.metrics || {};
  return `<div class="import-bar panel"><div><span class="tile-label">RUN ARCHIVE</span><h2>${report ? `${esc(report.period.start)} → ${esc(report.period.end)}` : 'No report imported'}</h2><p class="small">CLI output · source checksum retained · local research simulation</p></div><div><input id="reportFile" class="file-input" type="file" accept=".json,application/json"><button id="uploadReport" class="secondary">Import report.json</button><p id="uploadError" class="error" role="status"></p></div></div>
    ${report ? `<div class="kpi-strip lower-grid">${kpi('TOTAL RETURN',pct(m.strategy?.total_return),'Strategy, cost adjusted',tone(m.strategy?.total_return))}${kpi('CAGR',pct(m.strategy?.cagr),'Geometric annualized',tone(m.strategy?.cagr))}${kpi('SHARPE',fixed(m.strategy?.sharpe_zero_rf),'Zero risk-free rate')}${kpi('MAX DRAWDOWN',pct(m.strategy?.max_drawdown),'Peak to trough','negative')}</div>
      <div class="panel chart-panel lower-grid">${lineChart(report.equity_chart)}</div>
      <div class="desk-bottom lower-grid"><div class="panel"><div class="panel-heading pad"><div><span class="tile-label">BENCHMARKS</span><h2>Comparable results</h2></div><span class="subtle">ADJUSTED CLOSES</span></div><div class="table-wrap"><table><thead><tr><th>SERIES</th><th class="right">TOTAL</th><th class="right">CAGR</th><th class="right">MAX DD</th></tr></thead><tbody>${Object.entries(m).map(([key,value])=>`<tr><td class="ticker">${esc(key.replaceAll('_',' '))}</td><td class="right mono">${pct(value.total_return)}</td><td class="right mono">${pct(value.cagr)}</td><td class="right mono negative">${pct(value.max_drawdown)}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="panel wide-card"><span class="tile-label">AUDIT TRAIL</span><h2>Run provenance</h2>${metric('Data through',report.data?.last_date)}${metric('Rebalances',report.execution?.rebalance_decisions)}${metric('Est. total costs',money(report.execution?.total_estimated_cost_usd))}${metric('Orders submitted','0')}<div class="hash-line">SHA-256 · ${esc(report.data?.sha256)}</div></div></div><div class="research-disclaimer">Uploaded simulation, not independently audited. Source: ${esc(report.data?.provider)}.</div>`
      : `<div class="panel no-run lower-grid">${empty('No performance data loaded','Run the Python backtest on sourced market data and import the resulting report.json. The dashboard will remain empty until then.')}</div><div class="panel wide-card lower-grid"><span class="tile-label">CLI COMMAND</span><code>python -m ap_quant.cli backtest --config config/default.json --data data/raw/etfs.csv --output reports/runs/latest</code></div>`}`;
}
function portfolio() {
  const r = report?.config?.risk;
  const decision = report?.snapshot?.latest_decision;
  const targets = decision?.target_weights || {};
  return `<div class="desk-banner"><span class="signal-light"></span> PORTFOLIO MONITOR <span class="desk-banner-sep">/</span> ${esc(report?.snapshot?.as_of || 'AWAITING DATA')} <span class="desk-banner-right">NO ORDER ROUTING</span></div>
    <div class="desk-bottom"><div class="panel wide-card"><span class="tile-label">MODEL PORTFOLIO</span><h2>Last target allocation</h2><p class="small">Signal ${esc(decision?.signal_date || '—')} · planned fill ${esc(decision?.fill_date || '—')} · simulated weights</p>${Object.keys(targets).length ? Object.entries(targets).sort((a,b)=>b[1]-a[1]).map(([symbol,weight])=>`<div class="allocation-row"><b class="ticker">${esc(symbol)}</b><div class="allocation-track"><progress max="0.30" value="${Math.min(0.30,Math.max(0,Number(weight)||0))}"></progress></div><span class="mono">${pct(weight)}</span></div>`).join('') : empty('No target allocation','Import a backtest report to inspect the last model decision.')}<div class="notice">Targets are historical simulation output, not broker positions.</div></div>
    <div class="panel wide-card"><span class="tile-label">LIMITS</span><h2>Risk configuration</h2>${r ? `${metric('Maximum position',pct(r.max_position))}${metric('Maximum sector',pct(r.max_sector))}${metric('Target volatility',pct(r.target_volatility))}${metric('Minimum cash',pct(r.min_cash))}${metric('Drawdown kill switch',pct(r.max_drawdown))}` : empty('No risk settings','Import a research report to inspect its risk limits.')}<div class="risk-foot">Leverage disabled · stale data guard enabled</div></div></div>
    <div class="lower-grid">${statusTile()}</div>`;
}
function activity() {return `<div class="desk-banner"><span class="signal-light"></span> MODEL ACTIVITY <span class="desk-banner-sep">/</span> BACKTEST EVENTS <span class="desk-banner-right">NO EXECUTED ORDERS</span></div>
  <div class="kpi-strip">${kpi('REBALANCE DECISIONS',report?.execution?.rebalance_decisions ?? '—','Historical model decisions')}${kpi('SYMBOL EVENTS',report?.execution?.symbol_trade_events ?? '—','Simulated additions and reductions')}${kpi('ESTIMATED COST',money(report?.execution?.total_estimated_cost_usd),'Commission + slippage')}${kpi('BROKER ORDERS','0','Execution disabled')}</div>
  <div class="panel lower-grid"><div class="panel-heading pad"><div><span class="tile-label">TRADE LEDGER</span><h2>Recent simulated changes</h2></div><span class="subtle">LATEST 15 EVENTS</span></div>${tradesTable(report?.snapshot?.recent_simulated_trades,15)}</div><div class="research-disclaimer">Events are generated by the historical simulator. They are not TradeLocker fills.</div>`;}
function lab() {return `<div class="desk-banner"><span class="signal-light"></span> STRATEGY LAB <span class="desk-banner-sep">/</span> REPRODUCIBLE SETTINGS <span class="desk-banner-right">RESEARCH ONLY</span></div>
  <div class="desk-bottom"><div class="panel wide-card"><span class="tile-label">CURRENT RUN PARAMETERS</span><h2>Experiment configuration</h2>${report ? `${metric('Rebalance',report.config?.rebalance)}${metric('Top assets',report.config?.strategy?.top_n)}${metric('Commission',`${report.config?.backtest?.commission_bps} bps`)}${metric('Slippage',`${report.config?.backtest?.slippage_bps} bps`)}${metric('Source checksum',report.data?.sha256?.slice(0,16)+'…')}` : empty('No experiment loaded','Import a CLI report to inspect its exact configuration.')}<p class="small">The full parameter set and checksum are stored in the report.</p></div>
  <div class="panel wide-card"><span class="tile-label">VALIDATION STATUS</span><h2>Research controls</h2>${metric('Chronological segment',report?.chronological_last_30_percent ? 'AVAILABLE' : 'PENDING')}${metric('Bootstrap interval',report?.excess_return_uncertainty?.resamples ? `${report.excess_return_uncertainty.resamples} resamples` : 'PENDING')}${metric('Walk-forward tuning','PLANNED')}${metric('Independent data audit','PLANNED')}<div class="notice">A historical result should not be tuned repeatedly to beat a benchmark. Keep failed experiments visible.</div></div></div>`;}

const pages = {overview:['Overview','A clear view of your research workspace and demo connection.',overview],research:['Quant research','Factor logic and ETF universe.',research],backtests:['Backtesting','Reproducible simulations with explicit assumptions.',backtests],portfolio:['Portfolio','Risk guardrails and demo connection.',portfolio],activity:['Trading activity','Transparent simulation history and execution status.',activity],lab:['Strategy lab','Track assumptions and validation work.',lab]};
function render() {
  const [title,intro,view] = pages[page];
  $('crumb').textContent=title.toUpperCase();$('pageTitle').textContent=title;$('pageIntro').textContent=intro;
  document.querySelectorAll('#nav button').forEach(button=>button.classList.toggle('active',button.dataset.page===page));
  $('pageContent').innerHTML=view();
  $('connectForm')?.addEventListener('submit', connectDemoAccount);
  $('disconnectDemo')?.addEventListener('click', disconnectDemo);
  $('uploadReport')?.addEventListener('click',()=>$('reportFile').click());
  $('reportFile')?.addEventListener('change', uploadReport);
  document.querySelectorAll('[data-go]').forEach(button=>button.addEventListener('click',()=>{page=button.dataset.go;render();}));
}
async function reload() {
  me=await api('/api/me');
  if (me.user) {const latest=await api('/api/research/latest');report=latest.run?.report || null;showTerminal();}
  else {report=null;showAuth();}
}
async function connectDemoAccount(event) {
  event.preventDefault();const form=event.currentTarget,button=form.querySelector('button');button.disabled=true;$('connectError').textContent='Connecting to TradeLocker demo…';
  try {await api('/api/demo/connect','POST',Object.fromEntries(new FormData(form)));await reload();}
  catch(error){$('connectError').textContent=error.message;}finally{button.disabled=false;}
}
async function disconnectDemo(){try{await api('/api/demo/disconnect','POST');await reload();}catch(error){$('connectError').textContent=error.message;}}
async function uploadReport(event) {
  const file=event.target.files[0];if(!file)return;
  try{if(file.size>240000)throw new Error('Report is too large.');const value=JSON.parse(await file.text());await api('/api/research/upload','POST',value);await reload();}
  catch(error){$('uploadError').textContent=error.message;}
}
$('authSwitch').addEventListener('click',()=>{signup=!signup;$('authTitle').textContent=signup?'Create your account':'Sign in to your trading desk';$('authIntro').textContent=signup?'Build a private workspace for ETF research and demo account inspection.':'Open your research workspace and explore the data behind each decision.';$('authSubmit').firstChild.textContent=signup?'Create account ':'Sign in ';$('authSwitchText').textContent=signup?'Already have an account?':'New to AP Quant?';$('authSwitch').textContent=signup?'Sign in':'Create an account';$('authPassword').autocomplete=signup?'new-password':'current-password';$('authMessage').textContent='';});
$('authForm').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget,button=$('authSubmit');button.disabled=true;$('authMessage').textContent='';try{await api(signup?'/api/signup':'/api/login','POST',Object.fromEntries(new FormData(form)));form.reset();await reload();}catch(error){$('authMessage').textContent=error.message;}finally{button.disabled=false;}});
$('logout').addEventListener('click',async()=>{await api('/api/logout','POST');await reload();});
document.querySelectorAll('#nav button').forEach(button=>button.addEventListener('click',()=>{page=button.dataset.page;render();}));
$('dateStamp').textContent=new Date().toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'}).toUpperCase();
reload().catch(()=>{$('authMessage').textContent='The workspace is temporarily unavailable.';showAuth();});

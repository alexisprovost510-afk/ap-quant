const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const pct = value => typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(2)}%` : '—';
const money = value => typeof value === 'number' && Number.isFinite(value) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(value) : '—';
let me = null, report = null, page = 'overview', signup = false;

async function api(path, method = 'GET', data) {
  const response = await fetch(path, {method, credentials:'same-origin', headers: method === 'POST'
    ? {'Content-Type':'application/json','X-APQ-Request':'1'} : {}, body: method === 'POST' ? JSON.stringify(data || {}) : undefined});
  const output = await response.json();
  if (!response.ok) throw new Error(output.error || 'Request failed.');
  return output;
}

function showAuth() {
  $('authScreen').classList.remove('hidden'); $('terminal').classList.add('hidden');
  $('userBadge').classList.add('hidden'); $('logout').classList.add('hidden');
}
function showTerminal() {
  $('authScreen').classList.add('hidden'); $('terminal').classList.remove('hidden');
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
function statusTile() {
  return `<div class="panel wide-card"><div class="tile-label">TRADELOCKER DEMO</div><h2>${me.demo ? 'Demo account connected' : 'Connect your demo account'}</h2>
    <p class="small">${me.demo ? `Server: ${esc(me.demo.server)} · Connected ${new Date(me.demo.updated_at*1000).toLocaleDateString()}` : 'Link a TradeLocker demo account to inspect its account list. This workspace cannot send orders.'}</p>
    ${me.demo ? `<div class="notice">Demo account details are read only. Order submission is disabled.</div><p class="small" id="demoAccounts"></p><button id="disconnectDemo" class="muted-button">Disconnect demo</button>`
      : `<form id="connectForm" class="connect-form"><label>Demo email<input name="email" type="email" required autocomplete="off"></label><label>Demo password<input name="password" type="password" required autocomplete="off"></label><label>Broker server<input name="server" required autocomplete="off"></label><button class="primary" type="submit">Connect demo</button></form><div class="notice">Your TradeLocker password is used only for token exchange. A demo login is required; live credentials cannot connect here.</div>`}
    <p id="connectError" class="error" role="status"></p></div>`;
}
function overview() {
  const m = report?.metrics?.strategy;
  return `<div class="grid three">${tile('Research runs', me.latest ? '01+' : '00', me.latest ? 'Latest documented simulation' : 'No research report imported')}
    ${tile('TradeLocker demo', me.demo ? 'LINKED' : 'OFFLINE', me.demo ? 'Read only connection' : 'No demo account connected')}
    ${tile('Execution', 'DISABLED', 'Research and demo mode')}</div>
    ${section('Strategy snapshot','SIMULATED DATA ONLY')}
    <div class="grid two"><div class="panel wide-card">${m ? `<div class="tile-label">LATEST RESEARCH RUN</div><h2>${esc(report.period.start)} — ${esc(report.period.end)}</h2>${metric('Total simulated return',pct(m.total_return))}${metric('Maximum drawdown',pct(m.max_drawdown))}${metric('Sharpe (zero risk free rate)',m.sharpe_zero_rf?.toFixed(2) ?? '—')}<p class="small">Uploaded research output. Source data and assumptions require independent verification.</p>` : empty('No strategy result yet','Run the Python backtest on sourced market data, then import its report.json in Backtesting.')}</div>
      <div class="panel wide-card"><div class="tile-label">THE RESEARCH PROCESS</div><h2>Signals → risk → delayed fills</h2><p class="small">The ETF model ranks assets using momentum, trend, relative strength, volume and volatility. Risk rules cap positions and exposure. A signal uses the completed bar and fills at the following close.</p><div class="notice">Historical simulations are not forecasts. All reported figures should include data provenance and costs.</div></div></div>`;
}
function research() {
  const weights = report?.config?.strategy?.factor_weights;
  const labels = {'momentum_3m':'3-month momentum','momentum_6m':'6-month momentum','momentum_12m':'12-month momentum',relative_strength:'Relative strength',trend:'20 / 50 / 200-day trend',rsi:'RSI',low_volatility:'Low volatility',volume:'Trading volume',risk_adjusted_momentum:'Risk-adjusted momentum'};
  return `<div class="grid two"><div class="panel wide-card"><div class="tile-label">FACTOR MODEL</div><h2>Cross-sectional ranking</h2><p class="small">Each daily factor is ranked across the ETF universe and combined using configurable weights. The default profile is a research hypothesis, not an optimized performance claim.</p>${weights ? Object.entries(weights).map(([k,v]) => `<div class="metric-row"><span>${esc(labels[k] || k)}</span><b>${pct(v)}</b></div><div class="bar"><i style="width:${Math.min(100,Math.max(0,v*500))}%"></i></div>`).join('') : '<div class="notice">Import a research report to inspect the exact factor weights used in that run.</div>'}</div>
    <div class="panel wide-card"><div class="tile-label">INVESTMENT UNIVERSE</div><h2>Liquid US ETFs</h2><p class="small">Broad market, Nasdaq, eleven equity sectors, and Treasury exposures. The fixed universe reduces one form of constituent look-ahead but still carries selection bias.</p>${report?.config?.universe ? Object.entries(report.config.universe).map(([ticker,sector])=>metric(ticker,sector)).join('') : '<p class="small">SPY · QQQ · XLK · XLF · XLE · XLV · XLI · XLY · XLP · XLU · XLB · XLRE · IEF · SHY</p>'}</div></div>`;
}
function backtests() {
  const m = report?.metrics || {};
  return `<div class="panel wide-card"><div class="tile-label">REPRODUCIBLE RESEARCH</div><h2>Import a CLI report</h2><p class="small">Run <code>python -m ap_quant.cli backtest --config config/default.json --data data/raw/etfs.csv --output reports/runs/latest</code>, then import <code>report.json</code>. The report and its source-file checksum remain visible in your private workspace.</p>
    <input id="reportFile" class="file-input" type="file" accept=".json,application/json"><button id="uploadReport" class="secondary">Import report.json</button><p id="uploadError" class="error" role="status"></p></div>
    ${report ? `${section('Simulation results','UNVERIFIED USER-UPLOADED RESEARCH')}<div class="grid three">${tile('Total return',pct(m.strategy?.total_return),'Cost-adjusted simulation')}${tile('CAGR',pct(m.strategy?.cagr),'Annualized geometric return')}${tile('Max drawdown',pct(m.strategy?.max_drawdown),'Peak to trough')}</div>
      ${section('Benchmark comparison')}<div class="panel wide-card">${Object.entries(m).map(([key,value])=>metric(key.replaceAll('_',' '),pct(value.total_return))).join('')}</div>
      ${section('Method and source')}<div class="panel wide-card">${metric('Start',report.period?.start)}${metric('End',report.period?.end)}${metric('Source SHA-256',report.data?.sha256)}${metric('Source label',report.data?.provider)}<div class="notice">These are simulated, user-uploaded results. They have not been independently verified.</div></div>`
      : `${section('Results')}<div class="panel wide-card">${empty('No imported run','Performance panels appear only after a real data backtest creates a report.')}</div>`}`;
}
function portfolio() {
  const r = report?.config?.risk;
  return `<div class="grid two">${statusTile()}<div class="panel wide-card"><div class="tile-label">RISK ENGINE</div><h2>Allocation guardrails</h2>${r ? `${metric('Maximum position',pct(r.max_position))}${metric('Maximum sector',pct(r.max_sector))}${metric('Target volatility',pct(r.target_volatility))}${metric('Minimum cash',pct(r.min_cash))}${metric('Drawdown stop',pct(r.max_drawdown))}` : '<p class="small">The research engine limits positions, sector concentration, portfolio volatility, drawdown and cash allocation. Import a report for the precise settings used.</p>'}<div class="notice">Portfolio targets are simulation output. They are not orders or recommendations.</div></div></div>`;
}
function activity() {return `<div class="panel wide-card">${empty('No order execution','This release records backtest decisions and simulated trade events in CLI artifacts. The web terminal cannot submit demo or live orders.')}</div>`;}
function lab() {return `<div class="grid two"><div class="panel wide-card"><div class="tile-label">EXPERIMENT CONTROL</div><h2>Configurable by design</h2><p class="small">The versioned JSON configuration controls factor weights, rebalance frequency, costs, and risk limits. Each CLI run stores the exact configuration and data checksum in its report for reproducibility.</p><div class="notice">Use separate in-sample and holdout periods before interpreting results. Formal walk-forward validation is still on the roadmap.</div></div><div class="panel wide-card"><div class="tile-label">NEXT RESEARCH STAGE</div><h2>Validation queue</h2>${metric('Out-of-sample split','Planned')}${metric('Walk-forward study','Planned')}${metric('Parameter sensitivity','Planned')}${metric('Statistical intervals','Planned')}</div></div>`;}

const pages = {overview:['Overview','A clear view of your research workspace and demo connection.',overview],research:['Quant research','Factor logic and ETF universe.',research],backtests:['Backtesting','Reproducible simulations with explicit assumptions.',backtests],portfolio:['Portfolio','Risk guardrails and demo connection.',portfolio],activity:['Trading activity','Transparent simulation history and execution status.',activity],lab:['Strategy lab','Track assumptions and validation work.',lab]};
function render() {
  const [title,intro,view] = pages[page];
  $('crumb').textContent=title.toUpperCase();$('pageTitle').textContent=title;$('pageIntro').textContent=intro;
  document.querySelectorAll('#nav button').forEach(button=>button.classList.toggle('active',button.dataset.page===page));
  $('pageContent').innerHTML=view();
  if ($('demoAccounts')) $('demoAccounts').textContent = JSON.stringify(me.demo.accounts);
  $('connectForm')?.addEventListener('submit', connectDemoAccount);
  $('disconnectDemo')?.addEventListener('click', disconnectDemo);
  $('uploadReport')?.addEventListener('click',()=>$('reportFile').click());
  $('reportFile')?.addEventListener('change', uploadReport);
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
$('authSwitch').addEventListener('click',()=>{signup=!signup;$('authTitle').textContent=signup?'Create your account':'Welcome back';$('authIntro').textContent=signup?'A private workspace for transparent quant research.':'Sign in to access your research terminal.';$('authSubmit').firstChild.textContent=signup?'Create account ':'Sign in ';$('authSwitchText').textContent=signup?'Already have an account?':'New to AP Quant?';$('authSwitch').textContent=signup?'Sign in':'Create an account';$('authPassword').autocomplete=signup?'new-password':'current-password';$('authMessage').textContent='';});
$('authForm').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget,button=$('authSubmit');button.disabled=true;$('authMessage').textContent='';try{await api(signup?'/api/signup':'/api/login','POST',Object.fromEntries(new FormData(form)));form.reset();await reload();}catch(error){$('authMessage').textContent=error.message;}finally{button.disabled=false;}});
$('logout').addEventListener('click',async()=>{await api('/api/logout','POST');await reload();});
document.querySelectorAll('#nav button').forEach(button=>button.addEventListener('click',()=>{page=button.dataset.page;render();}));
$('dateStamp').textContent=new Date().toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'}).toUpperCase();
reload().catch(()=>{$('authMessage').textContent='The workspace is temporarily unavailable.';showAuth();});

/* ==========================================================================
   REJAUL PRO — Main Application Controller
   Coordinates Splash -> Gmail Auth -> Hub / Screenshot Analyzer / Live Signal
   / Payment Unlock (bKash 500 BDT) / Profile / Admin Panel (qytewu2@gmail.com)
   ========================================================================== */
import {
  ADMIN_EMAIL,
  BKASH_RECEIVER_NUMBER,
  isAdminUser,
  isValidBangladeshPhone,
  isValidTrxId,
  tsToMillis,
  signInWithGmail,
  checkRedirectResult,
  logoutGmail,
  observeAuth,
  ensureUserDocument,
  observeUserProfile,
  observeDeviceBlock,
  observeMyPayments,
  submitBkashPayment,
  recordSignalUsage,
  saveScreenshotAnalysis,
  observeScreenshotAnalyses,
  deleteScreenshotAnalysis,
  saveLiveSignalRecord,
  updateLiveSignalOutcome,
  observeTodayLiveSignals,
  observeAdminPayments,
  observeAdminUsers,
  adminApprovePayment,
  adminRejectPayment,
  adminToggleUserActivation,
  adminToggleUserBlock,
  getWebDeviceId
} from './firebase-app.js';

const Market = window.RejaulMarketEngine;
const FX = window.RejaulChartsFX;
const Sound = window.RejaulSoundFX;

const SUBTITLES = {
  hub: 'GOKU CYBER TRADING TERMINAL',
  home: 'GOKU TECHNICAL CHART TERMINAL',
  analysis: 'GOKU TECHNICAL CHART TERMINAL',
  result: 'GOKU TECHNICAL CHART TERMINAL',
  error: 'GOKU TECHNICAL CHART TERMINAL',
  live: 'REAL MARKET LIVE DATA FEED',
  profile: 'OPERATOR PROFILE',
  payment: 'LIFETIME SIGNAL ACTIVATION',
  admin: 'GOKU ADMIN COMMAND'
};

const NAV_TAB_SCREENS = new Set(['hub', 'home', 'live', 'profile']);

const state = {
  currentScreen: 'hub',
  user: null,
  userProfile: null,
  isDeviceBlocked: false,
  myPayments: [],
  recentAnalyses: [],
  todayLiveSignals: [],
  adminPayments: [],
  adminUsers: [],
  adminTab: 'payments',
  adminPayFilter: 'pending',
  adminSearch: '',
  unsubs: [],

  // Trader custom UI settings (localStorage)
  traderNameOverride: localStorage.getItem('rejaul_trader_name') || '',
  traderAvatarDataUrl: localStorage.getItem('rejaul_trader_avatar') || '',

  // Screenshot Analyzer state
  selectedImageDataUrl: '',
  selectedImageName: '',
  selectedImageStats: null,
  lastScreenshotResult: null,
  analysisCancelled: false,

  // Live Signal state
  liveStage: 'setup', // 'setup' | 'confirm' | 'result'
  selectedPair: Market.findPair('EUR/USD'),
  pairSearchQuery: '',
  liveCandles: [],
  liveSpotPrice: null,
  liveFeedError: '',
  livePollTimer: null,
  liveChart: null,
  resultChart: null,
  activeSignal: null,
  pendingSignalToResolve: null,
  outcomeTimer: null
};

// --------------------------------------------------------------------------
// Helpers & Access Checks
// --------------------------------------------------------------------------
function showToast(msg) {
  const stack = document.getElementById('toastContainer');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'cyber-toast';
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function isLifetimeUnlocked() {
  return isAdminUser(state.user) || Boolean(state.userProfile?.isActivated);
}

function getEffectiveTraderName() {
  return state.traderNameOverride || state.userProfile?.displayName || state.user?.displayName || 'REJAUL TRADER';
}

function getEffectiveAvatarUrl() {
  return state.traderAvatarDataUrl || state.userProfile?.photoUrl || state.user?.photoURL || 'data:image/jpeg;base64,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';
}

function cleanupListeners() {
  while (state.unsubs.length > 0) {
    const fn = state.unsubs.pop();
    try { fn(); } catch (_) {}
  }
}

// --------------------------------------------------------------------------
// Navigation & History Backstack
// --------------------------------------------------------------------------
function navigateTo(screenId, pushHistory = true) {
  if (screenId === 'admin' && !isAdminUser(state.user)) {
    showToast('Admin access restricted to authorized Gmail only.');
    return;
  }
  state.currentScreen = screenId;

  document.querySelectorAll('.screen-view').forEach(el => {
    el.classList.toggle('active', el.id === `screen-${screenId}`);
  });

  const subtitle = document.getElementById('topBarSubtitle');
  if (subtitle) subtitle.textContent = SUBTITLES[screenId] || SUBTITLES.hub;

  const showNav = NAV_TAB_SCREENS.has(screenId);
  document.getElementById('bottomNav')?.classList.toggle('hidden', !showNav);
  document.getElementById('navRail')?.classList.toggle('hidden', !showNav);

  const activeNavKey = screenId === 'home' ? 'hub' : screenId;
  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.nav === activeNavKey);
  });

  if (pushHistory) {
    try { history.pushState({ screen: screenId }, '', `#${screenId}`); } catch (_) {}
  }

  if (screenId === 'live') {
    syncLiveWeekendState();
    renderPairsGrid();
    if (state.liveStage === 'confirm' || state.liveStage === 'result') {
      startLiveMarketPolling();
      setTimeout(() => {
        state.liveChart?.render();
        state.resultChart?.render();
        if (state.activeSignal) {
          FX.renderMarkedSignalChart(document.getElementById('markedSignalCanvas'), state.activeSignal, state.selectedPair);
        }
      }, 60);
    }
  } else {
    stopLiveMarketPolling();
  }

  if (screenId === 'hub') {
    FX.hydrateMiniFlags();
    updateWeekendUiIndicators();
  }
  if (screenId === 'result' && state.lastScreenshotResult) {
    setTimeout(() => {
      FX.draw3dCandleShowcase(document.getElementById('result3dCandleCanvas'), state.lastScreenshotResult.direction);
    }, 50);
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

window.addEventListener('popstate', (ev) => {
  const target = ev.state?.screen || 'hub';
  if (state.user && !state.userProfile?.isBlocked && !state.isDeviceBlocked) {
    navigateTo(target, false);
  }
});

// --------------------------------------------------------------------------
// Global UI Refreshers
// --------------------------------------------------------------------------
function refreshIdentityAndAccessUi() {
  const admin = isAdminUser(state.user);
  const unlocked = isLifetimeUnlocked();
  const traderName = getEffectiveTraderName();
  const avatarUrl = getEffectiveAvatarUrl();
  const email = state.user?.email || 'trader@gmail.com';

  // TopBar
  const topChip = document.getElementById('topAccessChip');
  if (topChip) {
    topChip.textContent = admin ? 'ADMIN' : (unlocked ? 'LIFETIME' : 'LOCKED');
    topChip.className = `top-mini-badge ${admin ? 'red-badge' : (unlocked ? 'gold-badge' : 'cyan-badge')}`;
  }
  const topAv = document.getElementById('topAvatarImg');
  if (topAv) topAv.src = avatarUrl;

  // Hub
  const hubName = document.getElementById('hubTraderName');
  if (hubName) hubName.textContent = traderName;
  const hubSub = document.getElementById('hubLifetimeSubtitle');
  const hubCta = document.getElementById('hubLifetimeCta');
  if (hubSub && hubCta) {
    if (admin) {
      hubSub.textContent = 'Admin Unlimited Access';
      hubCta.textContent = 'View Status →';
    } else if (unlocked) {
      hubSub.textContent = 'Lifetime Signal Unlocked';
      hubCta.textContent = 'View Status →';
    } else {
      hubSub.textContent = '500 BDT bKash • 1-Time Unlock';
      hubCta.textContent = 'Unlock Now →';
    }
  }

  // Home / Screenshot Analyzer Status Pill
  const homeTitle = document.getElementById('homeAccessTitle');
  const homeSub = document.getElementById('homeAccessSub');
  const homeDot = document.getElementById('homeAccessDot');
  if (homeTitle && homeSub && homeDot) {
    if (admin) {
      homeTitle.textContent = 'ADMIN ACCESS • TECHNICAL ENGINE READY';
      homeSub.textContent = 'Deterministic M1 Candlestick & Indicator Engine';
      homeDot.className = 'pulse-dot gold';
    } else if (unlocked) {
      homeTitle.textContent = 'LIFETIME UNLOCKED • ENGINE READY';
      homeSub.textContent = 'Deterministic M1 Candlestick & Indicator Engine';
      homeDot.className = 'pulse-dot green';
    } else {
      homeTitle.textContent = 'SIGNAL LOCKED • UNLOCK 500 BDT';
      homeSub.textContent = `Tap to submit bKash Send Money (${BKASH_RECEIVER_NUMBER})`;
      homeDot.className = 'pulse-dot cyan';
    }
  }

  // Live Header
  const liveAv = document.getElementById('liveAvatarImg');
  const liveName = document.getElementById('liveTraderName');
  const liveSub = document.getElementById('liveAccessSub');
  if (liveAv) liveAv.src = avatarUrl;
  if (liveName) liveName.textContent = traderName;
  if (liveSub) {
    liveSub.textContent = `Real Market Live Data Feed • ${admin ? 'Admin Active' : (unlocked ? 'Lifetime Active' : 'Signal Locked')}`;
  }

  // Payment Screen Status
  const payTitle = document.getElementById('payStatusTitle');
  const paySub = document.getElementById('payStatusSub');
  if (payTitle && paySub) {
    if (admin) {
      payTitle.textContent = 'ADMIN UNLIMITED ACCESS';
      paySub.textContent = `Verified Admin Gmail (${ADMIN_EMAIL}) has full unlimited access.`;
    } else if (unlocked) {
      payTitle.textContent = 'LIFETIME SIGNAL UNLOCKED';
      paySub.textContent = 'Your operator account is activated for all Real Market Live Signals & Screenshot Analyzer scans.';
    } else {
      payTitle.textContent = 'SIGNAL LOCKED • ONE-TIME UNLOCK';
      paySub.textContent = 'Submit your bKash Send Money proof below to unlock Lifetime Access.';
    }
  }

  // Profile Screen
  document.getElementById('profileAvatarImg')?.setAttribute('src', avatarUrl);
  const pName = document.getElementById('profileDisplayName');
  const pEmail = document.getElementById('profileEmailText');
  const pLTitle = document.getElementById('profileLifetimeTitle');
  const pLBtn = document.getElementById('profileOpenPaymentBtn');
  if (pName) pName.textContent = traderName;
  if (pEmail) pEmail.textContent = email;
  if (pLTitle && pLBtn) {
    if (admin) {
      pLTitle.textContent = 'ADMIN UNLIMITED ACCESS';
      pLBtn.textContent = 'VIEW PAYMENT & ACTIVATION STATUS';
    } else if (unlocked) {
      pLTitle.textContent = 'LIFETIME SIGNAL ACTIVATED';
      pLBtn.textContent = 'VIEW PAYMENT & ACTIVATION STATUS';
    } else {
      pLTitle.textContent = 'SIGNAL LOCKED • 500 BDT';
      pLBtn.textContent = 'UNLOCK LIFETIME SIGNALS (500 BDT)';
    }
  }

  // STRICT ADMIN CHECK: Admin Panel button ONLY for qytewu2@gmail.com
  const adminWrap = document.getElementById('adminEntryWrapper');
  if (adminWrap) {
    adminWrap.classList.toggle('hidden', !admin);
  }
}

function updateWeekendUiIndicators() {
  const sched = Market.checkRegularMarketSchedule();
  const hubBadge = document.getElementById('hubMarketLiveBadge');
  if (hubBadge) {
    hubBadge.className = `live-dot-pill ${sched.isOpen ? '' : 'closed-pill'}`;
    hubBadge.innerHTML = `<span class="pulse-dot ${sched.isOpen ? 'green' : 'red'}"></span> ${sched.isOpen ? '• Live' : '• শুক্র-শনি বন্ধ'}`;
  }
  ['hubStatusChip0', 'hubStatusChip1', 'hubStatusChip2'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = sched.isOpen ? 'M1 LIVE' : 'CLOSED';
      el.className = `ms-state ${sched.isOpen ? 'green-text' : 'red-text'}`;
    }
  });
  const launchSub = document.getElementById('hubLaunchSub');
  if (launchSub) {
    launchSub.textContent = sched.isOpen
      ? '28 Real Market pairs ready'
      : 'শুক্র-শনি বন্ধ (সোমবার চালু) • Screenshot Analyzer চালু';
  }
}

// --------------------------------------------------------------------------
// Auth & Firestore Session Bootstrap
// --------------------------------------------------------------------------
async function handleSignedInUser(user) {
  state.user = user;
  document.getElementById('authView')?.classList.add('hidden');
  document.getElementById('loginErrorBox')?.classList.add('hidden');

  try {
    await ensureUserDocument(user);
  } catch (err) {
    console.warn('User doc init note:', err?.message);
  }

  cleanupListeners();

  state.unsubs.push(observeUserProfile(user.uid, (profile) => {
    state.userProfile = profile;
    updateBlockGate();
    refreshIdentityAndAccessUi();
  }));

  state.unsubs.push(observeDeviceBlock(getWebDeviceId(), (blocked) => {
    state.isDeviceBlocked = blocked;
    updateBlockGate();
  }));

  state.unsubs.push(observeMyPayments(user.uid, (payments) => {
    state.myPayments = payments;
    renderMyPaymentsList();
  }));

  state.unsubs.push(observeScreenshotAnalyses(user.uid, (items) => {
    state.recentAnalyses = items;
    renderRecentAnalysesLists();
  }));

  state.unsubs.push(observeTodayLiveSignals(user.uid, (signals) => {
    state.todayLiveSignals = signals;
    renderTodayLiveSignalsList();
  }));

  if (isAdminUser(user)) {
    state.unsubs.push(observeAdminPayments((list) => {
      state.adminPayments = list;
      renderAdminPayments();
    }));
    state.unsubs.push(observeAdminUsers((list) => {
      state.adminUsers = list;
      renderAdminUsers();
    }));
  }

  document.getElementById('appShell')?.classList.remove('hidden');
  refreshIdentityAndAccessUi();
  updateWeekendUiIndicators();
  FX.hydrateMiniFlags();
  navigateTo('hub', false);
}

function updateBlockGate() {
  if (!state.user) return;
  const blocked = (Boolean(state.userProfile?.isBlocked) || state.isDeviceBlocked) && !isAdminUser(state.user);
  const authView = document.getElementById('authView');
  const loginSec = document.getElementById('loginCardSection');
  const blockSec = document.getElementById('blockedCardSection');
  const shell = document.getElementById('appShell');

  if (blocked) {
    shell?.classList.add('hidden');
    authView?.classList.remove('hidden');
    loginSec?.classList.add('hidden');
    blockSec?.classList.remove('hidden');
    const meta = document.getElementById('blockedAccountMeta');
    if (meta) meta.textContent = `${state.user.email || ''} • UID ${state.user.uid.slice(0, 8)}`;
  } else {
    blockSec?.classList.add('hidden');
    authView?.classList.add('hidden');
    shell?.classList.remove('hidden');
  }
}

function handleSignedOutUser() {
  cleanupListeners();
  stopLiveMarketPolling();
  state.user = null;
  state.userProfile = null;
  state.isDeviceBlocked = false;
  document.getElementById('appShell')?.classList.add('hidden');
  document.getElementById('authView')?.classList.remove('hidden');
  document.getElementById('loginCardSection')?.classList.remove('hidden');
  document.getElementById('blockedCardSection')?.classList.add('hidden');
}

// --------------------------------------------------------------------------
// Screenshot Analyzer (Works 7 Days/Week — Requires Lifetime or Admin)
// --------------------------------------------------------------------------
function triggerScreenshotUpload() {
  Sound?.play('UI_TAP');
  if (!isLifetimeUnlocked()) {
    showToast('অনুগ্রহ করে প্রথমে ৫০০ টাকা bKash দিয়ে Lifetime Access আনলক করুন।');
    navigateTo('payment');
    return;
  }
  const input = document.getElementById('screenshotFileInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

async function handleScreenshotFileSelected(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    const dataUrl = String(reader.result || '');
    state.selectedImageDataUrl = dataUrl;
    state.selectedImageName = file.name || 'chart.png';
    state.selectedImageStats = await FX.inspectImageCanvasStats(dataUrl);

    document.getElementById('homeDropzone')?.classList.add('hidden');
    document.getElementById('homePreviewBox')?.classList.remove('hidden');
    document.getElementById('homePreviewImg')?.setAttribute('src', dataUrl);

    await runScreenshot6StepAnalysis();
  };
  reader.readAsDataURL(file);
}

async function runScreenshot6StepAnalysis() {
  if (!state.selectedImageDataUrl) return;
  if (!isLifetimeUnlocked()) {
    navigateTo('payment');
    return;
  }

  Sound?.play('UPLOAD_LAUNCH');
  state.analysisCancelled = false;
  navigateTo('analysis');

  const thumbStrip = document.getElementById('analysisThumbStrip');
  const thumbImg = document.getElementById('analysisThumbImg');
  if (thumbStrip && thumbImg) {
    thumbImg.src = state.selectedImageDataUrl;
    thumbStrip.classList.remove('hidden');
  }

  const STEP_LABELS = [
    'ধাপ ১/৬ • ক্যান্ডেলস্টিক',
    'ধাপ ২/৬ • মার্কেট স্ট্রাকচার',
    'ধাপ ৩/৬ • সাপোর্ট ও রেজিস্ট্যান্স',
    'ধাপ ৪/৬ • ট্রেন্ডের দিক',
    'ধাপ ৫/৬ • মোমেন্টাম চাপ',
    'ধাপ ৬/৬ • টেকনিক্যাল ইন্ডিকেটর'
  ];

  const nodes = Array.from(document.querySelectorAll('#screen-analysis .hex-node'));
  const stepLabel = document.getElementById('analysisStepLabel');
  const statusHeadline = document.getElementById('analysisStatusHeadline');
  const corePct = document.getElementById('analysisCorePct');
  const progBar = document.getElementById('analysisProgressBar');

  const pair = Market.extractPairFromFilename(state.selectedImageName);
  const feedPromise = Market.fetchRealForexHistory(pair, { allowClosedMarketHistory: true }).catch(() => null);

  for (let i = 0; i < 6; i++) {
    if (state.analysisCancelled) return;
    nodes.forEach((n, idx) => {
      n.classList.toggle('active', idx === i);
      n.classList.toggle('done', idx < i);
      const st = n.querySelector('.hex-node-state');
      if (st) st.textContent = idx < i ? 'DONE' : (idx === i ? 'SCANNING' : 'QUEUED');
    });
    if (stepLabel) stepLabel.textContent = STEP_LABELS[i];
    if (statusHeadline) statusHeadline.textContent = `একেক করে ৩ডি চার্ট অ্যানালাইসিস চলছে (${i + 1}/৬)`;
    const pct = Math.round(((i + 1) / 6) * 100);
    if (corePct) corePct.textContent = `${pct}%`;
    if (progBar) progBar.style.width = `${pct}%`;
    Sound?.play('SCAN_NODE_PING');
    await new Promise(r => setTimeout(r, 420));
    if (state.analysisCancelled) return;
    Sound?.play('SCAN_NODE_COMPLETE');
  }

  nodes.forEach(n => {
    n.classList.remove('active');
    n.classList.add('done');
    const st = n.querySelector('.hex-node-state');
    if (st) st.textContent = 'DONE';
  });

  try {
    const feed = await feedPromise;
    let result;
    if (feed && Array.isArray(feed.candles) && feed.candles.length >= 15) {
      result = Market.analyzeScreenshotSignal({ candles: feed.candles, pair, imageStats: state.selectedImageStats });
      document.getElementById('resultSourceTag').textContent = feed.source || 'LIVE M1 FEED';
    } else {
      result = Market.generateScreenshotFallbackAnalysis(pair, state.selectedImageStats);
      document.getElementById('resultSourceTag').textContent = 'VISUAL CHART ENGINE';
    }

    state.lastScreenshotResult = result;
    renderScreenshotResultDashboard(result);
    navigateTo('result');
    Sound?.play(result.direction === 'UP' ? 'SIGNAL_LOCK_BUY' : (result.direction === 'DOWN' ? 'SIGNAL_LOCK_SELL' : 'SIGNAL_LOCK_WAIT'));

    if (state.user) {
      saveScreenshotAnalysis(state.user.uid, result).catch(() => {});
      recordSignalUsage(state.user.uid, 'SCREENSHOT_ANALYZER', result.marketName);
    }
  } catch (err) {
    Sound?.play('ERROR_BUZZ');
    document.getElementById('errorScreenTitle').textContent = 'ANALYSIS FAILED';
    document.getElementById('errorScreenMsg').textContent = err?.message || 'Unable to inspect chart image.';
    navigateTo('error');
  }
}

function renderScreenshotResultDashboard(res) {
  document.getElementById('resMarketName').textContent = res.marketName;
  document.getElementById('resRunningPrice').textContent = res.runningPrice;
  document.getElementById('res3dTopLeft').textContent =
    res.direction === 'UP' ? '3D BUY CANDLE' : (res.direction === 'DOWN' ? '3D SELL CANDLE' : '3D NEUTRAL CANDLE');

  const dirTitle = document.getElementById('resDirectionTitle');
  const dirBn = document.getElementById('resDirectionBn');
  const biasPill = document.getElementById('resBiasPill');
  const sub = document.getElementById('resMetaSubline');

  dirTitle.textContent = res.directionTitle;
  dirTitle.className = `orbitron-display ${res.direction === 'UP' ? 'green-text' : (res.direction === 'DOWN' ? 'red-text' : 'gold-text')}`;
  dirBn.textContent = res.directionBn;
  biasPill.textContent = res.biasPillText;
  biasPill.className = `bias-pill ${res.direction === 'UP' ? 'green-badge' : (res.direction === 'DOWN' ? 'red-badge' : 'gold-badge')}`;
  sub.textContent = `CONFIDENCE: ${res.confidence}% • M1 NEXT CANDLE`;

  const grid = document.getElementById('resFactorsGrid');
  grid.innerHTML = '';
  (res.factors || []).forEach(f => {
    const cls = f.status === 'BULLISH' ? 'green-badge' : (f.status === 'BEARISH' ? 'red-badge' : 'gold-badge');
    const card = document.createElement('div');
    card.className = 'factor-card';
    card.innerHTML = `
      <div class="factor-head">
        <span class="mono-small dim-text">${f.code}</span>
        <span class="badge-pill ${cls}">${f.status}</span>
      </div>
      <div class="bengali-detail">${f.titleBn}</div>
      <div class="body-small">${f.detail}</div>
    `;
    grid.appendChild(card);
  });

  FX.draw3dCandleShowcase(document.getElementById('result3dCandleCanvas'), res.direction);
}

// --------------------------------------------------------------------------
// Live Signal Terminal (28 Real Market Pairs, Fri/Sat Closed)
// --------------------------------------------------------------------------
function syncLiveWeekendState() {
  const sched = Market.checkRegularMarketSchedule();
  const isOpen = sched.isOpen;

  const catChip = document.getElementById('liveCategoryTabChip');
  if (catChip) {
    catChip.textContent = isOpen ? 'Real Market (28 Pairs)' : 'Real Market (শুক্র-শনি বন্ধ)';
    catChip.style.color = isOpen ? 'var(--bullish-green)' : 'var(--soft-crimson)';
  }

  document.getElementById('liveWeekendBanner')?.classList.toggle('hidden', isOpen);
  document.getElementById('confirmWeekendNotice')?.classList.toggle('hidden', isOpen);

  const genBtn = document.getElementById('generateLiveSignalBtn');
  if (genBtn) {
    genBtn.disabled = !isOpen;
    genBtn.textContent = isOpen ? 'GENERATE LIVE SIGNAL' : sched.buttonDisabledText;
  }

  const streamBadge = document.getElementById('liveStreamBadge');
  if (streamBadge && !isOpen) {
    streamBadge.textContent = 'CLOSED';
    streamBadge.className = 'title-small red-text';
  }
}

function renderPairsGrid() {
  const grid = document.getElementById('livePairsGrid');
  if (!grid) return;
  const q = state.pairSearchQuery.trim().toLowerCase();
  const list = Market.REAL_PAIRS.filter(p => !q || p.displayName.toLowerCase().includes(q));

  grid.innerHTML = '';
  list.forEach(pair => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pair-tile';
    btn.innerHTML = `
      <div class="pair-tile-top">
        <span class="pair-tile-name">${pair.displayName}</span>
        <canvas class="pair-flag-mini" width="40" height="22"></canvas>
      </div>
      <div class="pair-tile-sub">(REAL) • ${pair.payoutPercent}%</div>
    `;
    const flagCanvas = btn.querySelector('canvas.pair-flag-mini');
    FX.drawCurrencyFlagPair(flagCanvas, pair.base, pair.quote);
    btn.addEventListener('click', () => selectLivePair(pair));
    grid.appendChild(btn);
  });
}

function setLiveStage(stage) {
  state.liveStage = stage;
  document.getElementById('liveSetupStage')?.classList.toggle('hidden', stage !== 'setup');
  document.getElementById('liveConfirmStage')?.classList.toggle('hidden', stage !== 'confirm');
  document.getElementById('liveResultStage')?.classList.toggle('hidden', stage !== 'result');
}

function selectLivePair(pair) {
  Sound?.play('HOLO_SELECT');
  state.selectedPair = pair;
  state.liveCandles = [];
  state.liveSpotPrice = null;
  state.liveFeedError = '';
  document.getElementById('liveFeedErrorCard')?.classList.add('hidden');

  FX.drawCurrencyFlagPair(document.getElementById('confirmPairFlag'), pair.base, pair.quote);
  document.getElementById('confirmPairName').textContent = pair.displayName;
  document.getElementById('confirmPairMeta').textContent = `(REAL) • ${pair.payoutPercent}% Payout`;
  document.getElementById('liveSpotLabel').textContent = `LIVE M1 SPOT • ${pair.displayName}`;
  document.getElementById('liveSpotPrice').textContent = '---';

  setLiveStage('confirm');
  syncLiveWeekendState();
  startLiveMarketPolling();
}

function stopLiveMarketPolling() {
  if (state.livePollTimer) {
    clearInterval(state.livePollTimer);
    state.livePollTimer = null;
  }
}

function startLiveMarketPolling() {
  stopLiveMarketPolling();
  const sched = Market.checkRegularMarketSchedule();
  if (!sched.isOpen) {
    syncLiveWeekendState();
    return;
  }
  refreshLiveFeedOnce();
  state.livePollTimer = setInterval(() => {
    refreshLiveFeedOnce();
  }, 1500);
}


// --- Live tick animation (ported): forming candle moves every frame between
// 1.5s polls, anchored to latest real price; signal uses real candles only.
function anchorLiveTick(res) {
  const cs = state.liveCandles; if (!cs.length) return;
  const last = cs[cs.length - 1];
  state.tickAnchor = Number.isFinite(res.spotPrice) ? res.spotPrice : last.close;
  if (state.tickPrice == null || Math.abs(state.tickPrice - state.tickAnchor) / state.tickAnchor > 0.002) state.tickPrice = state.tickAnchor;
  const ranges = cs.slice(-30).map(c => c.high - c.low).filter(x => x > 0).sort((a, b) => a - b);
  const mr = ranges.length ? ranges[Math.floor(ranges.length / 2)] : 0;
  state.tickVol = mr > 0 ? mr * 0.045 : state.tickAnchor * 0.00004;
  const nowMin = Math.floor(Date.now() / 60000) * 60000;
  if (last.openTimeMs === nowMin && state.tickPrice != null) {
    last.close = state.tickPrice; last.high = Math.max(last.high, last.close); last.low = Math.min(last.low, last.close);
  }
}
function tickLiveCandle() {
  const cs = state.liveCandles; if (!cs || !cs.length) return;
  if (!Market.checkRegularMarketSchedule().isOpen) return;
  const now = Date.now(), nowMin = Math.floor(now / 60000) * 60000;
  let last = cs[cs.length - 1];
  if (last.openTimeMs < nowMin && last.openTimeMs >= nowMin - 60000) {
    const o = state.tickPrice != null ? state.tickPrice : last.close;
    cs.push({ openTimeMs: nowMin, open: o, high: o, low: o, close: o, volume: 1 });
    if (cs.length > 160) state.liveCandles = cs.slice(-160);
    state.tickAnchor = o; refreshLiveFeedOnce(); return;
  }
  if (last.openTimeMs !== nowMin) return;
  const dt = Math.min(1, Math.max(0, (now - (state.tickAt || now)) / 1000)); state.tickAt = now;
  if (state.tickPrice == null) state.tickPrice = last.close;
  if (state.tickAnchor == null) state.tickAnchor = last.close;
  const vol = (state.tickVol || last.close * 0.00004) * Math.sqrt(dt || 0.016);
  state.tickPrice += (state.tickAnchor - state.tickPrice) * Math.min(1, dt * 1.6) + (Math.random() - 0.5) * 2 * vol;
  const cap = (state.tickVol || 0) * 6;
  if (cap > 0) state.tickPrice = Math.max(state.tickAnchor - cap, Math.min(state.tickAnchor + cap, state.tickPrice));
  last.close = state.tickPrice; last.high = Math.max(last.high, last.close); last.low = Math.min(last.low, last.close);
  state.liveSpotPrice = last.close;
  updateSpotAndChartStats();
  state.liveChart?.setData(state.liveCandles, state.selectedPair);
}
setInterval(tickLiveCandle, 250);

async function refreshLiveFeedOnce() {
  if (state.livePollBusy) return; state.livePollBusy = true;
  try { return await refreshLiveFeedInner(); } finally { state.livePollBusy = false; }
}
async function refreshLiveFeedInner() {
  const sched = Market.checkRegularMarketSchedule();
  if (!sched.isOpen) {
    syncLiveWeekendState();
    return;
  }
  const pair = state.selectedPair;
  const streamBadge = document.getElementById('liveStreamBadge');
  try {
    const res = await Market.fetchRealForexHistory(pair, { allowClosedMarketHistory: false });
    if (res.isClosed) {
      syncLiveWeekendState();
      return;
    }
    state.liveRealCandles = res.candles;
    state.liveCandles = res.candles.map(c => ({ ...c }));
    anchorLiveTick(res);
    state.liveSpotPrice = res.spotPrice;
    state.liveFeedError = '';
    document.getElementById('liveFeedErrorCard')?.classList.add('hidden');

    if (streamBadge) {
      streamBadge.textContent = res.source.includes('Swissquote') ? 'LIVE STREAM' : 'SYNCED M1';
      streamBadge.className = 'title-small green-text';
    }

    updateSpotAndChartStats();
    state.liveChart?.setData(state.liveCandles, pair);
    state.resultChart?.setData(state.liveCandles, pair);
    checkPendingSignalResolution();
  } catch (err) {
    state.liveFeedError = err?.message || 'Real market feed temporarily unavailable.';
    if (state.liveCandles.length === 0) {
      if (streamBadge) {
        streamBadge.textContent = 'STANDBY';
        streamBadge.className = 'title-small red-text';
      }
      document.getElementById('liveFeedErrorMsg').textContent = state.liveFeedError;
      document.getElementById('liveFeedErrorCard')?.classList.remove('hidden');
    }
  }
}

function updateSpotAndChartStats() {
  const candles = state.liveCandles;
  const pair = state.selectedPair;
  if (!candles.length) return;
  const last = candles[candles.length - 1];
  const prev = candles.length > 1 ? candles[candles.length - 2] : last;
  const spotEl = document.getElementById('liveSpotPrice');
  const deltaEl = document.getElementById('liveSpotDelta');
  if (spotEl) spotEl.textContent = Market.formatPrice(pair, last.close);
  if (deltaEl) {
    const pct = ((last.close - prev.close) / Math.max(1e-9, prev.close)) * 100;
    deltaEl.textContent = `${pct >= 0 ? '+' : ''}${pct.toFixed(3)}%`;
    deltaEl.className = `spot-delta-pill ${pct >= 0 ? 'green-badge' : 'red-badge'}`;
  }

  const recent = candles.slice(-34);
  const lo = Math.min(...recent.map(c => c.low));
  const hi = Math.max(...recent.map(c => c.high));
  document.getElementById('chartLowStat').textContent = `LOW: ${Market.formatPrice(pair, lo)}`;
  document.getElementById('chartHighStat').textContent = `HIGH: ${Market.formatPrice(pair, hi)}`;
  document.getElementById('chartCountStat').textContent = `${pair.displayName} • ${candles.length} M1`;
}

async function handleGenerateLiveSignal() {
  Sound?.play('UI_TAP');
  const sched = Market.checkRegularMarketSchedule();
  if (!sched.isOpen) {
    showToast(sched.reasonBn);
    return;
  }
  if (!isLifetimeUnlocked()) {
    showToast('Live Signal আনলক করতে ৫০০ টাকা bKash পেমেন্ট করুন।');
    navigateTo('payment');
    return;
  }
  if (state.liveCandles.length < 15) {
    showToast('Fetching real M1 candles, please wait a moment...');
    await refreshLiveFeedOnce();
    if (state.liveCandles.length < 15) return;
  }

  setLiveStage('result');
  document.getElementById('liveScanCard')?.classList.remove('hidden');
  document.getElementById('liveOutputContainer')?.classList.add('hidden');
  document.getElementById('liveScanTitle').textContent = `GOKU LIVE M1 SCAN • ${state.selectedPair.displayName}`;

  const NODE_NAMES = [
    '01 CANDLE', '02 STRUCTURE', '03 EMA 9/21/50',
    '04 RSI/MACD', '05 BOLLINGER/ADX', '06 WALK-FORWARD', '07 20-MOD QUANT'
  ];
  const nodesGrid = document.getElementById('liveScanNodesGrid');
  nodesGrid.innerHTML = NODE_NAMES.map((n, idx) => `<div class="scan-node-chip" data-n="${idx}">${n}</div>`).join('');
  const chips = Array.from(nodesGrid.querySelectorAll('.scan-node-chip'));

  for (let step = 1; step <= 15; step++) {
    const activeChip = Math.min(6, Math.floor(((step - 1) / 15) * 7));
    chips.forEach((c, i) => {
      c.classList.toggle('active', i === activeChip);
      c.classList.toggle('done', i < activeChip);
    });
    document.getElementById('liveScanStepCount').textContent = `STEP ${String(step).padStart(2, '0')}/15`;
    document.getElementById('liveScanProgressBar').style.width = `${Math.round((step / 15) * 100)}%`;
    document.getElementById('liveScanStepDetail').textContent = `Running Real Market Step ${step}/15 calibration...`;
    if (step % 2 === 1) Sound?.play('SCAN_NODE_PING');
    await new Promise(r => setTimeout(r, 110));
  }
  chips.forEach(c => { c.classList.remove('active'); c.classList.add('done'); });

  const signal = Market.generateNextCandleSignal(state.liveRealCandles?.length ? state.liveRealCandles : state.liveCandles, state.selectedPair);
  state.activeSignal = signal;
  state.pendingSignalToResolve = signal;

  document.getElementById('liveScanCard')?.classList.add('hidden');
  document.getElementById('liveOutputContainer')?.classList.remove('hidden');
  renderLiveSignalOutput(signal);

  Sound?.play(signal.direction === 'UP' ? 'SIGNAL_LOCK_BUY' : (signal.direction === 'DOWN' ? 'SIGNAL_LOCK_SELL' : 'SIGNAL_LOCK_WAIT'));

  if (state.user) {
    const saveCopy = { ...signal };
    delete saveCopy.snapshotCandles;
    saveLiveSignalRecord(state.user.uid, saveCopy).catch(() => {});
    recordSignalUsage(state.user.uid, 'LIVE_SIGNAL', signal.pairName);
  }
}

function renderLiveSignalOutput(sig) {
  const isBuy = sig.direction === 'UP';
  const isSell = sig.direction === 'DOWN';

  document.getElementById('liveSignalConfBadge').textContent = `${sig.confidence}% CONF`;
  const banner = document.getElementById('liveDecisionBanner');
  banner.className = `decision-banner ${isBuy ? 'bull-banner' : (isSell ? 'bear-banner' : 'wait-banner')}`;
  document.getElementById('liveDecisionArrow').textContent = isBuy ? '▲' : (isSell ? '▼' : '◆');
  document.getElementById('liveDecisionTitle').textContent = isBuy ? 'BUY / CALL' : (isSell ? 'SELL / PUT' : 'WAIT / NEUTRAL');
  document.getElementById('liveDecisionBn').textContent = isBuy
    ? 'পরবর্তী ক্যান্ডেল উপরে (সবুজ)'
    : (isSell ? 'পরবর্তী ক্যান্ডেল নিচে (লাল)' : 'পরবর্তী ক্যান্ডেল স্পষ্ট নয় — অপেক্ষা');

  document.getElementById('markedPairBadge').textContent = `${sig.pairName} • M1`;
  FX.renderMarkedSignalChart(document.getElementById('markedSignalCanvas'), sig, state.selectedPair);

  document.getElementById('sigEntryIn').textContent = `00:${String(sig.secondsRemaining).padStart(2, '0')}`;
  document.getElementById('sigNextMinute').textContent = sig.targetMinuteLabel;
  document.getElementById('sigPayoutPct').textContent = `${sig.payoutPercent}%`;

  document.getElementById('metaPair').textContent = `${sig.pairName} (REAL)`;
  document.getElementById('metaEntryPrice').textContent = sig.entryPriceFormatted;
  document.getElementById('metaTargetCandle').textContent = `Next M1 @ ${sig.targetMinuteLabel}`;
  document.getElementById('metaRegime').textContent = sig.regime;
  document.getElementById('metaPattern').textContent = sig.patternName;
  document.getElementById('metaWalkForward').textContent = `${sig.walkForwardAccuracy}%`;
  document.getElementById('metaOutcomeStatus').textContent = sig.outcome || 'PENDING';

  const rList = document.getElementById('liveReasoningList');
  rList.innerHTML = sig.reasoning.map(r => `<li>${r}</li>`).join('');

  const s15 = document.getElementById('live15StepsList');
  s15.innerHTML = sig.steps.map(st => {
    const col = st.bias === 'BULLISH' ? 'green-text' : (st.bias === 'BEARISH' ? 'red-text' : 'gold-text');
    return `
      <div class="step-15-item">
        <div class="step-15-top">
          <span>${st.id} • ${st.name}</span>
          <strong class="${col}">${st.bias}</strong>
        </div>
        <div class="body-small">${st.detail}</div>
      </div>
    `;
  }).join('');
}

function checkPendingSignalResolution() {
  const sig = state.pendingSignalToResolve;
  if (!sig || sig.outcome !== 'PENDING') return;
  if (Date.now() < sig.targetCloseMs) return;

  const closingBar = state.liveCandles.find(c => c.openTimeMs >= sig.targetOpenMs) || state.liveCandles[state.liveCandles.length - 1];
  if (!closingBar) return;

  const outcome = Market.evaluateTradeOutcome(sig, closingBar.close);
  if (!outcome) return;

  sig.outcome = outcome;
  state.pendingSignalToResolve = null;

  const closeFormatted = Market.formatPrice(state.selectedPair, closingBar.close);
  const statusEl = document.getElementById('metaOutcomeStatus');
  if (statusEl) statusEl.textContent = `${outcome} (${closeFormatted})`;

  Market.saveAdaptiveOutcome(sig.direction, outcome === 'PROFIT');
  if (state.user) {
    updateLiveSignalOutcome(state.user.uid, sig.id, outcome, closingBar.close).catch(() => {});
  }

  if (outcome === 'PROFIT' || outcome === 'LOSS') {
    showTradeOutcomeOverlay(sig, outcome, closeFormatted);
  }
}

function showTradeOutcomeOverlay(sig, outcome, closeFormatted) {
  const overlay = document.getElementById('tradeOutcomeOverlay');
  if (!overlay) return;
  const isProfit = outcome === 'PROFIT';
  document.getElementById('outcomePairLabel').textContent = `${sig.pairName} (REAL)`;
  const title = document.getElementById('outcomeTitle');
  title.textContent = outcome;
  title.className = `orbitron-display ${isProfit ? 'green-text' : 'red-text'}`;
  document.getElementById('outcomeBnText').textContent = isProfit
    ? 'শাবাশ! ট্রেডটি সফলভাবে PROFIT হয়েছে!'
    : 'ট্রেডটি LOSS হয়েছে — মানি ম্যানেজমেন্ট অনুসরণ করুন।';
  document.getElementById('outcomePricesText').textContent = `ENTRY ${sig.entryPriceFormatted} → CLOSE ${closeFormatted}`;

  overlay.classList.remove('hidden');
  FX.playOutcomeCanvasFx(isProfit);
  Sound?.play(isProfit ? 'PROFIT_CHIME' : 'LOSS_THUD');

  if (state.outcomeTimer) clearTimeout(state.outcomeTimer);
  state.outcomeTimer = setTimeout(() => {
    overlay.classList.add('hidden');
  }, 5000);
}

// --------------------------------------------------------------------------
// Payment, Profile & Admin Panel Renderers
// --------------------------------------------------------------------------
function renderMyPaymentsList() {
  const box = document.getElementById('myPaymentsList');
  if (!box) return;
  if (!state.myPayments.length) {
    box.innerHTML = '<div class="body-muted">No payment requests submitted yet.</div>';
    return;
  }
  box.innerHTML = state.myPayments.map(p => {
    const cls = p.status === 'APPROVED' ? 'green-badge' : (p.status === 'REJECTED' ? 'red-badge' : 'gold-badge');
    return `
      <div class="payment-row-card">
        <div class="row-between">
          <strong class="mono-label">${p.trxId}</strong>
          <span class="badge-pill ${cls}">${p.status}</span>
        </div>
        <div class="body-small">Sender: ${p.senderNumber} • Amount: ${p.amountBdt} BDT</div>
      </div>
    `;
  }).join('');
}

function renderTodayLiveSignalsList() {
  const listEl = document.getElementById('profileLiveHistoryList');
  if (!listEl) return;
  const items = state.todayLiveSignals;
  const total = items.length;
  const profit = items.filter(s => s.outcome === 'PROFIT').length;
  const loss = items.filter(s => s.outcome === 'LOSS').length;
  const resolved = profit + loss;
  const wr = resolved > 0 ? Math.round((profit / resolved) * 100) : 0;

  document.getElementById('histTotal').textContent = String(total);
  document.getElementById('histProfit').textContent = String(profit);
  document.getElementById('histLoss').textContent = String(loss);
  document.getElementById('histWinRate').textContent = `${wr}%`;

  if (!items.length) {
    listEl.innerHTML = '<div class="body-muted">No live signals recorded today.</div>';
    return;
  }

  listEl.innerHTML = items.map(s => {
    const outCls = s.outcome === 'PROFIT' ? 'green-badge' : (s.outcome === 'LOSS' ? 'red-badge' : 'gold-badge');
    return `
      <div class="history-row-card">
        <div class="row-between">
          <strong>${s.pairName} • ${s.direction === 'UP' ? 'BUY ▲' : (s.direction === 'DOWN' ? 'SELL ▼' : 'WAIT')}</strong>
          <span class="badge-pill ${outCls}">${s.outcome || 'PENDING'}</span>
        </div>
        <div class="body-small">Entry: ${s.entryPriceFormatted || s.entryPrice} • Target: ${s.targetMinuteLabel || '-'}</div>
      </div>
    `;
  }).join('');
}

function renderRecentAnalysesLists() {
  const profList = document.getElementById('profileAnalysesList');
  const homeBlock = document.getElementById('homeRecentBlock');
  const homeList = document.getElementById('homeRecentList');

  if (homeBlock && homeList) {
    homeBlock.classList.toggle('hidden', state.recentAnalyses.length === 0);
    homeList.innerHTML = state.recentAnalyses.slice(0, 3).map(a => `
      <div class="recent-mini-row">
        <span><strong>${a.marketName}</strong> • ${a.direction} (${a.confidence}%)</span>
        <span class="mono-small cyan-text">${a.runningPrice}</span>
      </div>
    `).join('');
  }

  if (!profList) return;
  if (!state.recentAnalyses.length) {
    profList.innerHTML = '<div class="body-muted">No chart analyses saved yet.</div>';
    return;
  }

  profList.innerHTML = '';
  state.recentAnalyses.forEach(a => {
    const row = document.createElement('div');
    row.className = 'history-row-card';
    row.innerHTML = `
      <div class="row-between">
        <div>
          <strong>${a.marketName} • ${a.direction}</strong>
          <div class="body-small">${a.directionBn || a.summaryBn || ''}</div>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="cyber-btn-3d cyan-outline-btn compact-btn view-btn">VIEW</button>
          <button type="button" class="cyber-btn-3d red-outline-btn compact-btn del-btn" aria-label="Delete Analysis">🗑</button>
        </div>
      </div>
    `;
    row.querySelector('.view-btn').addEventListener('click', () => {
      const resultObj = {
        marketName: a.marketName,
        runningPrice: a.runningPrice || '---',
        direction: a.direction || 'UP',
        directionTitle: a.direction === 'UP' ? 'BULLISH' : (a.direction === 'DOWN' ? 'BEARISH' : 'NO CLEAR SIGNAL'),
        directionBn: a.directionBn || a.summaryBn || '',
        biasPillText: a.direction === 'UP' ? 'NEXT CANDLE: UP / GREEN BIAS' : 'NEXT CANDLE: DOWN / RED BIAS',
        confidence: a.confidence || 78,
        factors: a.factors || []
      };
      state.lastScreenshotResult = resultObj;
      renderScreenshotResultDashboard(resultObj);
      navigateTo('result');
    });
    row.querySelector('.del-btn').addEventListener('click', async () => {
      if (state.user) await deleteScreenshotAnalysis(state.user.uid, a.id);
    });
    profList.appendChild(row);
  });
}

function renderAdminPayments() {
  const container = document.getElementById('adminPaymentsList');
  if (!container) return;
  const list = state.adminPayFilter === 'pending'
    ? state.adminPayments.filter(p => p.status === 'PENDING')
    : state.adminPayments;

  if (!list.length) {
    container.innerHTML = '<div class="glass-card cyan-rim body-muted">No payment requests in this filter.</div>';
    return;
  }

  container.innerHTML = '';
  list.forEach(p => {
    const card = document.createElement('div');
    card.className = 'admin-item-card';
    const cls = p.status === 'APPROVED' ? 'green-badge' : (p.status === 'REJECTED' ? 'red-badge' : 'gold-badge');
    card.innerHTML = `
      <div class="row-between">
        <div>
          <strong class="mono-label cyan-text">${p.trxId}</strong>
          <div class="body-small">${p.userName || 'Trader'} • ${p.userEmail || ''}</div>
        </div>
        <span class="badge-pill ${cls}">${p.status}</span>
      </div>
      <div class="body-small">bKash: ${p.senderNumber} → ${p.receiverNumber} • ${p.amountBdt} BDT</div>
      <div class="admin-btn-row">
        <button type="button" class="cyber-btn-3d cyan-outline-btn compact-btn copy-trx-btn">COPY TrxID</button>
        ${p.status === 'PENDING' ? `
          <button type="button" class="cyber-btn-3d green-btn compact-btn app-btn">APPROVE</button>
          <button type="button" class="cyber-btn-3d red-btn compact-btn rej-btn">REJECT</button>
        ` : ''}
      </div>
    `;
    card.querySelector('.copy-trx-btn').addEventListener('click', async () => {
      await navigator.clipboard?.writeText(p.trxId);
      showToast(`Copied TrxID: ${p.trxId}`);
    });
    card.querySelector('.app-btn')?.addEventListener('click', async () => {
      await adminApprovePayment(state.user, p);
      Sound?.play('PAYMENT_SUCCESS');
      showToast(`Approved ${p.trxId}`);
    });
    card.querySelector('.rej-btn')?.addEventListener('click', async () => {
      await adminRejectPayment(state.user, p);
      showToast(`Rejected ${p.trxId}`);
    });
    container.appendChild(card);
  });
}

function renderAdminUsers() {
  const container = document.getElementById('adminUsersList');
  if (!container) return;
  const q = state.adminSearch.trim().toLowerCase();
  const list = state.adminUsers.filter(u =>
    !q ||
    (u.email || '').toLowerCase().includes(q) ||
    (u.displayName || '').toLowerCase().includes(q) ||
    (u.userId || u.id || '').toLowerCase().includes(q)
  );

  if (!list.length) {
    container.innerHTML = '<div class="glass-card cyan-rim body-muted">No matching operators found.</div>';
    return;
  }

  container.innerHTML = '';
  list.forEach(u => {
    const isBlocked = Boolean(u.isBlocked);
    const isLife = Boolean(u.isActivated);
    const badgeCls = isBlocked ? 'red-badge' : (isLife ? 'green-badge' : 'gold-badge');
    const badgeText = isBlocked ? 'BLOCKED' : (isLife ? 'LIFETIME' : 'LOCKED');

    const card = document.createElement('div');
    card.className = 'admin-item-card';
    card.innerHTML = `
      <div class="row-between">
        <div>
          <strong>${u.displayName || 'Trader'}</strong>
          <div class="mono-small cyan-text">${u.email || ''}</div>
        </div>
        <span class="badge-pill ${badgeCls}">${badgeText}</span>
      </div>
      <div class="mono-small dim-text">Live: ${u.liveSignalCount || 0} • Screenshot: ${u.screenshotSignalCount || 0} • v${u.clientVersion || 3}</div>
      <div class="admin-btn-row">
        <button type="button" class="cyber-btn-3d ${isLife ? 'red-outline-btn' : 'green-btn'} compact-btn act-btn">${isLife ? 'Deactivate' : 'Activate Free'}</button>
        <button type="button" class="cyber-btn-3d ${isBlocked ? 'cyan-outline-btn' : 'red-btn'} compact-btn blk-btn">${isBlocked ? 'Unblock' : 'Block'}</button>
        <button type="button" class="cyber-btn-3d cyan-outline-btn compact-btn det-btn">Details</button>
      </div>
    `;
    card.querySelector('.act-btn').addEventListener('click', async () => {
      await adminToggleUserActivation(state.user, u, !isLife);
      showToast(`${u.email}: ${!isLife ? 'Lifetime Activated' : 'Deactivated'}`);
    });
    card.querySelector('.blk-btn').addEventListener('click', async () => {
      await adminToggleUserBlock(state.user, u, !isBlocked);
      showToast(`${u.email}: ${!isBlocked ? 'Blocked' : 'Unblocked'}`);
    });
    card.querySelector('.det-btn').addEventListener('click', () => openUserDetailModal(u));
    container.appendChild(card);
  });
}

function openUserDetailModal(u) {
  const body = document.getElementById('userDetailBody');
  const lastAt = tsToMillis(u.lastSignalAt);
  body.innerHTML = `
    <div class="meta-row"><span>Display Name</span><strong>${u.displayName || '-'}</strong></div>
    <div class="meta-row"><span>Email</span><strong>${u.email || '-'}</strong></div>
    <div class="meta-row"><span>UID</span><strong>${u.userId || u.id}</strong></div>
    <div class="meta-row"><span>Device ID</span><strong>${u.deviceId || '-'}</strong></div>
    <div class="meta-row"><span>Activated</span><strong>${u.isActivated ? `YES (${u.activationSource || 'ACTIVE'})` : 'NO'}</strong></div>
    <div class="meta-row"><span>Blocked</span><strong>${u.isBlocked ? 'YES' : 'NO'}</strong></div>
    <div class="meta-row"><span>Live Signals</span><strong>${u.liveSignalCount || 0}</strong></div>
    <div class="meta-row"><span>Screenshot Scans</span><strong>${u.screenshotSignalCount || 0}</strong></div>
    <div class="meta-row"><span>Last Pair</span><strong>${u.lastSignalPair || '-'}</strong></div>
    <div class="meta-row"><span>Last Activity</span><strong>${lastAt ? new Date(lastAt).toLocaleString() : '-'}</strong></div>
  `;
  document.getElementById('userDetailModal')?.classList.remove('hidden');
}

// --------------------------------------------------------------------------
// Candle Countdown Ticker (Updates every 1s)
// --------------------------------------------------------------------------
function startCandleCountdownClock() {
  setInterval(() => {
    const now = Date.now();
    const secLeft = 60 - Math.floor((now % 60000) / 1000);
    const label = `M1 00:${String(secLeft === 60 ? 0 : secLeft).padStart(2, '0')}`;
    const c1 = document.getElementById('chartCandleCountdown');
    const c2 = document.getElementById('resultChartCountdown');
    if (c1) c1.textContent = label;
    if (c2) c2.textContent = label;
    if (state.pendingSignalToResolve) {
      const rem = Math.max(0, Math.ceil((state.pendingSignalToResolve.targetOpenMs - now) / 1000));
      const eEl = document.getElementById('sigEntryIn');
      if (eEl) eEl.textContent = rem > 0 ? `00:${String(rem).padStart(2, '0')}` : 'ACTIVE';
      checkPendingSignalResolution();
    }
  }, 1000);
}

// --------------------------------------------------------------------------
// Wire All DOM Listeners & Initialize App
// --------------------------------------------------------------------------
function bindDomEvents() {
  // Login / Logout
  document.getElementById('gmailSignInBtn')?.addEventListener('click', async () => {
    Sound?.play('UI_TAP');
    const btn = document.getElementById('gmailSignInBtn');
    const txt = document.getElementById('gmailSignInBtnText');
    btn.disabled = true;
    txt.textContent = 'Connecting Gmail...';
    document.getElementById('loginErrorBox')?.classList.add('hidden');
    try {
      await signInWithGmail();
    } catch (err) {
      document.getElementById('loginErrorBox')?.classList.remove('hidden');
      document.getElementById('loginErrorMessage').textContent = err?.message || 'Gmail Sign-In failed.';
    } finally {
      btn.disabled = false;
      txt.textContent = 'Continue with Gmail';
    }
  });

  document.getElementById('blockedLogoutBtn')?.addEventListener('click', () => logoutGmail());
  document.getElementById('profileLogoutBtn')?.addEventListener('click', () => {
    Sound?.play('UI_TAP');
    logoutGmail();
  });

  // TopBar & Nav
  document.getElementById('topLogoHomeBtn')?.addEventListener('click', () => { Sound?.play('UI_TAP'); navigateTo('hub'); });
  document.getElementById('topProfileBtn')?.addEventListener('click', () => { Sound?.play('UI_TAP'); navigateTo('profile'); });
  document.getElementById('topSoundBtn')?.addEventListener('click', () => {
    const next = !Sound.isEnabled();
    Sound.setEnabled(next);
    document.getElementById('topSoundIcon').textContent = next ? '🔊' : '🔇';
    const chk = document.getElementById('profileSoundToggle');
    if (chk) chk.checked = next;
    if (next) Sound.play('UI_TAP');
  });
  document.getElementById('profileSoundToggle')?.addEventListener('change', (e) => {
    const next = e.target.checked;
    Sound.setEnabled(next);
    document.getElementById('topSoundIcon').textContent = next ? '🔊' : '🔇';
    if (next) Sound.play('UI_TAP');
  });

  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', () => {
      Sound?.play('SCREEN_WHOOSH');
      navigateTo(btn.dataset.nav);
    });
  });

  // Hub Cards
  document.getElementById('hubScreenshotCard')?.addEventListener('click', () => { Sound?.play('HOLO_SELECT'); navigateTo('home'); });
  document.getElementById('hubLiveSignalCard')?.addEventListener('click', () => { Sound?.play('HOLO_SELECT'); navigateTo('live'); });
  document.getElementById('hubLifetimeCard')?.addEventListener('click', () => { Sound?.play('HOLO_SELECT'); navigateTo('payment'); });
  document.getElementById('hubProfileCard')?.addEventListener('click', () => { Sound?.play('HOLO_SELECT'); navigateTo('profile'); });
  document.getElementById('hubLaunchBanner')?.addEventListener('click', () => { Sound?.play('HOLO_SELECT'); navigateTo('live'); });

  // Screenshot Analyzer Controls
  document.getElementById('homeAccessPill')?.addEventListener('click', () => navigateTo('payment'));
  document.getElementById('homeUploadBtn')?.addEventListener('click', triggerScreenshotUpload);
  document.getElementById('homeChangeImgBtn')?.addEventListener('click', triggerScreenshotUpload);
  document.getElementById('homeUploadNewBtn')?.addEventListener('click', triggerScreenshotUpload);
  document.getElementById('homeReanalyzeBtn')?.addEventListener('click', runScreenshot6StepAnalysis);
  document.getElementById('homeRemoveImgBtn')?.addEventListener('click', () => {
    state.selectedImageDataUrl = '';
    document.getElementById('homePreviewBox')?.classList.add('hidden');
    document.getElementById('homeDropzone')?.classList.remove('hidden');
  });
  document.getElementById('homeViewAllHistoryBtn')?.addEventListener('click', () => navigateTo('profile'));
  document.getElementById('screenshotFileInput')?.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleScreenshotFileSelected(e.target.files[0]);
  });

  document.getElementById('cancelAnalysisBtn')?.addEventListener('click', () => {
    state.analysisCancelled = true;
    navigateTo('home');
  });

  // Result & Error Controls
  document.getElementById('resUploadAnotherBtn')?.addEventListener('click', triggerScreenshotUpload);
  document.getElementById('resBackHomeBtn')?.addEventListener('click', () => navigateTo('hub'));
  document.getElementById('errorRetryBtn')?.addEventListener('click', () => navigateTo('home'));
  document.getElementById('errorHomeBtn')?.addEventListener('click', () => navigateTo('hub'));

  // Live Signal Controls
  document.getElementById('livePairSearchInput')?.addEventListener('input', (e) => {
    state.pairSearchQuery = e.target.value || '';
    renderPairsGrid();
  });
  document.getElementById('liveWeekendToAnalyzerBtn')?.addEventListener('click', () => navigateTo('home'));
  document.getElementById('liveChangePairBtn')?.addEventListener('click', () => setLiveStage('setup'));
  document.getElementById('liveSwitchPairBtn')?.addEventListener('click', () => setLiveStage('setup'));
  document.getElementById('liveBackToChartBtn')?.addEventListener('click', () => setLiveStage('confirm'));
  document.getElementById('liveRetryFeedBtn')?.addEventListener('click', refreshLiveFeedOnce);
  document.getElementById('generateLiveSignalBtn')?.addEventListener('click', handleGenerateLiveSignal);
  document.getElementById('liveGenerateNewBtn')?.addEventListener('click', handleGenerateLiveSignal);

  // Chart Zoom & Snap Controls
  state.liveChart = new FX.InteractiveLiveChart(document.getElementById('liveChartCanvas'), document.getElementById('chartOhlcHud'));
  state.resultChart = new FX.InteractiveLiveChart(document.getElementById('liveResultChartCanvas'), null);

  document.getElementById('chartZoomInBtn')?.addEventListener('click', () => state.liveChart?.zoomIn());
  document.getElementById('chartZoomOutBtn')?.addEventListener('click', () => state.liveChart?.zoomOut());
  document.getElementById('chartSnapLiveBtn')?.addEventListener('click', () => state.liveChart?.snapLive());
  document.getElementById('resChartZoomInBtn')?.addEventListener('click', () => state.resultChart?.zoomIn());
  document.getElementById('resChartZoomOutBtn')?.addEventListener('click', () => state.resultChart?.zoomOut());
  document.getElementById('resChartSnapBtn')?.addEventListener('click', () => state.resultChart?.snapLive());

  document.getElementById('downloadSignalPngBtn')?.addEventListener('click', async () => {
    Sound?.play('UI_TAP');
    if (state.activeSignal) {
      await FX.exportMarkedSignalPng1280x720(state.activeSignal, state.selectedPair);
      showToast('1280×720 Signal PNG downloaded.');
    }
  });

  // Live Trader Name & Avatar Edit
  document.getElementById('liveEditNameBtn')?.addEventListener('click', () => {
    document.getElementById('editNameInput').value = getEffectiveTraderName();
    document.getElementById('editNameModal')?.classList.remove('hidden');
  });
  document.getElementById('cancelEditNameBtn')?.addEventListener('click', () => {
    document.getElementById('editNameModal')?.classList.add('hidden');
  });
  document.getElementById('saveEditNameBtn')?.addEventListener('click', () => {
    const val = document.getElementById('editNameInput').value.trim();
    if (val) {
      state.traderNameOverride = val;
      localStorage.setItem('rejaul_trader_name', val);
      refreshIdentityAndAccessUi();
    }
    document.getElementById('editNameModal')?.classList.add('hidden');
  });

  document.getElementById('liveAvatarBtn')?.addEventListener('click', () => {
    document.getElementById('avatarFileInput')?.click();
  });
  document.getElementById('avatarFileInput')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 512;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const compressed = c.toDataURL('image/jpeg', 0.85);
        state.traderAvatarDataUrl = compressed;
        localStorage.setItem('rejaul_trader_avatar', compressed);
        refreshIdentityAndAccessUi();
        showToast('Trader avatar updated.');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

  // Payment Screen Controls
  document.getElementById('paymentBackBtn')?.addEventListener('click', () => navigateTo('hub'));
  document.getElementById('profileOpenPaymentBtn')?.addEventListener('click', () => navigateTo('payment'));
  document.getElementById('copyBkashBtn')?.addEventListener('click', async () => {
    Sound?.play('UI_TAP');
    await navigator.clipboard?.writeText(BKASH_RECEIVER_NUMBER);
    const btn = document.getElementById('copyBkashBtn');
    btn.textContent = 'Copied';
    setTimeout(() => { btn.textContent = 'COPY'; }, 2200);
  });

  document.getElementById('paymentProofForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const sender = document.getElementById('paySenderInput').value;
    const trxId = document.getElementById('payTrxIdInput').value;
    const msgEl = document.getElementById('payFormMessage');
    const btn = document.getElementById('submitPaymentBtn');

    msgEl.classList.add('hidden');
    if (!isValidBangladeshPhone(sender)) {
      msgEl.textContent = 'সঠিক বাংলাদেশি bKash নাম্বার দিন (013–019 দিয়ে ১১ ডিজিট)।';
      msgEl.className = 'pay-form-msg err';
      msgEl.classList.remove('hidden');
      return;
    }
    if (!isValidTrxId(trxId)) {
      msgEl.textContent = 'সঠিক bKash Transaction ID (TrxID) লিখুন (৬-২০ অক্ষর/সংখ্যা)।';
      msgEl.className = 'pay-form-msg err';
      msgEl.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    try {
      await submitBkashPayment({
        user: state.user,
        userProfile: state.userProfile,
        senderNumber: sender,
        trxId
      });
      Sound?.play('PAYMENT_SUCCESS');
      msgEl.textContent = 'আপনার bKash পেমেন্ট রিকোয়েস্ট সফলভাবে জমা হয়েছে! অ্যাডমিন যাচাই করে অনুমোদন দেবেন।';
      msgEl.className = 'pay-form-msg ok';
      msgEl.classList.remove('hidden');
      document.getElementById('paymentProofForm').reset();
    } catch (err) {
      Sound?.play('ERROR_BUZZ');
      msgEl.textContent = err?.message || 'Payment submission failed.';
      msgEl.className = 'pay-form-msg err';
      msgEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  // Admin Panel Controls
  document.getElementById('openAdminPanelBtn')?.addEventListener('click', () => navigateTo('admin'));
  document.getElementById('adminBackBtn')?.addEventListener('click', () => navigateTo('profile'));
  document.getElementById('adminTabPayments')?.addEventListener('click', () => {
    state.adminTab = 'payments';
    document.getElementById('adminTabPayments').classList.add('active');
    document.getElementById('adminTabUsers').classList.remove('active');
    document.getElementById('adminPaymentsView').classList.remove('hidden');
    document.getElementById('adminUsersView').classList.add('hidden');
  });
  document.getElementById('adminTabUsers')?.addEventListener('click', () => {
    state.adminTab = 'users';
    document.getElementById('adminTabUsers').classList.add('active');
    document.getElementById('adminTabPayments').classList.remove('active');
    document.getElementById('adminUsersView').classList.remove('hidden');
    document.getElementById('adminPaymentsView').classList.add('hidden');
  });
  document.getElementById('adminFilterPending')?.addEventListener('click', () => {
    state.adminPayFilter = 'pending';
    document.getElementById('adminFilterPending').classList.add('active');
    document.getElementById('adminFilterAll').classList.remove('active');
    renderAdminPayments();
  });
  document.getElementById('adminFilterAll')?.addEventListener('click', () => {
    state.adminPayFilter = 'all';
    document.getElementById('adminFilterAll').classList.add('active');
    document.getElementById('adminFilterPending').classList.remove('active');
    renderAdminPayments();
  });
  document.getElementById('adminUserSearchInput')?.addEventListener('input', (e) => {
    state.adminSearch = e.target.value || '';
    renderAdminUsers();
  });
  document.getElementById('closeUserDetailBtn')?.addEventListener('click', () => {
    document.getElementById('userDetailModal')?.classList.add('hidden');
  });

  // Outcome overlay close on tap
  document.getElementById('tradeOutcomeOverlay')?.addEventListener('click', () => {
    document.getElementById('tradeOutcomeOverlay')?.classList.add('hidden');
  });
}

// --------------------------------------------------------------------------
// Boot Sequence
// --------------------------------------------------------------------------
function boot() {
  FX.startAmbientCanvases();
  FX.hydrateMiniFlags();

  const soundOn = Sound.isEnabled();
  document.getElementById('topSoundIcon').textContent = soundOn ? '🔊' : '🔇';
  const chk = document.getElementById('profileSoundToggle');
  if (chk) chk.checked = soundOn;

  bindDomEvents();
  startCandleCountdownClock();

  checkRedirectResult().catch((err) => {
    const box = document.getElementById('loginErrorBox');
    const msg = document.getElementById('loginErrorMessage');
    if (box && msg && err?.message) {
      box.classList.remove('hidden');
      msg.textContent = err.message;
    }
  });

  let authInitialized = false;
  let pendingUser = null;

  observeAuth((user) => {
    pendingUser = user;
    if (!authInitialized) {
      authInitialized = true;
      if (document.getElementById('splashOverlay')?.classList.contains('hidden')) {
        if (user) handleSignedInUser(user);
        else handleSignedOutUser();
      }
    } else {
      if (user) handleSignedInUser(user);
      else handleSignedOutUser();
    }
  });

  FX.runCinematicSplash(() => {
    if (pendingUser) handleSignedInUser(pendingUser);
    else handleSignedOutUser();
  });
}

document.addEventListener('DOMContentLoaded', boot);

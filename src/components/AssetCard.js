/**
 * Individual asset card with live deposit ticker.
 *
 * APY STRATEGY:
 * 1. "В моменте" = protocol formula APY (real-time from interest rate curve, net of fees)
 * 2. "Средний"   = observed exchange rate growth over 10+ min (if available), else protocol APY
 * 3. "Суточный"  = observed exchange rate growth over 24h (if available), else protocol APY
 * 4. "Недельный"  = observed exchange rate growth over 7d (if available), else protocol APY
 *
 * When exchange rate hasn't changed (no on-chain interaction), we show
 * the protocol formula APY with a note about when data was last updated.
 *
 * All data persisted per wallet address. Unlimited cycles.
 */
import { getCoinInfo } from '../api/aptos.js';
import {
  calculateSupplyAPY,
  calculateYieldPerSecond,
  calculateExchangeRate,
  lpToUnderlying,
  formatAPY,
  TIMEFRAMES_MS
} from '../api/calculator.js';
import {
  getState,
  setThreshold,
  getThreshold,
  setTrackingEnabled,
  isTrackingEnabled,
  getPersistentHistory,
  saveTickerState,
  loadTickerState,
} from '../state.js';

// Simple global toast notification
export function showToast(message) {
  let toast = document.getElementById('global-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'global-toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.className = 'global-toast show';
  setTimeout(() => {
    toast.className = 'global-toast';
  }, 3000);
}

const SECONDS_PER_YEAR = 365.25 * 24 * 60 * 60;

// In-memory calibration state per symbol
const tickerState = {};

// Persistent yield unit per symbol
const yieldUnitState = {};

/**
 * Format balance with $ sign and space-separated thousands.
 * Example: 10542.73529750 → "$ 10 542.73529750"
 */
function formatBalance(value) {
  if (value <= 0) return '$ 0.00000000';
  const intPart = Math.floor(value);
  const fracPart = value - intPart;
  const intStr = intPart.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const fracStr = fracPart.toFixed(8).slice(1);
  return `$ ${intStr}${fracStr}`;
}

/**
 * Compute APY from exchange rate growth between two points.
 * Returns APY as decimal (e.g. 0.1973 for 19.73%) or null if rates are same/invalid.
 */
function computeAPY(oldRate, newRate, elapsedSec) {
  if (!oldRate || !newRate || oldRate <= 0 || newRate <= 0) return null;
  if (elapsedSec < 10) return null;
  if (oldRate === newRate) return null; // no on-chain update happened

  const growthRatio = newRate / oldRate;
  const ratePerSec = (growthRatio - 1) / elapsedSec;
  if (ratePerSec <= 0 || !isFinite(ratePerSec)) return null;

  const apy = ratePerSec * SECONDS_PER_YEAR;
  if (apy <= 0 || apy > 5 || !isFinite(apy) || isNaN(apy)) return null;
  return apy;
}

/**
 * Format a timestamp for display.
 * Returns e.g. "19.03, 19:42" or "5 мин назад"
 */
function formatTimestamp(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const now = Date.now();
  const diffMin = Math.floor((now - ts) / 60000);
  if (diffMin < 1) return 'только что';
  if (diffMin < 60) return `${diffMin} мин назад`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ч назад`;
  const day = d.getDate().toString().padStart(2, '0');
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const hour = d.getHours().toString().padStart(2, '0');
  const min = d.getMinutes().toString().padStart(2, '0');
  return `${day}.${month}, ${hour}:${min}`;
}



export function createAssetCard(asset) {
  const card = document.createElement('div');
  card.className = 'asset-card';
  card.dataset.symbol = asset.symbol;

  const coinInfo = getCoinInfo(asset.coinType);
  const decimals = coinInfo.decimals || 8;

  // Current blockchain balance (normalized to human units)
  const underlyingAmount = asset.underlyingAmount || lpToUnderlying(
    asset.collateralAmount || 0,
    asset.reserve || {}
  );
  const blockchainBalance = underlyingAmount / Math.pow(10, decimals);

  // Protocol-estimated yield per second (from interest rate curve)
  const protocolYieldPerSec = calculateYieldPerSecond(
    asset.collateralAmount || 0,
    asset.reserve || {}
  ) / Math.pow(10, decimals);

  // Protocol-estimated APY (from interest rate curve) — NET of protocol fee
  const protocolAPY = calculateSupplyAPY(asset.reserve || {});

  // Current exchange rate
  const currentRate = asset.reserve ? calculateExchangeRate(asset.reserve) : 0;

  // Last interest accrual timestamp from on-chain data
  const accrueTimestamp = asset.reserve?.interest_accrue_timestamp
    ? Number(asset.reserve.interest_accrue_timestamp) * 1000  // seconds → ms
    : null;

  // ---- Calibration logic ----
  const now = Date.now();

  let activeSpeed = protocolYieldPerSec;
  let activeAPY = protocolAPY;
  let isCalibrated = false;
  let syncCount = 1;

  // Try to restore from localStorage if not in memory
  if (!tickerState[asset.symbol]) {
    const stored = loadTickerState(asset.symbol);
    if (stored) {
      tickerState[asset.symbol] = { ...stored };
      tickerState[asset.symbol].lastBlockchainBalance = blockchainBalance;
      tickerState[asset.symbol].lastSyncTime = now;
    }
  }

  const prev = tickerState[asset.symbol];

  if (!prev) {
    tickerState[asset.symbol] = {
      firstBalance: blockchainBalance,
      firstTime: now,
      lastBlockchainBalance: blockchainBalance,
      lastSyncTime: now,
      yieldPerSecond: protocolYieldPerSec,
      protocolAPY: protocolAPY,
      isCalibrated: false,
      calibratedAPY: null,
      syncCount: 1,
      cycleDeltas: [],
    };
    saveTickerState(asset.symbol, tickerState[asset.symbol]);
  } else {
    prev.syncCount++;
    syncCount = prev.syncCount;

    // Record per-cycle delta — NO CAP
    const cycleDelta = blockchainBalance - prev.lastBlockchainBalance;
    const cycleTime = (now - prev.lastSyncTime) / 1000;

    if (cycleTime > 10) {
      prev.cycleDeltas.push({
        delta: cycleDelta,
        time: cycleTime,
        balance: prev.lastBlockchainBalance,
        timestamp: now,
      });
      const cutoff30d = now - 30 * 24 * 3600 * 1000;
      prev.cycleDeltas = prev.cycleDeltas.filter(cd => cd.timestamp > cutoff30d);
    }

    // Calibrate speed from protocol APY
    if (protocolAPY > 0 && blockchainBalance > 0) {
      activeSpeed = (protocolAPY / SECONDS_PER_YEAR) * blockchainBalance;
      activeAPY = protocolAPY;
      isCalibrated = true;
    }

    // Update state
    prev.lastBlockchainBalance = blockchainBalance;
    prev.lastSyncTime = now;
    prev.yieldPerSecond = activeSpeed;
    prev.isCalibrated = isCalibrated;
    prev.protocolAPY = protocolAPY;
    if (isCalibrated) prev.calibratedAPY = activeAPY;

    saveTickerState(asset.symbol, prev);
  }

  // ---- Display values ----
  const threshold = getThreshold(asset.symbol) || '';
  const isTracking = isTrackingEnabled(asset.symbol);

  // ---- Compute Multi-Timeframe APY ----
  const allHistory = getPersistentHistory(asset.symbol);
  const trackingStartTime = allHistory.length > 0 ? allHistory[0][0] : null;

  /**
   * Compute observed APY from exchange rate growth.
   * Returns { apy, isObserved, lastUpdateTime }
   */
  function calcAPYFromHistory(targetMsAgo, requireFull) {
    if (allHistory.length < 2 || currentRate <= 0) {
      return { apy: null, isObserved: false };
    }

    const targetTimestamp = now - targetMsAgo;
    const earliestRecord = allHistory[0];

    if (requireFull) {
      const graceTs = targetTimestamp + targetMsAgo * 0.1;
      if (earliestRecord[0] > graceTs) return { apy: null, isObserved: false };
    } else {
      if (now - earliestRecord[0] < 30000) return { apy: null, isObserved: false };
    }

    // Find record closest to targetTimestamp
    let bestRec = allHistory[0];
    let bestDiff = Math.abs(allHistory[0][0] - targetTimestamp);
    for (let i = 1; i < allHistory.length; i++) {
      const diff = Math.abs(allHistory[i][0] - targetTimestamp);
      if (diff < bestDiff) { bestDiff = diff; bestRec = allHistory[i]; }
    }

    const oldRate = bestRec[2];
    const elapsedSec = (now - bestRec[0]) / 1000;
    const observedAPY = computeAPY(oldRate, currentRate, elapsedSec);

    if (observedAPY !== null) {
      return { apy: observedAPY, isObserved: true };
    }

    // Exchange rate didn't change — no observed data
    return { apy: null, isObserved: false };
  }

  const result1m  = calcAPYFromHistory(TIMEFRAMES_MS.MOMENT,  false);
  const result10m = calcAPYFromHistory(TIMEFRAMES_MS.AVERAGE, true);
  const result24h = calcAPYFromHistory(TIMEFRAMES_MS.DAILY,   true);
  const result7d  = calcAPYFromHistory(TIMEFRAMES_MS.WEEKLY,  true);

  // Final APY values: use observed if available, otherwise protocol formula
  const apy1m  = result1m.isObserved  ? result1m.apy  : protocolAPY;
  const apy10m = result10m.isObserved ? result10m.apy : protocolAPY;
  const apy24h = result24h.isObserved ? result24h.apy : (protocolAPY || null);
  const apy7d  = result7d.isObserved  ? result7d.apy  : (protocolAPY || null);

  // ---- Ticker speed ----
  let tickerAPY = (result10m.isObserved && result10m.apy) || (result1m.isObserved && result1m.apy) || protocolAPY;
  let tickerSpeed = (tickerAPY / SECONDS_PER_YEAR) * blockchainBalance;
  if (tickerSpeed <= 0) tickerSpeed = protocolYieldPerSec;

  if (tickerState[asset.symbol]) {
    tickerState[asset.symbol].yieldPerSecond = tickerSpeed;
  }

  // ---- APY Badge ----
  let apyDisplay;
  let apyClass = '';

  const badgeAPY = (result10m.isObserved && result10m.apy) || (result1m.isObserved && result1m.apy) || null;
  if (badgeAPY !== null) {
    apyDisplay = `${formatAPY(badgeAPY)} ✓`;
    const pct = badgeAPY * 100;
    apyClass = pct < 5 ? 'low' : pct < 15 ? 'medium' : 'good';
  } else if (protocolAPY > 0) {
    apyDisplay = `${formatAPY(protocolAPY)}`;
    const pct = protocolAPY * 100;
    apyClass = pct < 5 ? 'low' : pct < 15 ? 'medium' : 'good';
  } else {
    apyDisplay = 'Ожидание...';
    apyClass = 'waiting';
  }

  // ---- Yield unit (мин/час/день) ----
  if (!yieldUnitState[asset.symbol]) {
    yieldUnitState[asset.symbol] = 'min';
  }
  const yieldUnit = yieldUnitState[asset.symbol];

  // ---- Stats formatting ----
  function formatStatValue(val, isObserved) {
    if (val === null || val === undefined) return '—';
    const pctStr = `${(val * 100).toFixed(2)}%`;
    if (!isObserved) {
      return `${pctStr} <span class="stat-source">формула</span>`;
    }
    return `${pctStr} <span class="stat-source observed">наблюд.</span>`;
  }

  // ---- "Не хватает данных" or value for timeframes that require waiting ----
  function getStatDisplay(result, fallbackAPY, targetMs) {
    // Check if we have enough tracking time
    const elapsed = trackingStartTime ? (now - trackingStartTime) : 0;
    const needsWait = elapsed < targetMs * 0.9;

    if (result.isObserved && result.apy !== null) {
      return formatStatValue(result.apy, true);
    }

    if (fallbackAPY > 0) {
      // We have protocol APY — show it always, mark as formula-based
      if (needsWait) {
        const remaining = targetMs - elapsed;
        const minutes = Math.ceil(remaining / 60000);
        let waitLabel = '';
        if (minutes < 60) waitLabel = `обновл. через ${minutes} мин`;
        else if (minutes < 1440) waitLabel = `обновл. через ${Math.ceil(minutes / 60)} ч`;
        else waitLabel = `обновл. через ${Math.ceil(minutes / 1440)} дн`;
        return `${(fallbackAPY * 100).toFixed(2)}% <span class="stat-source">${waitLabel}</span>`;
      }
      return formatStatValue(fallbackAPY, false);
    }

    return '—';
  }

  // ---- Accrual time text ----
  const accrualTimeText = accrueTimestamp
    ? `Последнее начисление: ${formatTimestamp(accrueTimestamp)}`
    : '';

  // ---- Stats grid ----
  let statsHtml = '';
  if (isTracking) {
    statsHtml = `
      <div class="tracking-stats-grid">
        <div class="stat-item">
          <span class="stat-label">В моменте</span>
          <span class="stat-value">${formatStatValue(apy1m, result1m.isObserved)}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Средний</span>
          <span class="stat-value">${getStatDisplay(result10m, protocolAPY, TIMEFRAMES_MS.AVERAGE)}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Суточный</span>
          <span class="stat-value">${getStatDisplay(result24h, protocolAPY, TIMEFRAMES_MS.DAILY)}</span>
        </div>
        <div class="stat-item">
          <span class="stat-label">Недельный</span>
          <span class="stat-value">${getStatDisplay(result7d, protocolAPY, TIMEFRAMES_MS.WEEKLY)}</span>
        </div>
      </div>
      ${accrualTimeText ? `<div class="accrual-timestamp">${accrualTimeText}</div>` : ''}
    `;
  }

  // ---- Yield rate display ----
  function getRateDisplayHtml(unit) {
    const rateAPY = (result10m.isObserved && result10m.apy) || (result1m.isObserved && result1m.apy) || protocolAPY;
    const yieldPerSec = (rateAPY / SECONDS_PER_YEAR) * blockchainBalance;

    let yieldDisplayValue = yieldPerSec * 60;
    if (unit === 'hour') yieldDisplayValue = yieldPerSec * 3600;
    else if (unit === 'day') yieldDisplayValue = yieldPerSec * 86400;

    if (yieldDisplayValue <= 0) return 'Синхронизация...';

    return `+${yieldDisplayValue.toFixed(6)} ${coinInfo.symbol}/<span class="yield-unit-selector">
        <button class="yield-unit-btn ${unit === 'min' ? 'active' : ''}" data-unit="min">мин</button>
        <button class="yield-unit-btn ${unit === 'hour' ? 'active' : ''}" data-unit="hour">час</button>
        <button class="yield-unit-btn ${unit === 'day' ? 'active' : ''}" data-unit="day">день</button>
       </span>`;
  }

  // ---- Accuracy indicator ----
  const cycleCount = tickerState[asset.symbol]?.cycleDeltas?.length || 0;
  let accuracyText = '';
  if (cycleCount >= 50) accuracyText = '● Высокая точность';
  else if (cycleCount >= 10) accuracyText = '◐ Хорошая точность';
  else if (cycleCount >= 2) accuracyText = '○ Базовая точность';
  else accuracyText = '◌ Сбор данных';

  // ---- USDT icon ----
  const iconHtml = coinInfo.icon === 'usdt'
    ? `<img src="/icons/usdt.svg" alt="USDT" class="asset-icon-img" width="40" height="40">`
    : `<span>${coinInfo.icon}</span>`;

  // ---- Protocol fee info ----
  const reserveRatio = asset.reserve?.reserve_config?.reserve_ratio;
  const feeText = reserveRatio ? `Комиссия протокола: ${reserveRatio}%` : '';

  card.innerHTML = `
    <div class="asset-card-main">
      <div class="asset-header">
        <div class="asset-info">
          <div class="asset-icon">${iconHtml}</div>
          <div>
            <div class="asset-name">${coinInfo.symbol}</div>
          </div>
        </div>
        <div class="asset-apy-container" style="text-align: right;">
          <div class="asset-apy-badge ${apyClass}" id="apy-badge-${asset.symbol}">
            APY: ${apyDisplay}
          </div>
          ${cycleCount > 0 ? `<div class="accuracy-indicator">${accuracyText} (${cycleCount} цикл.)</div>` : ''}
        </div>
      </div>

      <div class="asset-deposit-live">
        <div class="deposit-label">Баланс (Live)</div>
        <div class="deposit-live-value" id="live-balance-${asset.symbol}">
          ${formatBalance(blockchainBalance)}
        </div>
        <div class="deposit-rate" id="deposit-rate-${asset.symbol}">
          ${getRateDisplayHtml(yieldUnit)}
        </div>
      </div>
    </div>

    <div class="asset-card-footer">
      <div class="tracking-row" style="margin-bottom: var(--space-md);">
        <span class="tracking-label">APY</span>
        <label class="tracking-toggle-switch">
          <input type="checkbox" id="track-${asset.symbol}" ${isTracking ? 'checked' : ''}>
          <span class="tracking-slider"></span>
        </label>
      </div>
      
      ${statsHtml}
      
      ${isTracking && feeText ? `<div class="protocol-fee-info">${feeText}</div>` : ''}

      ${isTracking ? `
      <div class="save-tracking-action">
        <button class="btn-save-tracking" id="save-track-${asset.symbol}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
          Сохранить отслеживание
        </button>
      </div>` : ''}

      <div class="threshold-section" style="margin-top: var(--space-md);">
        <label for="threshold-${asset.symbol}">🔔 APY &lt;</label>
        <div class="threshold-input-wrapper">
          <input
            type="number"
            class="threshold-input"
            id="threshold-${asset.symbol}"
            placeholder="0.00"
            step="0.01"
            min="0"
            value="${threshold}"
          />
          <span class="threshold-unit">%</span>
        </div>
        ${threshold ? `<div class="threshold-active">Активно</div>` : ''}
      </div>
    </div>
  `;

  // ---- Event handlers ----
  function attachAllHandlers() {
    const thresholdInput = card.querySelector(`#threshold-${asset.symbol}`);
    if (thresholdInput) {
      let thresholdTimeout;
      thresholdInput.addEventListener('input', (e) => {
        clearTimeout(thresholdTimeout);
        thresholdTimeout = setTimeout(() => {
          const value = e.target.value;
          setThreshold(asset.symbol, value ? parseFloat(value) : null);
        }, 500);
      });
    }

    const trackCheckbox = card.querySelector(`#track-${asset.symbol}`);
    if (trackCheckbox) {
      trackCheckbox.addEventListener('change', (e) => {
        setTrackingEnabled(asset.symbol, e.target.checked);
        if (e.target.checked) {
          showToast('Отслеживание включено. Данные сохраняются.');
        }
      });
    }

    const saveTrackBtn = card.querySelector(`#save-track-${asset.symbol}`);
    if (saveTrackBtn) {
      saveTrackBtn.addEventListener('click', () => {
        showToast('✓ Данные отслеживания успешно сохранены локально');
        saveTrackBtn.classList.add('success-bump');
        setTimeout(() => saveTrackBtn.classList.remove('success-bump'), 300);
      });
    }

    attachUnitHandlers();
  }

  function attachUnitHandlers() {
    const unitButtons = card.querySelectorAll('.yield-unit-btn');
    unitButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const newUnit = e.target.dataset.unit;
        yieldUnitState[asset.symbol] = newUnit;
        const rateContainer = card.querySelector(`#deposit-rate-${asset.symbol}`);
        if (rateContainer) {
          rateContainer.innerHTML = getRateDisplayHtml(newUnit);
          attachUnitHandlers();
        }
      });
    });
  }

  attachAllHandlers();

  card.update = (newAsset) => {
    const newCard = createAssetCard(newAsset);
    if (newCard.innerHTML !== card.innerHTML) {
      card.innerHTML = newCard.innerHTML;
      attachAllHandlers();
    }
  };

  return card;
}

// ===============================
// Live ticker animation (~30fps)
// ===============================
let animationFrameId = null;

export function startAccrualAnimation() {
  if (animationFrameId) cancelAnimationFrame(animationFrameId);

  function animate() {
    const now = Date.now();

    for (const [symbol, st] of Object.entries(tickerState)) {
      if (st.yieldPerSecond <= 0) continue;

      const elapsed = (now - st.lastSyncTime) / 1000;
      const liveBalance = st.lastBlockchainBalance + (st.yieldPerSecond * elapsed);

      const el = document.getElementById(`live-balance-${symbol}`);
      if (el) {
        el.textContent = formatBalance(liveBalance);
      }
    }

    animationFrameId = requestAnimationFrame(animate);
  }

  animationFrameId = requestAnimationFrame(animate);
}

export function stopAccrualAnimation() {
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
}

/**
 * Dashboard component — main panel showing portfolio summary and asset cards
 */
import { getCoinInfo } from '../api/aptos.js';
import { calculateSupplyAPY, lpToUnderlying, formatAPY, calculateYieldPerSecond, calculateExchangeRate } from '../api/calculator.js';
import { createAssetCard, startAccrualAnimation, stopAccrualAnimation } from './AssetCard.js';
import { getState, setState, addBalanceSnapshot, getBalanceHistory, getThreshold } from '../state.js';
import { checkAndNotify } from '../api/telegram.js';

export function createDashboard() {
  const container = document.createElement('div');
  container.id = 'dashboard';
  container.style.display = 'none';

  container.innerHTML = `
    <div class="assets-section" style="margin-top: 24px;">
      <div class="section-title">
        Активы депозита <span class="count" id="asset-count">0</span>
      </div>
      <div class="assets-grid" id="assets-grid"></div>
    </div>
  `;

  return container;
}

/**
 * Process raw data into displayable assets
 */
export function processAssets(data) {
  const { reserves, profiles } = data;
  const assets = [];

  if (!profiles || !reserves) return assets;

  // Handle different profile data formats

  // Format 1: Array of profiles with deposits array
  const profileList = Array.isArray(profiles) ? profiles : [profiles];

  for (const profile of profileList) {
    const deposits = profile.deposits || profile.deposited_reserves || [];

    // Handle array of deposits
    if (Array.isArray(deposits)) {
      for (const deposit of deposits) {
        const coinType = deposit.coinType || deposit.coin_type || deposit.type;
        if (!coinType) continue;

        const collateralAmount = Number(deposit.collateralAmount || deposit.collateral_amount || deposit.amount || 0);
        if (collateralAmount <= 0) continue;

        // Find matching reserve
        let reserve = null;
        for (const [reserveCoinType, reserveData] of Object.entries(reserves)) {
          if (reserveCoinType === coinType ||
            coinType.includes(reserveCoinType) ||
            reserveCoinType.includes(coinType)) {
            reserve = reserveData;
            break;
          }
        }

        const coinInfo = getCoinInfo(coinType);
        const apy = reserve ? calculateSupplyAPY(reserve) : 0;
        const underlyingAmount = reserve ? lpToUnderlying(collateralAmount, reserve) : collateralAmount;

        assets.push({
          coinType,
          symbol: coinInfo.symbol,
          name: coinInfo.name,
          collateralAmount,
          underlyingAmount,
          currentAPY: apy,
          reserve: reserve || {},
          profileAddress: profile.address || profile.profile_address,
          lastBalance: underlyingAmount,
        });
      }
    }

    // Handle object format (coin_type -> deposit data)
    if (typeof deposits === 'object' && !Array.isArray(deposits)) {
      for (const [coinType, depositData] of Object.entries(deposits)) {
        const collateralAmount = Number(depositData?.collateral_amount || depositData?.amount || depositData || 0);
        if (collateralAmount <= 0) continue;

        let reserve = reserves[coinType] || null;
        if (!reserve) {
          for (const [rt, rd] of Object.entries(reserves)) {
            if (rt.includes(coinType) || coinType.includes(rt)) {
              reserve = rd;
              break;
            }
          }
        }

        const coinInfo = getCoinInfo(coinType);
        const apy = reserve ? calculateSupplyAPY(reserve) : 0;
        const underlyingAmount = reserve ? lpToUnderlying(collateralAmount, reserve) : collateralAmount;

        assets.push({
          coinType,
          symbol: coinInfo.symbol,
          name: coinInfo.name,
          collateralAmount,
          underlyingAmount,
          currentAPY: apy,
          reserve: reserve || {},
          profileAddress: profile.address || profile.profile_address,
          lastBalance: underlyingAmount,
        });
      }
    }
  }

  return assets;
}

/**
 * Render the dashboard with current data
 */
export function renderDashboard(assets) {
  const dashboard = document.getElementById('dashboard');
  if (!dashboard) return;

  dashboard.style.display = '';

  // Stop previous animations
  stopAccrualAnimation();

  const grid = document.getElementById('assets-grid');
  const countEl = document.getElementById('asset-count');
  if (!grid || !countEl) return;

  countEl.textContent = assets.length;

  if (assets.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1">
        <div class="empty-icon">📭</div>
        <div class="empty-title">Депозиты не найдены</div>
        <div class="empty-text">На этом кошельке нет активных депозитов на Aries Markets.</div>
      </div>
    `;
    return;
  }

  // Remove the empty state if it was there
  const emptyState = grid.querySelector('.empty-state');
  if (emptyState) emptyState.remove();

  const currentSymbols = new Set(assets.map(a => a.symbol));
  
  // 1. Remove cards for assets that are no longer present
  Array.from(grid.querySelectorAll('.asset-card')).forEach(card => {
    if (!currentSymbols.has(card.dataset.symbol)) {
      card.remove();
    }
  });

  // 2. Update existing or Add new ones
  for (const asset of assets) {
    const coinInfo = getCoinInfo(asset.coinType);
    const exchangeRate = asset.reserve ? calculateExchangeRate(asset.reserve) : 0;
    addBalanceSnapshot(asset.symbol, asset.underlyingAmount, exchangeRate);

    const existingCard = grid.querySelector(`.asset-card[data-symbol="${asset.symbol}"]`);
    
    if (existingCard && typeof existingCard.update === 'function') {
      existingCard.update(asset);
    } else {
      const card = createAssetCard(asset);
      grid.appendChild(card);
    }
  }

  // Store processed assets in state
  setState({ assets });

  // Start live accrual animation
  startAccrualAnimation();

  // Check Telegram thresholds
  const state = getState();
  if (state.telegramEnabled) {
    // Build symbol-keyed thresholds for telegram module
    const symbolThresholds = {};
    for (const asset of assets) {
      const t = getThreshold(asset.symbol);
      if (t !== undefined && t !== null) {
        symbolThresholds[asset.symbol] = t;
      }
    }
    if (Object.keys(symbolThresholds).length > 0) {
      checkAndNotify(assets, symbolThresholds).catch(console.error);
    }
  }
}



/**
 * Update assets after a sync (re-render with new data)
 */
export function updateDashboardAfterSync(newAssets) {
  // Stop old animations
  stopAccrualAnimation();

  // Re-render
  renderDashboard(newAssets);
}

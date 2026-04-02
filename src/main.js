/**
 * Aries DeFi Tracker — Main Entry Point
 *
 * Orchestrates the app: wallet input → blockchain fetch → dashboard display
 * with randomized sync intervals between 50-80 seconds.
 */
import './styles/index.css';
import { fetchAllData, getCoinInfo } from './api/aptos.js';
import { calculateSupplyAPY, calculateYieldPerSecond, lpToUnderlying } from './api/calculator.js';
import { sendTestNotification, getChatId } from './api/telegram.js';
import { getState, setState, subscribe, onWalletSwitch } from './state.js';
import { createWalletInput } from './components/WalletInput.js';
import { createSyncIndicator, startSyncUpdater, stopSyncUpdater } from './components/SyncIndicator.js';
import { createDashboard, processAssets, renderDashboard, updateDashboardAfterSync } from './components/Dashboard.js';

// ============================================
// Constants
// ============================================
const MIN_SYNC_INTERVAL = 50 * 1000; // 50 seconds
const MAX_SYNC_INTERVAL = 80 * 1000; // 80 seconds

// ============================================
// Global state
// ============================================
let syncTimeoutId = null;

/**
 * Get random sync interval between MIN and MAX
 */
function getRandomSyncInterval() {
    return Math.floor(Math.random() * (MAX_SYNC_INTERVAL - MIN_SYNC_INTERVAL + 1)) + MIN_SYNC_INTERVAL;
}

/**
 * Initialize the application
 */
function init() {
    const app = document.getElementById('app');

    // Build the app structure
    app.innerHTML = '';

    // Header
    const header = document.createElement('header');
    header.className = 'app-header';
    header.innerHTML = `
    <h1 class="app-logo">Aries DeFi Tracker</h1>
    <p class="app-subtitle">Мониторинг доходности в реальном времени · Блокчейн Aptos</p>
  `;
    app.appendChild(header);

    // Wallet input
    const walletInput = createWalletInput(handleWalletSubmit);
    app.appendChild(walletInput);

    // Sync indicator
    const syncIndicator = createSyncIndicator();
    app.appendChild(syncIndicator);

    // Telegram settings panel (will be pushed down via CSS flex/grid or placed specifically)
    const telegramPanel = createTelegramPanel();

    // Dashboard
    const dashboard = createDashboard();
    app.appendChild(dashboard);
    app.appendChild(telegramPanel);

    // Footer
    const footer = document.createElement('footer');
    footer.className = 'app-footer';
    footer.innerHTML = `
    <p>Aries DeFi Tracker · Данные из <a href="https://app.ariesmarkets.xyz" target="_blank" rel="noopener">Aries Markets</a> на Aptos</p>
    <p style="margin-top: 4px; opacity: 0.6">Читается напрямую из блокчейна (Баланс обновляется только при новых транзакциях или капитализации процентов)</p>
  `;
    app.appendChild(footer);

    // Start sync updater
    startSyncUpdater(getState);

    // Auto-load if wallet address is saved
    const savedAddress = getState().walletAddress;
    if (savedAddress) {
        // Slight delay to let DOM render
        setTimeout(() => handleWalletSubmit(savedAddress), 500);
    }
}

/**
 * Handle wallet address submission
 */
async function handleWalletSubmit(address) {
    // Clear previous sync
    clearSyncTimeout();

    // Restore per-wallet data (syncCount, etc.) before starting
    onWalletSwitch(address);

    setState({
        isLoading: true,
        error: null,
        isSyncing: true,
        walletAddress: address,
    });

    try {
        const data = await fetchAllData(address);

        setState({
            reserves: data.reserves,
            profiles: data.profiles,
            dataSource: data.source,
            lastSyncTime: Date.now(),
            isSyncing: false,
            isLoading: false,
            syncCount: getState().syncCount + 1,
        });

        // Process and render
        const assets = processAssets(data);
        renderDashboard(assets);

        if (assets.length === 0 && !data.profiles) {
            console.warn('No deposits found. The wallet might not have positions on Aries Markets.');
        }

        // Schedule next sync
        scheduleNextSync(address);

    } catch (error) {
        console.error('Data fetch error:', error);
        setState({
            isLoading: false,
            isSyncing: false,
            error: error.message,
        });
        throw error;
    }
}

/**
 * Perform a background sync
 */
async function performSync(address) {
    setState({ isSyncing: true });

    try {
        const data = await fetchAllData(address);

        setState({
            reserves: data.reserves,
            profiles: data.profiles,
            dataSource: data.source,
            lastSyncTime: Date.now(),
            isSyncing: false,
            syncCount: getState().syncCount + 1,
        });

        const assets = processAssets(data);
        updateDashboardAfterSync(assets);

        console.log(`[Sync #${getState().syncCount}] Refreshed at ${new Date().toLocaleTimeString()} via ${data.source}`);

    } catch (error) {
        console.error('Sync error:', error);
        setState({ isSyncing: false, error: error.message });
    }

    // Schedule next sync
    scheduleNextSync(address);
}

/**
 * Schedule the next blockchain sync with randomized interval
 */
function scheduleNextSync(address) {
    clearSyncTimeout();

    const interval = getRandomSyncInterval();
    const nextTime = Date.now() + interval;

    setState({ nextSyncTime: nextTime });

    console.log(`Next sync in ${(interval / 1000).toFixed(0)}s (at ${new Date(nextTime).toLocaleTimeString()})`);

    syncTimeoutId = setTimeout(() => {
        performSync(address);
    }, interval);
}

/**
 * Clear sync timeout
 */
function clearSyncTimeout() {
    if (syncTimeoutId) {
        clearTimeout(syncTimeoutId);
        syncTimeoutId = null;
    }
}

/**
 * Create Telegram settings panel
 */
function createTelegramPanel() {
    const state = getState();
    const panel = document.createElement('div');
    panel.className = 'telegram-panel';
    panel.id = 'telegram-panel';

    panel.innerHTML = `
    <div class="telegram-header" id="telegram-header">
      <div class="telegram-title">
        <span class="tg-icon">📲</span>
        Уведомления Telegram
      </div>
      <div class="accordion-icon" id="telegram-accordion-icon">v</div>
    </div>
    <div class="telegram-body" id="telegram-body" style="display: none;">
      <p class="tg-description">Получайте уведомления, когда APY вашего актива падает ниже заданного порога.</p>
      
      <div class="telegram-toggle-row">
        <span>Включить уведомления</span>
        <label class="toggle-switch">
          <input type="checkbox" id="telegram-toggle" ${state.telegramEnabled ? 'checked' : ''} />
          <span class="toggle-slider"></span>
        </label>
      </div>

      <div class="telegram-chat-id">
        <input
          type="text"
          id="telegram-chat-input"
          placeholder="ID Чата (авто или вручную)"
          value="${state.telegramChatId}"
        />
        <button class="telegram-test-btn" id="telegram-test-btn">Тест 🔔</button>
      </div>
      <div id="telegram-status-msg" class="telegram-status" style="display:none"></div>
    </div>
  `;

    // Event listeners
    const toggle = panel.querySelector('#telegram-toggle');
    const chatInput = panel.querySelector('#telegram-chat-input');
    const testBtn = panel.querySelector('#telegram-test-btn');
    const statusMsg = panel.querySelector('#telegram-status-msg');

    if (toggle) {
        toggle.addEventListener('change', (e) => {
            setState({ telegramEnabled: e.target.checked });
        });
    }

    if (chatInput) {
        chatInput.addEventListener('change', (e) => {
            const chatId = e.target.value.trim();
            setState({ telegramChatId: chatId });
            localStorage.setItem('telegram_chat_id', chatId);
        });
    }

    if (testBtn) {
        testBtn.addEventListener('click', async () => {
            testBtn.disabled = true;
            testBtn.textContent = 'Отправка...';

            if (!chatInput.value.trim()) {
                const detectedId = await getChatId();
                if (detectedId) {
                    chatInput.value = detectedId;
                    setState({ telegramChatId: detectedId });
                }
            }

            const result = await sendTestNotification();

            statusMsg.style.display = '';
            if (result.success) {
                statusMsg.className = 'telegram-status success';
                statusMsg.textContent = `✅ Уведомление отправлено! ID: ${result.chatId}`;
                if (result.chatId) {
                    chatInput.value = result.chatId;
                    setState({ telegramChatId: result.chatId });
                }
            } else {
                statusMsg.className = 'telegram-status error';
                statusMsg.textContent = `❌ ${result.error || 'Ошибка отправки. Сначала напишите боту в Telegram.'}`;
            }

            testBtn.disabled = false;
            testBtn.textContent = 'Тест 🔔';
        });
    }

    const tgHeader = panel.querySelector('#telegram-header');
    const tgBody = panel.querySelector('#telegram-body');
    const tgIcon = panel.querySelector('#telegram-accordion-icon');

    if (tgHeader && tgBody) {
        tgHeader.addEventListener('click', (e) => {
            if (e.target.closest('.toggle-switch')) return;

            if (tgBody.style.display === 'none') {
                tgBody.style.display = 'block';
                tgIcon.style.transform = 'rotate(180deg)';
            } else {
                tgBody.style.display = 'none';
                tgIcon.style.transform = 'rotate(0deg)';
            }
        });
    }

    return panel;
}

// ============================================
// Initialize app on page load
// ============================================
document.addEventListener('DOMContentLoaded', init);

// If DOM is already ready
if (document.readyState !== 'loading') {
    init();
}

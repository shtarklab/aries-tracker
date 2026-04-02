/**
 * Reactive state management for the application.
 * 
 * KEY DESIGN: all historical/tracking data is scoped by wallet address
 * using composite keys "walletAddress:symbol" so that switching wallets
 * or re-entering the same wallet preserves all accumulated data.
 */

// ==========================================
// Helpers: wallet-scoped storage keys
// ==========================================

/**
 * Create a composite key "shortWallet:symbol" for per-wallet data.
 * Uses last 8 chars of address to keep keys short.
 */
function walletKey(walletAddress, symbol) {
    const short = walletAddress ? walletAddress.slice(-8) : 'unknown';
    return `${short}:${symbol}`;
}

/**
 * Get current wallet address (from state)
 */
function currentWallet() {
    return state.walletAddress || '';
}

// ==========================================
// Migration: detect and upgrade old data
// ==========================================
function loadAssetHistory() {
    const raw = JSON.parse(localStorage.getItem('asset_history') || '{}');
    
    // Detect old format: keys without ":" are old-style (just symbol like "USDT")
    let needsMigration = false;
    for (const [key, recs] of Object.entries(raw)) {
        // Old format: key is just "USDT", new format: "abc12345:USDT"
        if (!key.includes(':')) {
            needsMigration = true;
            break;
        }
        // Also migrate 2-element records (no exchangeRate)
        if (recs.length > 0 && recs[0].length < 3) {
            needsMigration = true;
            break;
        }
    }
    
    if (needsMigration) {
        // Migrate or clear
        const savedWallet = localStorage.getItem('wallet_address') || '';
        if (savedWallet) {
            // Re-key old data under the saved wallet
            const migrated = {};
            for (const [key, recs] of Object.entries(raw)) {
                const symbol = key.includes(':') ? key.split(':')[1] : key;
                const newKey = walletKey(savedWallet, symbol);
                // Filter out records without exchangeRate
                const validRecs = recs.filter(r => r.length >= 3 && r[2] > 0);
                if (validRecs.length > 0) {
                    migrated[newKey] = validRecs;
                }
            }
            localStorage.setItem('asset_history', JSON.stringify(migrated));
            return migrated;
        } else {
            localStorage.removeItem('asset_history');
            return {};
        }
    }
    
    return raw;
}

function loadTrackingEnabled() {
    const raw = JSON.parse(localStorage.getItem('tracking_enabled') || '{}');
    // Migrate old keys (just symbol) to wallet-scoped
    let needsMigration = false;
    for (const key of Object.keys(raw)) {
        if (!key.includes(':')) { needsMigration = true; break; }
    }
    if (needsMigration) {
        const savedWallet = localStorage.getItem('wallet_address') || '';
        if (savedWallet) {
            const migrated = {};
            for (const [key, val] of Object.entries(raw)) {
                const symbol = key.includes(':') ? key.split(':')[1] : key;
                migrated[walletKey(savedWallet, symbol)] = val;
            }
            localStorage.setItem('tracking_enabled', JSON.stringify(migrated));
            return migrated;
        }
        localStorage.removeItem('tracking_enabled');
        return {};
    }
    return raw;
}

function loadThresholds() {
    const raw = JSON.parse(localStorage.getItem('apy_thresholds') || '{}');
    let needsMigration = false;
    for (const key of Object.keys(raw)) {
        if (!key.includes(':')) { needsMigration = true; break; }
    }
    if (needsMigration) {
        const savedWallet = localStorage.getItem('wallet_address') || '';
        if (savedWallet) {
            const migrated = {};
            for (const [key, val] of Object.entries(raw)) {
                const symbol = key.includes(':') ? key.split(':')[1] : key;
                migrated[walletKey(savedWallet, symbol)] = val;
            }
            localStorage.setItem('apy_thresholds', JSON.stringify(migrated));
            return migrated;
        }
        localStorage.removeItem('apy_thresholds');
        return {};
    }
    return raw;
}

// ==========================================
// Load per-wallet sync count
// ==========================================
function loadSyncCount() {
    const wallet = localStorage.getItem('wallet_address') || '';
    if (!wallet) return 0;
    const counts = JSON.parse(localStorage.getItem('sync_counts') || '{}');
    return counts[wallet.slice(-8)] || 0;
}

function saveSyncCount(walletAddress, count) {
    const counts = JSON.parse(localStorage.getItem('sync_counts') || '{}');
    counts[walletAddress.slice(-8)] = count;
    localStorage.setItem('sync_counts', JSON.stringify(counts));
}

// ==========================================
// State
// ==========================================

const state = {
    // Wallet
    walletAddress: localStorage.getItem('wallet_address') || '',
    isLoading: false,
    error: null,

    // Blockchain data
    reserves: {},
    profiles: null,
    assets: [],
    dataSource: '',

    // Sync
    lastSyncTime: null,
    nextSyncTime: null,
    isSyncing: false,
    syncCount: loadSyncCount(),

    // Current Session History (in-memory, up to 200)
    balanceHistory: {},

    // Persistent Historical Tracking — wallet-scoped
    trackingEnabled: loadTrackingEnabled(),
    // Format: { "shortWallet:symbol": [[timestamp, balance, exchangeRate], ...] }
    assetHistory: loadAssetHistory(),

    // Alerts — wallet-scoped
    thresholds: loadThresholds(),
    lastAlerts: [],

    // Telegram
    telegramChatId: localStorage.getItem('telegram_chat_id') || '',
    telegramEnabled: localStorage.getItem('telegram_enabled') === 'true',
};

// Subscribers
const listeners = new Map();
let listenerIdCounter = 0;

export function subscribe(callback) {
    const id = ++listenerIdCounter;
    listeners.set(id, callback);
    return () => listeners.delete(id);
}

export function setState(updates) {
    const prevState = { ...state };
    Object.assign(state, updates);

    // Persist relevant state to localStorage
    if (updates.walletAddress !== undefined) {
        localStorage.setItem('wallet_address', updates.walletAddress);
    }
    if (updates.thresholds !== undefined) {
        localStorage.setItem('apy_thresholds', JSON.stringify(updates.thresholds));
    }
    if (updates.telegramEnabled !== undefined) {
        localStorage.setItem('telegram_enabled', String(updates.telegramEnabled));
    }
    if (updates.telegramChatId !== undefined) {
        localStorage.setItem('telegram_chat_id', updates.telegramChatId);
    }
    if (updates.trackingEnabled !== undefined) {
        localStorage.setItem('tracking_enabled', JSON.stringify(updates.trackingEnabled));
    }
    if (updates.assetHistory !== undefined) {
        localStorage.setItem('asset_history', JSON.stringify(updates.assetHistory));
    }
    if (updates.syncCount !== undefined && state.walletAddress) {
        saveSyncCount(state.walletAddress, updates.syncCount);
    }

    // Notify all listeners
    for (const cb of listeners.values()) {
        try {
            cb(state, prevState);
        } catch (e) {
            console.error('State listener error:', e);
        }
    }
}

export function getState() {
    return { ...state };
}

// ==========================================
// Wallet-scoped data access helpers
// ==========================================

/**
 * Get the composite key for a symbol under the current wallet.
 */
export function getWalletSymbolKey(symbol) {
    return walletKey(state.walletAddress, symbol);
}

export function setThreshold(symbol, value) {
    const key = getWalletSymbolKey(symbol);
    const thresholds = { ...state.thresholds };
    if (value === null || value === undefined || value === '') {
        delete thresholds[key];
    } else {
        thresholds[key] = Number(value);
    }
    setState({ thresholds });
}

export function getThreshold(symbol) {
    const key = getWalletSymbolKey(symbol);
    return state.thresholds[key];
}

export function setTrackingEnabled(symbol, isEnabled) {
    const key = getWalletSymbolKey(symbol);
    const trackingEnabled = { ...state.trackingEnabled };
    trackingEnabled[key] = isEnabled;
    setState({ trackingEnabled });
}

export function isTrackingEnabled(symbol) {
    const key = getWalletSymbolKey(symbol);
    return state.trackingEnabled[key] || false;
}

// 30 days in milliseconds
const MAX_HISTORY_MS = 30 * 24 * 60 * 60 * 1000;

export function addBalanceSnapshot(symbol, balance, exchangeRate) {
    const now = Date.now();
    const key = getWalletSymbolKey(symbol);

    // 1. Session History (for basic ticker calibration)
    const sessionHistory = { ...state.balanceHistory };
    if (!sessionHistory[key]) sessionHistory[key] = [];

    const lastSnap = sessionHistory[key][sessionHistory[key].length - 1];

    if (!lastSnap || (now - lastSnap.timestamp) >= 1000) {
        sessionHistory[key].push({ balance, exchangeRate: exchangeRate || 0, timestamp: now });
        if (sessionHistory[key].length > 200) {
            sessionHistory[key] = sessionHistory[key].slice(-200);
        }
        setState({ balanceHistory: sessionHistory });
    }

    // 2. Persistent Tracking History (always save for APY calculations)
    // Format: [timestamp, balance, exchangeRate]
    const historyStore = { ...state.assetHistory };
    if (!historyStore[key]) historyStore[key] = [];

    const lastRec = historyStore[key][historyStore[key].length - 1];

    if (!lastRec || (now - lastRec[0]) >= 50000) {
        historyStore[key].push([now, balance, exchangeRate || 0]);

        // Clean up records older than 30 days
        const cutoffTime = now - MAX_HISTORY_MS;
        historyStore[key] = historyStore[key].filter(rec => rec[0] >= cutoffTime);

        setState({ assetHistory: historyStore });
    }
}

export function getBalanceHistory(symbol) {
    const key = getWalletSymbolKey(symbol);
    return state.balanceHistory[key] || [];
}

/**
 * Returns the persistently tracked history for a symbol under the current wallet
 */
export function getPersistentHistory(symbol) {
    const key = getWalletSymbolKey(symbol);
    return state.assetHistory[key] || [];
}

/**
 * Helper: Find the data point closest to `targetMsAgo`
 */
export function getSnapshotAtOffset(symbol, targetMsAgo, requireFullTime = false) {
    const history = getPersistentHistory(symbol);
    if (history.length < 2) return null;

    const targetTimestamp = Date.now() - targetMsAgo;
    const earliestRecord = history[0];

    if (requireFullTime) {
        const graceTimestamp = targetTimestamp + (targetMsAgo * 0.1);
        if (earliestRecord[0] > graceTimestamp) return null;
    } else {
        if (earliestRecord[0] >= targetTimestamp) {
            if (Date.now() - earliestRecord[0] > 15000) return earliestRecord;
            return null;
        }
    }

    let bestMatch = history[0];
    let minDiff = Math.abs(history[0][0] - targetTimestamp);

    for (let i = 1; i < history.length; i++) {
        const diff = Math.abs(history[i][0] - targetTimestamp);
        if (diff < minDiff) {
            minDiff = diff;
            bestMatch = history[i];
        }
    }

    return bestMatch;
}

// ==========================================
// TickerState persistence (per wallet)
// ==========================================
const TICKER_STORAGE_KEY = 'ticker_state';

/**
 * Save tickerState for a symbol to localStorage (scoped by wallet)
 */
export function saveTickerState(symbol, data) {
    const key = getWalletSymbolKey(symbol);
    const stored = JSON.parse(localStorage.getItem(TICKER_STORAGE_KEY) || '{}');
    stored[key] = {
        firstBalance: data.firstBalance,
        firstTime: data.firstTime,
        lastBlockchainBalance: data.lastBlockchainBalance,
        lastSyncTime: data.lastSyncTime,
        yieldPerSecond: data.yieldPerSecond,
        protocolAPY: data.protocolAPY,
        isCalibrated: data.isCalibrated,
        calibratedAPY: data.calibratedAPY,
        syncCount: data.syncCount,
        cycleDeltas: (data.cycleDeltas || []).filter(cd => cd.timestamp > Date.now() - 30 * 24 * 3600 * 1000),
    };
    localStorage.setItem(TICKER_STORAGE_KEY, JSON.stringify(stored));
}

/**
 * Load tickerState for a symbol from localStorage (scoped by wallet)
 */
export function loadTickerState(symbol) {
    const key = getWalletSymbolKey(symbol);
    const stored = JSON.parse(localStorage.getItem(TICKER_STORAGE_KEY) || '{}');
    return stored[key] || null;
}

/**
 * Called when user switches wallet — reload syncCount for the new wallet
 */
export function onWalletSwitch(walletAddress) {
    const counts = JSON.parse(localStorage.getItem('sync_counts') || '{}');
    const count = counts[walletAddress.slice(-8)] || 0;
    // Don't trigger full setState, just update internal
    state.syncCount = count;
}

export default state;

/**
 * Sync indicator bar showing blockchain sync status — fully in Russian
 */

export function createSyncIndicator() {
    const container = document.createElement('div');
    container.className = 'sync-bar';
    container.id = 'sync-indicator';
    container.style.display = 'none';

    container.innerHTML = `
    <div class="sync-status">
      <div class="sync-dot" id="sync-dot"></div>
      <span id="sync-status-text">Ожидание первой синхронизации...</span>
    </div>
    <div class="sync-countdown" id="sync-countdown"></div>
    <div class="sync-progress" id="sync-progress" style="width: 0%"></div>
  `;

    return container;
}

/**
 * Format data source to a short Russian label
 */
function formatSource(source) {
    if (!source) return 'блокчейн';
    if (source.includes('direct')) return 'прямое чтение';
    if (source.includes('api')) return 'API';
    if (source.includes('fullnode')) return 'полный узел';
    return 'блокчейн';
}

/**
 * Format "time ago" in Russian
 */
function formatTimeAgo(seconds) {
    if (seconds < 60) return `${seconds} сек назад`;
    const min = Math.floor(seconds / 60);
    const sec = seconds % 60;
    if (min < 60) return `${min} мин ${sec} сек назад`;
    const hours = Math.floor(min / 60);
    return `${hours} ч ${min % 60} мин назад`;
}

/**
 * Update the sync indicator state
 */
export function updateSyncIndicator(state) {
    const container = document.getElementById('sync-indicator');
    if (!container) return;

    container.style.display = '';

    const dot = document.getElementById('sync-dot');
    const statusText = document.getElementById('sync-status-text');
    const countdown = document.getElementById('sync-countdown');
    const progress = document.getElementById('sync-progress');

    if (state.isSyncing) {
        dot.className = 'sync-dot syncing';
        statusText.textContent = 'Синхронизация с блокчейном...';
        countdown.textContent = '';
        progress.style.width = '100%';
    } else if (state.error) {
        dot.className = 'sync-dot error';
        statusText.textContent = 'Ошибка синхронизации';
        countdown.textContent = '';
    } else if (state.lastSyncTime) {
        dot.className = 'sync-dot';
        const ago = Math.floor((Date.now() - state.lastSyncTime) / 1000);
        const sourceLabel = formatSource(state.dataSource);
        statusText.textContent = `Обновлено ${formatTimeAgo(ago)} · ${sourceLabel}`;

        // Show countdown to next sync
        if (state.nextSyncTime) {
            const remaining = Math.max(0, Math.floor((state.nextSyncTime - Date.now()) / 1000));
            countdown.textContent = `Обновление через: ${remaining} сек`;

            // Calculate progress percentage
            const totalInterval = state.nextSyncTime - state.lastSyncTime;
            const elapsed = Date.now() - state.lastSyncTime;
            const pct = Math.min(100, (elapsed / totalInterval) * 100);
            progress.style.width = `${pct}%`;
        }
    }
}

// Auto-update the sync indicator every second
let syncIntervalId = null;

export function startSyncUpdater(getStateFn) {
    if (syncIntervalId) clearInterval(syncIntervalId);
    syncIntervalId = setInterval(() => {
        const state = getStateFn();
        updateSyncIndicator(state);
    }, 1000);
}

export function stopSyncUpdater() {
    if (syncIntervalId) {
        clearInterval(syncIntervalId);
        syncIntervalId = null;
    }
}

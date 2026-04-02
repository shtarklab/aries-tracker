/**
 * Telegram Bot notification module
 */

const BOT_TOKEN = '8645778701:AAEr492TjdaP9RlDe2rL3LdDJyU9Z6okL-A';
const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;

// Rate limiting: track last notification time per asset
const lastNotificationTime = {};
const NOTIFICATION_COOLDOWN = 10 * 60 * 1000; // 10 minutes

/**
 * Get chat ID from Telegram (auto-detect from recent messages)
 */
export async function getChatId() {
    // Check localStorage first
    const cached = localStorage.getItem('telegram_chat_id');
    if (cached) return cached;

    try {
        const response = await fetch(`${TELEGRAM_API}/getUpdates?limit=5`);
        if (!response.ok) throw new Error(`Telegram API error: ${response.status}`);

        const data = await response.json();
        if (data.ok && data.result && data.result.length > 0) {
            // Get the most recent message's chat ID
            const lastUpdate = data.result[data.result.length - 1];
            const chatId = lastUpdate.message?.chat?.id || lastUpdate.callback_query?.message?.chat?.id;

            if (chatId) {
                localStorage.setItem('telegram_chat_id', String(chatId));
                return String(chatId);
            }
        }
    } catch (error) {
        console.error('Failed to auto-detect Telegram chat ID:', error);
    }

    return null;
}

/**
 * Send a message via Telegram Bot API
 */
export async function sendMessage(chatId, text, parseMode = 'HTML') {
    try {
        const response = await fetch(`${TELEGRAM_API}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                text,
                parse_mode: parseMode,
                disable_web_page_preview: true,
            }),
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.description || `Telegram error: ${response.status}`);
        }

        const result = await response.json();
        return result.ok;
    } catch (error) {
        console.error('Failed to send Telegram message:', error);
        return false;
    }
}

/**
 * Send APY alert notification
 */
export async function sendAPYAlert(asset, currentAPY, threshold) {
    const chatId = await getChatId();
    if (!chatId) {
        console.warn('No Telegram chat ID available. User needs to message the bot first.');
        return false;
    }

    // Rate limiting check
    const lastTime = lastNotificationTime[asset.symbol];
    if (lastTime && (Date.now() - lastTime) < NOTIFICATION_COOLDOWN) {
        console.debug(`APY alert for ${asset.symbol} throttled (cooldown)`);
        return false;
    }

    const apyPercent = (currentAPY * 100).toFixed(3);
    const thresholdPercent = (threshold * 100).toFixed(3);

    const message = `🚨 <b>APY Alert — ${asset.symbol}</b>\n\n` +
        `⬇️ APY dropped below your threshold!\n\n` +
        `📊 Current APY: <code>${apyPercent}%</code>\n` +
        `🎯 Threshold: <code>${thresholdPercent}%</code>\n` +
        `💰 Asset: ${asset.name} (${asset.symbol})\n` +
        `🔗 Protocol: Aries Markets\n\n` +
        `⏰ ${new Date().toLocaleString()}\n\n` +
        `<i>Check your positions at app.ariesmarkets.xyz</i>`;

    const sent = await sendMessage(chatId, message);

    if (sent) {
        lastNotificationTime[asset.symbol] = Date.now();
    }

    return sent;
}

/**
 * Check all assets against thresholds and notify
 */
export async function checkAndNotify(assets, thresholds) {
    const alerts = [];

    for (const asset of assets) {
        const threshold = thresholds[asset.symbol];
        if (threshold === undefined || threshold === null) continue;

        const thresholdDecimal = threshold > 1 ? threshold / 100 : threshold;

        if (asset.currentAPY < thresholdDecimal && asset.currentAPY >= 0) {
            const sent = await sendAPYAlert(asset, asset.currentAPY, thresholdDecimal);
            if (sent) {
                alerts.push({
                    symbol: asset.symbol,
                    currentAPY: asset.currentAPY,
                    threshold: thresholdDecimal,
                    time: Date.now(),
                });
            }
        }
    }

    return alerts;
}

/**
 * Send test notification to verify setup
 */
export async function sendTestNotification() {
    const chatId = await getChatId();
    if (!chatId) {
        return { success: false, error: 'No chat ID. Please message the Telegram bot first.' };
    }

    const message = `✅ <b>Aries DeFi Tracker</b>\n\n` +
        `Test notification successful!\n` +
        `Your alerts are configured correctly.\n\n` +
        `⏰ ${new Date().toLocaleString()}`;

    const sent = await sendMessage(chatId, message);
    return { success: sent, chatId };
}

/**
 * APY and yield calculation engine for Aries Markets
 * 
 * Works with ReserveDetails data from view function reserve::reserve_state<T>
 * which returns struct with fields:
 * - total_lp_supply (u128 string)
 * - total_cash_available (u128 string)
 * - initial_exchange_rate_decimal (u128 string)
 * - reserve_amount_decimal (u128 string)
 * - total_borrowed_share_decimal (u128 string)
 * - total_borrowed_decimal (u128 string)
 * - interest_accrue_timestamp (u64 string)
 */

export const SECONDS_PER_YEAR = 365.25 * 24 * 60 * 60;

// Timeframes for historical APY calculation
export const TIMEFRAMES_MS = {
    MOMENT: 60 * 1000,            // 1 minute (1 cycle)
    AVERAGE: 10 * 60 * 1000,      // 10 minutes (10 cycles)
    DAILY: 24 * 60 * 60 * 1000,   // 24 hours
    WEEKLY: 7 * 24 * 60 * 60 * 1000 // 7 days
};

// Aries Decimal scaling factor: 10^18
const DECIMAL_SCALE = 1e18;

/**
 * Parse a scaled Decimal value (u128 / 10^18)
 */
function parseAriesDecimal(obj) {
    if (!obj) return 0;
    const val = obj.val !== undefined ? obj.val : obj;
    return Number(val) / DECIMAL_SCALE;
}

/**
 * Parse a raw u128 value (not scaled)
 */
function parseRaw(obj) {
    if (!obj) return 0;
    const val = obj.val !== undefined ? obj.val : obj;
    return Number(val);
}

/**
 * Calculate utilization rate from reserve data
 */
export function calculateUtilization(reserve) {
    const totalBorrowed = parseAriesDecimal(reserve.total_borrowed || reserve.totalBorrowed);
    const totalCash = parseRaw(reserve.total_cash_available || reserve.totalCashAvailable);
    const totalSupply = totalCash + totalBorrowed;

    if (totalSupply <= 0) return 0;
    return totalBorrowed / totalSupply;
}

/**
 * Calculate supply APY from on-chain data
 */
export function calculateSupplyAPY(reserve) {
    // If we have a pre-calculated APY, use it
    if (reserve.supplyAPY && reserve.supplyAPY > 0) {
        let apy = reserve.supplyAPY;
        if (apy > 1 && apy < 100) apy = apy / 100;
        return apy;
    }

    const utilization = calculateUtilization(reserve);
    const borrowRate = calculateBorrowRate(utilization, reserve);

    // reserve_ratio is e.g. 35 for 35% protocol fee
    const reserveRatio = reserve.reserve_config?.reserve_ratio;
    const protocolFee = reserveRatio !== undefined ? Number(reserveRatio) / 100 : 0.10;

    const apy = borrowRate * utilization * (1 - protocolFee);
    
    console.debug('[APY Calc]', {
        utilization: (utilization * 100).toFixed(2) + '%',
        borrowRate: (borrowRate * 100).toFixed(2) + '%',
        reserveRatio,
        protocolFee: (protocolFee * 100).toFixed(1) + '%',
        resultAPY: (apy * 100).toFixed(3) + '%',
        hasConfig: !!reserve?.interest_rate_config,
    });

    return Math.max(0, apy);
}

/**
 * Calculate borrow rate using the interest rate curve
 */
function calculateBorrowRate(utilization, reserve) {
    const config = reserve?.interest_rate_config;
    if (config) {
        const optimalUtil = Number(config.optimal_utilization) / 100;
        const minRate = Number(config.min_borrow_rate) / 100;
        const optimalRate = Number(config.optimal_borrow_rate) / 100;
        const maxRate = Number(config.max_borrow_rate) / 100;

        if (utilization <= optimalUtil) {
            return minRate + (optimalRate - minRate) * (utilization / optimalUtil);
        } else {
            return optimalRate + (maxRate - optimalRate) * ((utilization - optimalUtil) / (1 - optimalUtil));
        }
    }

    // Default fallback based on major assets
    let optimalUtil = 0.80;
    let minRate = 0.02;
    let optimalRate = 0.10;
    let maxRate = 3.0;

    if (reserve?.symbol === 'USDT' || reserve?.symbol === 'USDC') {
        optimalUtil = 0.90;
        minRate = 0.05;
        optimalRate = 0.15;
        maxRate = 5.0;
    }

    if (utilization <= optimalUtil) {
        return minRate + (optimalRate - minRate) * (utilization / optimalUtil);
    } else {
        return optimalRate + (maxRate - optimalRate) * ((utilization - optimalUtil) / (1 - optimalUtil));
    }
}

/**
 * Calculate exchange rate between LP tokens and underlying
 * exchangeRate = (totalCash + totalBorrowed - reserveAmount) / totalLpSupply
 */
export function calculateExchangeRate(reserve) {
    const totalLp = parseRaw(reserve.total_lp_supply || reserve.totalLpSupply);
    const initialRate = parseAriesDecimal(reserve.initial_exchange_rate || reserve.initialExchangeRate);

    if (totalLp <= 0) return initialRate || 1;

    const totalCash = parseRaw(reserve.total_cash_available || reserve.totalCashAvailable);
    const totalBorrowed = parseAriesDecimal(reserve.total_borrowed || reserve.totalBorrowed);
    const reserveAmount = parseAriesDecimal(reserve.reserve_amount || reserve.reserveAmount);

    const exchangeRate = (totalCash + totalBorrowed - reserveAmount) / totalLp;
    return exchangeRate > 0 ? exchangeRate : (initialRate || 1);
}

/**
 * Calculate the underlying amount from LP tokens
 */
export function lpToUnderlying(lpAmount, reserve) {
    const exchangeRate = calculateExchangeRate(reserve);
    return lpAmount * exchangeRate;
}

/**
 * Calculate per-second yield rate for animation
 */
export function calculateYieldPerSecond(depositAmount, reserve) {
    const apy = calculateSupplyAPY(reserve);
    if (apy <= 0 || depositAmount <= 0) return 0;

    const underlyingAmount = lpToUnderlying(depositAmount, reserve);
    return (underlyingAmount * apy) / SECONDS_PER_YEAR;
}

/**
 * Calculate actual APY from two balance snapshots
 */
export function calculateActualAPY(previousBalance, currentBalance, timeDeltaSeconds) {
    if (previousBalance <= 0 || timeDeltaSeconds <= 0) return 0;

    const growthRate = currentBalance / previousBalance;
    const periodsPerYear = SECONDS_PER_YEAR / timeDeltaSeconds;

    const apy = Math.pow(growthRate, periodsPerYear) - 1;
    return Math.max(0, Math.min(apy, 100));
}

/**
 * Calculate Real APY from an array of balance snapshots.
 * 
 * Aries Markets accrues interest by increasing the LP→underlying exchange rate,
 * while the LP token count stays constant. So we compute APY from exchange rate 
 * growth, not balance growth.
 * 
 * Uses first-to-last snapshot for maximum time spread (numerically stable).
 * For short time spans (< 5 min), uses linear extrapolation instead of compound.
 * 
 * @param {Array<{balance: number, exchangeRate: number, timestamp: number}>} snapshots
 * @returns {{ apy: number|null, snapshotCount: number, timeSpanSeconds: number }}
 */
export function calculateRealAPYFromSnapshots(snapshots) {
    if (!snapshots || snapshots.length < 2) {
        return { apy: null, snapshotCount: snapshots ? snapshots.length : 0, timeSpanSeconds: 0 };
    }

    const first = snapshots[0];
    const last = snapshots[snapshots.length - 1];
    const timeSpanSeconds = (last.timestamp - first.timestamp) / 1000;
    const snapshotCount = snapshots.length;

    // Need at least 60 seconds of data
    if (timeSpanSeconds < 60) {
        return { apy: null, snapshotCount, timeSpanSeconds };
    }

    // Prefer exchange rate growth (more precise for Aries)
    let growthRatio;
    if (first.exchangeRate > 0 && last.exchangeRate > 0) {
        growthRatio = last.exchangeRate / first.exchangeRate;
    } else if (first.balance > 0) {
        // Fallback to balance growth
        growthRatio = last.balance / first.balance;
    } else {
        return { apy: null, snapshotCount, timeSpanSeconds };
    }

    // If growth ratio is exactly 1.0 (no change detected), 
    // use the base APY from the protocol instead of showing 0%
    if (growthRatio === 1.0) {
        return { apy: null, snapshotCount, timeSpanSeconds };
    }

    let apy;
    if (timeSpanSeconds < 300) {
        // For very short spans (< 5 min), use simple linear extrapolation
        // to avoid Math.pow instability with tiny growth + huge exponent
        const ratePerSecond = (growthRatio - 1) / timeSpanSeconds;
        apy = ratePerSecond * SECONDS_PER_YEAR;
    } else {
        // For longer spans, use compound formula (more accurate)
        const periodsPerYear = SECONDS_PER_YEAR / timeSpanSeconds;
        apy = Math.pow(growthRatio, periodsPerYear) - 1;
    }

    // Sanity: Aries rates are typically 0.01% – 200%
    if (apy < 0 || apy > 2 || !isFinite(apy) || isNaN(apy)) {
        return { apy: null, snapshotCount, timeSpanSeconds };
    }

    return { apy, snapshotCount, timeSpanSeconds };
}

/**
 * Format APY for display
 */
export function formatAPY(apy) {
    if (apy === null || apy === undefined || isNaN(apy)) return '—';
    const percent = apy * 100;
    if (percent < 0.01 && percent > 0) return '<0.01%';
    if (percent >= 100) return percent.toFixed(1) + '%';
    if (percent >= 10) return percent.toFixed(2) + '%';
    return percent.toFixed(3) + '%';
}

/**
 * Format token amount with proper decimals
 */
export function formatAmount(amount, decimals = 8, displayDecimals = 6) {
    if (amount === null || amount === undefined || isNaN(amount)) return '0';

    const normalized = amount / Math.pow(10, decimals);

    if (normalized === 0) return '0';
    if (normalized < 0.000001) return normalized.toExponential(2);
    if (normalized < 1) return normalized.toFixed(Math.min(displayDecimals, 8));
    if (normalized < 1000) return normalized.toFixed(Math.min(displayDecimals, 4));
    if (normalized < 1000000) return normalized.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return normalized.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

/**
 * Format USD value
 */
export function formatUSD(value) {
    if (value === null || value === undefined || isNaN(value)) return '$0.00';
    if (value < 0.01 && value > 0) return '<$0.01';
    return '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Calculates APY between a specific historical snapshot and the current snapshot.
 * Uses exact timeline timestamps to generate accurate yield/sec, then annualizes.
 * 
 * @param {Array} oldSnapshot - [timestamp, balance]
 * @param {Array} currentSnapshot - [timestamp, balance]
 * @returns {Number|null} - APY (e.g. 0.14 for 14%) or null if invalid
 */
export function calculateHistoricalAPY(oldSnapshot, currentSnapshot) {
    if (!oldSnapshot || !currentSnapshot) return null;
    
    const [oldTime, oldBalance] = oldSnapshot;
    const [currTime, currBalance] = currentSnapshot;
    
    // Must have elapsed time and non-zero old balance
    if (currTime <= oldTime || oldBalance <= 0) return null;
    
    const elapsedSec = (currTime - oldTime) / 1000;
    const deltaBalance = currBalance - oldBalance;
    
    // Ignore negative balance growth (not possible in lending pools naturally, indicates withdraw/deposit)
    // Small neg due to float precision is okay (e.g. -0.000000001)
    if (deltaBalance < -1e-8) return null;
    
    const yieldPerSec = deltaBalance / elapsedSec;
    const apy = (yieldPerSec / oldBalance) * SECONDS_PER_YEAR;
    
    // Sanity limit check: Above 200% (2.0) is likely a deposit/noise artifact
    if (apy > 2.0 || !isFinite(apy) || apy < 0) return null;
    
    return apy;
}

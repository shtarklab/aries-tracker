/**
 * Aptos Blockchain Data Fetching Layer for Aries Markets v2
 * 
 * Strategy:
 * 1. Read user's Profiles resource → discover profile names and sub-accounts
 * 2. Read Profile resource at sub-account → traverse deposited_reserves IterableTable
 * 3. For each deposited coin type, fetch reserve_state via view function
 * 4. Compute APY from the interest rate config in reserve state
 */

const APTOS_NODE = 'https://fullnode.mainnet.aptoslabs.com/v1';
const ARIES_ADDRESS = '0x9770fa9c725cbd97eb50b2be5f7416efdfd1f1554beb0750d4dae4c64e860da3';

// Map of known coin types to human-readable info
const COIN_INFO_MAP = {
    // FA-wrapped coins (Aries v2)
    [`${ARIES_ADDRESS}::fa_to_coin_wrapper::WrappedUSDT`]: {
        symbol: 'USDT', name: 'USDT', decimals: 6, color: '#26A17B', icon: 'usdt'
    },
    // Legacy (Aries v1)
    '0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa::asset::USDT': {
        symbol: 'USDT', name: 'USDT', decimals: 6, color: '#26A17B', icon: 'usdt'
    },
    '0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa::asset::USDC': {
        symbol: 'USDC', name: 'USD Coin', decimals: 6, color: '#2775CA', icon: '💲'
    },
    '0x1::aptos_coin::AptosCoin': {
        symbol: 'APT', name: 'Aptos', decimals: 8, color: '#2ED4A9', icon: '⚡'
    },
    '0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa::asset::WETH': {
        symbol: 'WETH', name: 'Wrapped Ethereum', decimals: 6, color: '#627EEA', icon: '💎'
    },
};

/**
 * Get coin info from type string
 */
export function getCoinInfo(coinType) {
    if (COIN_INFO_MAP[coinType]) {
        return { ...COIN_INFO_MAP[coinType], type: coinType };
    }
    // Try matching by struct name
    const parts = coinType?.split('::') || [];
    const structName = parts[parts.length - 1] || 'UNKNOWN';
    // Remove "Wrapped" prefix for display
    const symbol = structName.replace(/^Wrapped/, '') || structName;
    return { type: coinType, symbol, name: symbol, decimals: 6, color: '#888888', icon: '🪙' };
}

// ==========================================
// Core API Calls
// ==========================================

/**
 * Call an Aptos view function
 */
async function callViewFunction(functionId, typeArgs = [], args = []) {
    const response = await fetch(`${APTOS_NODE}/view`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            function: functionId,
            type_arguments: typeArgs,
            arguments: args,
        }),
    });

    if (!response.ok) {
        const text = await response.text();
        throw new Error(`View ${functionId} failed (${response.status}): ${text}`);
    }

    return response.json();
}

/**
 * Fetch a specific account resource
 */
async function getAccountResource(address, resourceType) {
    const response = await fetch(
        `${APTOS_NODE}/accounts/${address}/resource/${encodeURIComponent(resourceType)}`
    );
    if (!response.ok) return null;
    return response.json();
}

/**
 * Read a table item
 */
async function getTableItem(tableHandle, keyType, valueType, key) {
    const response = await fetch(`${APTOS_NODE}/tables/${tableHandle}/item`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key_type: keyType, value_type: valueType, key }),
    });
    if (!response.ok) return null;
    return response.json();
}

// ==========================================
// Reserve Data
// ==========================================

/**
 * Fetch reserve state for a coin type.
 * Returns the full ReserveDetails struct with interest_rate_config, etc.
 */
async function fetchReserveState(coinType) {
    try {
        const result = await callViewFunction(
            `${ARIES_ADDRESS}::reserve::reserve_state`,
            [coinType],
            []
        );
        return result && result[0] ? result[0] : null;
    } catch (e) {
        console.warn(`Reserve state failed for ${coinType}:`, e.message?.slice(0, 100));
        return null;
    }
}

// ==========================================
// User Profile & Deposits
// ==========================================

/**
 * Check if user is registered on Aries
 */
async function isUserRegistered(walletAddress) {
    try {
        const result = await callViewFunction(
            `${ARIES_ADDRESS}::profile::is_registered`, [], [walletAddress]
        );
        return result && result[0] === true;
    } catch {
        return false;
    }
}

/**
 * Read the Profiles resource to discover profile names and sub-account addresses.
 */
async function getUserProfiles(walletAddress) {
    const resource = await getAccountResource(
        walletAddress,
        `${ARIES_ADDRESS}::profile::Profiles`
    );
    if (!resource?.data) return [];

    const entries = resource.data.profile_signers?.data || [];
    return entries.map(entry => ({
        profileName: entry.key,
        profileAddress: entry.value?.account,
    }));
}

/**
 * Convert hex-encoded bytes to string (for TypeInfo fields)
 */
function hexToString(hex) {
    if (!hex) return '';
    const cleaned = hex.startsWith('0x') ? hex.slice(2) : hex;
    let str = '';
    for (let i = 0; i < cleaned.length; i += 2) {
        str += String.fromCharCode(parseInt(cleaned.substr(i, 2), 16));
    }
    return str;
}

/**
 * Build a fully qualified coin type from a TypeInfo struct
 */
function typeInfoToCoinType(typeInfo) {
    const addr = typeInfo.account_address;
    const module = hexToString(typeInfo.module_name);
    const struct = hexToString(typeInfo.struct_name);
    return `${addr}::${module}::${struct}`;
}

/**
 * Traverse the deposited_reserves IterableTable to find all deposits.
 * This is the most reliable method — reads directly from on-chain state.
 */
async function readDepositsFromProfile(profileAddress) {
    const profileResource = await getAccountResource(
        profileAddress,
        `${ARIES_ADDRESS}::profile::Profile`
    );
    if (!profileResource?.data) return [];

    const depositedReserves = profileResource.data.deposited_reserves;
    if (!depositedReserves) return [];

    const tableHandle = depositedReserves.inner?.inner?.handle;
    const tableLength = Number(depositedReserves.inner?.length || 0);
    const head = depositedReserves.head;

    if (!tableHandle || tableLength === 0 || !head?.vec?.length) {
        return [];
    }

    const deposits = [];
    let currentKey = head.vec[0];
    let iteration = 0;

    while (currentKey && iteration < 30) {
        iteration++;
        try {
            const entry = await getTableItem(
                tableHandle,
                '0x1::type_info::TypeInfo',
                `${ARIES_ADDRESS}::iterable_table::IterableValue<0x1::type_info::TypeInfo, ${ARIES_ADDRESS}::profile::Deposit>`,
                currentKey
            );

            if (!entry) break;

            const collateralAmount = Number(entry.val?.collateral_amount || 0);
            const coinType = typeInfoToCoinType(currentKey);
            const coinInfo = getCoinInfo(coinType);

            console.log(`  Deposit found: ${coinInfo.symbol} = ${collateralAmount} (raw), coinType = ${coinType}`);

            deposits.push({
                coinType,
                symbol: coinInfo.symbol,
                name: coinInfo.name,
                decimals: coinInfo.decimals,
                collateralAmount,
                lpAmount: collateralAmount,
            });

            // Move to next entry in the linked list
            const next = entry.next?.vec;
            currentKey = (next && next.length > 0) ? next[0] : null;
        } catch (e) {
            console.warn('Error reading deposit entry:', e.message);
            break;
        }
    }

    return deposits;
}

// ==========================================
// Main Data Fetching Orchestrator
// ==========================================

/**
 * Fetch all data needed for the dashboard.
 * Returns { reserves, profiles, deposits, source }
 */
export async function fetchAllData(walletAddress) {
    let reserves = {};
    let deposits = [];
    let source = 'unknown';

    try {
        // Step 1: Check if user is registered
        const registered = await isUserRegistered(walletAddress);
        console.log(`[Aries] User registered: ${registered}`);

        if (!registered) {
            source = 'aptos-view-functions';
            console.log('[Aries] User not registered on Aries Markets.');
            return { reserves, profiles: null, source };
        }

        // Step 2: Discover profile names and sub-accounts
        const profiles = await getUserProfiles(walletAddress);
        console.log(`[Aries] Found ${profiles.length} profile(s):`, profiles.map(p => p.profileName));

        if (profiles.length === 0) {
            source = 'aptos-view-functions';
            return { reserves, profiles: null, source };
        }

        // Step 3: Read deposits from each profile sub-account
        for (const { profileName, profileAddress } of profiles) {
            console.log(`[Aries] Reading deposits from profile "${profileName}" at ${profileAddress}...`);
            const profileDeposits = await readDepositsFromProfile(profileAddress);
            deposits.push(...profileDeposits);
        }

        console.log(`[Aries] Total deposits found: ${deposits.length}`);

        // Step 4: Fetch reserve state for each deposited coin type
        if (deposits.length > 0) {
            const uniqueCoinTypes = [...new Set(deposits.map(d => d.coinType))];
            const reserveResults = await Promise.allSettled(
                uniqueCoinTypes.map(ct => fetchReserveState(ct))
            );

            for (let i = 0; i < uniqueCoinTypes.length; i++) {
                const coinType = uniqueCoinTypes[i];
                const result = reserveResults[i];
                if (result.status === 'fulfilled' && result.value) {
                    const coinInfo = getCoinInfo(coinType);
                    reserves[coinType] = {
                        ...result.value,
                        coinType,
                        symbol: coinInfo.symbol,
                        decimals: coinInfo.decimals,
                    };
                }
            }
        }

        source = 'aptos-direct-read';
        console.log(`[Aries] Reserves fetched: ${Object.keys(reserves).length}`);

    } catch (e) {
        console.error('[Aries] Data fetch error:', e);
    }

    // Build profiles structure for dashboard processing
    const profilesOutput = deposits.length > 0
        ? [{
            address: walletAddress,
            deposits: deposits.map(d => ({
                coinType: d.coinType,
                collateral_amount: d.collateralAmount,
                amount: d.collateralAmount,
            })),
        }]
        : null;

    return { reserves, profiles: profilesOutput, source };
}

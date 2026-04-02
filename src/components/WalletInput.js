/**
 * Wallet address input component
 */
import { getState, setState } from '../state.js';

export function createWalletInput(onSubmit) {
    const container = document.createElement('div');
    container.className = 'wallet-input-container';
    container.id = 'wallet-input';

    const state = getState();

    container.innerHTML = `
    <div class="wallet-input-wrapper">
      <input
        type="text"
        class="wallet-input"
        id="wallet-address-input"
        placeholder="Введите адрес кошелька Aptos (0x...)"
        value="${state.walletAddress}"
        spellcheck="false"
        autocomplete="off"
      />
      <button class="wallet-btn" id="wallet-submit-btn">
        <span class="spinner"></span>
        <span class="btn-text">🔍 Отследить</span>
      </button>
    </div>
    <div class="wallet-error" id="wallet-error" style="display:none"></div>
  `;

    const input = container.querySelector('#wallet-address-input');
    const btn = container.querySelector('#wallet-submit-btn');
    const errorEl = container.querySelector('#wallet-error');

    function validateAddress(address) {
        const trimmed = address.trim();
        if (!trimmed) return 'Пожалуйста, введите адрес кошелька';
        if (!trimmed.startsWith('0x')) return 'Адрес должен начинаться с 0x';
        if (trimmed.length < 10) return 'Адрес слишком короткий';
        if (!/^0x[a-fA-F0-9]+$/i.test(trimmed)) return 'Неверный формат адреса';
        return null;
    }

    function showError(msg) {
        errorEl.textContent = msg;
        errorEl.style.display = 'block';
    }

    function hideError() {
        errorEl.style.display = 'none';
    }

    function setLoading(loading) {
        if (loading) {
            btn.classList.add('loading');
            btn.disabled = true;
            input.disabled = true;
        } else {
            btn.classList.remove('loading');
            btn.disabled = false;
            input.disabled = false;
        }
    }

    async function handleSubmit() {
        hideError();
        const address = input.value.trim();
        const validationError = validateAddress(address);

        if (validationError) {
            showError(validationError);
            return;
        }

        setLoading(true);
        setState({ walletAddress: address, error: null });

        try {
            await onSubmit(address);
        } catch (error) {
            showError(error.message || 'Не удалось получить данные');
        } finally {
            setLoading(false);
        }
    }

    btn.addEventListener('click', handleSubmit);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleSubmit();
    });
    input.addEventListener('input', hideError);

    // Public API
    container._setLoading = setLoading;
    container._showError = showError;
    container._hideError = hideError;

    return container;
}

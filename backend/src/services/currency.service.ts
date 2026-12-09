import axios from 'axios';
import Decimal from 'decimal.js';

export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
}

const SUPPORTED_CURRENCIES: CurrencyInfo[] = [
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ' },
];

// Rates relative to 1 INR
const FALLBACK_RATES: Record<string, number> = {
  INR: 1,
  USD: 0.0119,
  EUR: 0.011,
  GBP: 0.0094,
  JPY: 1.82,
  AUD: 0.0185,
  CAD: 0.0168,
  SGD: 0.016,
  AED: 0.0437,
};

class CurrencyService {
  private rates: Record<string, number> = { ...FALLBACK_RATES };
  private lastUpdated = 0;
  private readonly cacheMs = 24 * 60 * 60 * 1000;

  async refreshRates(): Promise<Record<string, number>> {
    try {
      const response = await axios.get<{ rates?: Record<string, number> }>(
        'https://api.exchangerate-api.com/v4/latest/INR',
        { timeout: 3500 }
      );
      if (response.data?.rates) {
        this.rates = { ...FALLBACK_RATES, ...response.data.rates, INR: 1 };
        this.lastUpdated = Date.now();
      }
    } catch {
      this.rates = { ...FALLBACK_RATES };
      this.lastUpdated = Date.now();
    }
    return this.rates;
  }

  async getExchangeRate(fromCurrency: string, toCurrency = 'INR'): Promise<string> {
    const from = fromCurrency.toUpperCase();
    const to = toCurrency.toUpperCase();
    if (from === to) return '1.000000';

    if (Date.now() - this.lastUpdated > this.cacheMs) {
      await this.refreshRates();
    }

    const fromRate = new Decimal(this.rates[from] || FALLBACK_RATES[from] || 1);
    const toRate = new Decimal(this.rates[to] || FALLBACK_RATES[to] || 1);

    if (from === 'INR') {
      return toRate.toFixed(6);
    }
    if (to === 'INR') {
      return new Decimal(1).div(fromRate).toFixed(6);
    }
    return new Decimal(1).div(fromRate).times(toRate).toFixed(6);
  }

  getSupportedCurrencies(): CurrencyInfo[] {
    return SUPPORTED_CURRENCIES;
  }
}

export const currencyService = new CurrencyService();

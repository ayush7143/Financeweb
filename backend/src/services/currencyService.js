const axios = require('axios');

class CurrencyService {
    constructor() {
        this.exchangeRates = {};
        this.lastUpdated = null;
        this.cacheTimeout = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
    }

    async fetchExchangeRates() {
        try {
            // Using a free exchange rate API (you can replace with your preferred API)
            const response = await axios.get('https://api.exchangerate-api.com/v4/latest/INR');
            this.exchangeRates = response.data.rates;
            this.lastUpdated = new Date();
            console.log('Exchange rates updated successfully');
            return this.exchangeRates;
        } catch (error) {
            console.error('Error fetching exchange rates:', error);
            // Fallback rates if API fails
            return this.getFallbackRates();
        }
    }

    getFallbackRates() {
        return {
            'USD': 0.012,
            'EUR': 0.011,
            'GBP': 0.0095,
            'JPY': 1.85,
            'AUD': 0.019,
            'CAD': 0.017,
            'SGD': 0.016,
            'CNY': 0.087,
            'INR': 1
        };
    }

    async getExchangeRate(fromCurrency, toCurrency = 'INR') {
        // Check if we need to update rates
        if (!this.lastUpdated || (Date.now() - this.lastUpdated.getTime()) > this.cacheTimeout) {
            await this.fetchExchangeRates();
        }

        if (fromCurrency === toCurrency) {
            return 1;
        }

        if (fromCurrency === 'INR') {
            return this.exchangeRates[toCurrency] || 1;
        }

        if (toCurrency === 'INR') {
            return 1 / (this.exchangeRates[fromCurrency] || 1);
        }

        // Convert through INR if neither currency is INR
        const fromToINR = 1 / (this.exchangeRates[fromCurrency] || 1);
        const INRToTarget = this.exchangeRates[toCurrency] || 1;
        return fromToINR * INRToTarget;
    }

    async convertToINR(amount, fromCurrency) {
        if (fromCurrency === 'INR') {
            return amount;
        }

        const rate = await this.getExchangeRate(fromCurrency, 'INR');
        return amount * rate;
    }

    async convertFromINR(amount, toCurrency) {
        if (toCurrency === 'INR') {
            return amount;
        }

        const rate = await this.getExchangeRate('INR', toCurrency);
        return amount * rate;
    }

    getSupportedCurrencies() {
        return [
            { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
            { code: 'USD', name: 'US Dollar', symbol: '$' },
            { code: 'EUR', name: 'Euro', symbol: '€' },
            { code: 'GBP', name: 'British Pound', symbol: '£' },
            { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
            { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
            { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
            { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
            { code: 'CNY', name: 'Chinese Yuan', symbol: '¥' }
        ];
    }

    formatCurrency(amount, currency) {
        const currencies = this.getSupportedCurrencies();
        const currencyInfo = currencies.find(c => c.code === currency);
        const symbol = currencyInfo ? currencyInfo.symbol : currency;
        
        return `${symbol} ${amount.toLocaleString('en-IN', { 
            minimumFractionDigits: 2, 
            maximumFractionDigits: 2 
        })}`;
    }
}

module.exports = new CurrencyService();
const Income = require('../models/Income');
const currencyService = require('../services/currencyService');

const incomeController = {
    // Create income with currency conversion
    async createIncome(req, res) {
        try {
            const { originalCurrency = 'INR', originalAmountReceived, ...otherData } = req.body;
            
            let amountReceived, exchangeRate;
            
            if (originalCurrency === 'INR') {
                // No conversion needed
                amountReceived = originalAmountReceived;
                exchangeRate = 1;
            } else {
                // Convert to INR
                exchangeRate = await currencyService.getExchangeRate(originalCurrency, 'INR');
                amountReceived = originalAmountReceived * exchangeRate;
            }

            const income = new Income({
                ...otherData,
                originalCurrency,
                originalAmountReceived,
                amountReceived,
                exchangeRate
            });

            const savedIncome = await income.save();
            res.status(201).json(savedIncome);
        } catch (error) {
            console.error('Error creating income:', error);
            res.status(400).json({ message: error.message });
        }
    },

    // Get all income records
    async getAllIncome(req, res) {
        try {
            const incomes = await Income.find().sort({ createdAt: -1 });
            res.json(incomes);
        } catch (error) {
            console.error('Error fetching income records:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Get income by ID
    async getIncomeById(req, res) {
        try {
            const income = await Income.findById(req.params.id);
            if (!income) {
                return res.status(404).json({ message: 'Income record not found' });
            }
            res.json(income);
        } catch (error) {
            console.error('Error fetching income record:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Update income
    async updateIncome(req, res) {
        try {
            const { originalCurrency, originalAmountReceived, ...otherData } = req.body;
            
            let updateData = { ...otherData };

            // If currency fields are being updated, recalculate INR amounts
            if (originalCurrency !== undefined || originalAmountReceived !== undefined) {
                const currency = originalCurrency || 'INR';
                const amount = originalAmountReceived;

                if (currency === 'INR') {
                    updateData = {
                        ...updateData,
                        originalCurrency: currency,
                        originalAmountReceived: amount,
                        amountReceived: amount,
                        exchangeRate: 1
                    };
                } else {
                    const exchangeRate = await currencyService.getExchangeRate(currency, 'INR');
                    updateData = {
                        ...updateData,
                        originalCurrency: currency,
                        originalAmountReceived: amount,
                        amountReceived: amount * exchangeRate,
                        exchangeRate
                    };
                }
            }

            const income = await Income.findByIdAndUpdate(
                req.params.id,
                updateData,
                { new: true, runValidators: true }
            );

            if (!income) {
                return res.status(404).json({ message: 'Income record not found' });
            }

            res.json(income);
        } catch (error) {
            console.error('Error updating income:', error);
            res.status(400).json({ message: error.message });
        }
    },

    // Delete income
    async deleteIncome(req, res) {
        try {
            const income = await Income.findByIdAndDelete(req.params.id);
            if (!income) {
                return res.status(404).json({ message: 'Income record not found' });
            }
            res.json({ message: 'Income record deleted successfully' });
        } catch (error) {
            console.error('Error deleting income:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Get income summary by currency
    async getIncomeSummaryByCurrency(req, res) {
        try {
            const summary = await Income.aggregate([
                {
                    $group: {
                        _id: '$originalCurrency',
                        count: { $sum: 1 },
                        totalOriginalAmount: { $sum: '$originalAmountReceived' },
                        totalINRAmount: { $sum: '$amountReceived' }
                    }
                }
            ]);
            res.json(summary);
        } catch (error) {
            console.error('Error generating income summary:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Get supported currencies
    async getSupportedCurrencies(req, res) {
        try {
            const currencies = currencyService.getSupportedCurrencies();
            res.json(currencies);
        } catch (error) {
            console.error('Error fetching currencies:', error);
            res.status(500).json({ message: error.message });
        }
    }
};

module.exports = incomeController;
const VendorPayment = require('../models/VendorPayment');
const currencyService = require('../services/currencyService');

const vendorPaymentController = {
    // Create vendor payment with currency conversion
    async createVendorPayment(req, res) {
        try {
            const { originalCurrency = 'INR', originalAmountInclGST, originalAmountExclGST, originalIGST = 0, originalCGST = 0, ...otherData } = req.body;
            
            let amountInclGST, amountExclGST, IGST, CGST, exchangeRate;
            
            if (originalCurrency === 'INR') {
                // No conversion needed
                amountInclGST = originalAmountInclGST;
                amountExclGST = originalAmountExclGST;
                IGST = originalIGST;
                CGST = originalCGST;
                exchangeRate = 1;
            } else {
                // Convert to INR
                exchangeRate = await currencyService.getExchangeRate(originalCurrency, 'INR');
                amountInclGST = originalAmountInclGST * exchangeRate;
                amountExclGST = originalAmountExclGST * exchangeRate;
                IGST = originalIGST * exchangeRate;
                CGST = originalCGST * exchangeRate;
            }

            const vendorPayment = new VendorPayment({
                ...otherData,
                originalCurrency,
                originalAmountInclGST,
                originalAmountExclGST,
                originalIGST,
                originalCGST,
                amountInclGST,
                amountExclGST,
                IGST,
                CGST,
                exchangeRate
            });

            const savedPayment = await vendorPayment.save();
            res.status(201).json(savedPayment);
        } catch (error) {
            console.error('Error creating vendor payment:', error);
            res.status(400).json({ message: error.message });
        }
    },

    // Get all vendor payments
    async getAllVendorPayments(req, res) {
        try {
            const payments = await VendorPayment.find().sort({ createdAt: -1 });
            res.json(payments);
        } catch (error) {
            console.error('Error fetching vendor payments:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Get vendor payment by ID
    async getVendorPaymentById(req, res) {
        try {
            const payment = await VendorPayment.findById(req.params.id);
            if (!payment) {
                return res.status(404).json({ message: 'Vendor payment not found' });
            }
            res.json(payment);
        } catch (error) {
            console.error('Error fetching vendor payment:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Update vendor payment
    async updateVendorPayment(req, res) {
        try {
            const { originalCurrency, originalAmountInclGST, originalAmountExclGST, originalIGST = 0, originalCGST = 0, ...otherData } = req.body;
            
            let updateData = { ...otherData };

            // If currency fields are being updated, recalculate INR amounts
            if (originalCurrency !== undefined || originalAmountInclGST !== undefined) {
                const currency = originalCurrency || 'INR';
                const amountIncl = originalAmountInclGST;
                const amountExcl = originalAmountExclGST;
                const igst = originalIGST;
                const cgst = originalCGST;

                if (currency === 'INR') {
                    updateData = {
                        ...updateData,
                        originalCurrency: currency,
                        originalAmountInclGST: amountIncl,
                        originalAmountExclGST: amountExcl,
                        originalIGST: igst,
                        originalCGST: cgst,
                        amountInclGST: amountIncl,
                        amountExclGST: amountExcl,
                        IGST: igst,
                        CGST: cgst,
                        exchangeRate: 1
                    };
                } else {
                    const exchangeRate = await currencyService.getExchangeRate(currency, 'INR');
                    updateData = {
                        ...updateData,
                        originalCurrency: currency,
                        originalAmountInclGST: amountIncl,
                        originalAmountExclGST: amountExcl,
                        originalIGST: igst,
                        originalCGST: cgst,
                        amountInclGST: amountIncl * exchangeRate,
                        amountExclGST: amountExcl * exchangeRate,
                        IGST: igst * exchangeRate,
                        CGST: cgst * exchangeRate,
                        exchangeRate
                    };
                }
            }

            const payment = await VendorPayment.findByIdAndUpdate(
                req.params.id,
                updateData,
                { new: true, runValidators: true }
            );

            if (!payment) {
                return res.status(404).json({ message: 'Vendor payment not found' });
            }

            res.json(payment);
        } catch (error) {
            console.error('Error updating vendor payment:', error);
            res.status(400).json({ message: error.message });
        }
    },

    // Delete vendor payment
    async deleteVendorPayment(req, res) {
        try {
            const payment = await VendorPayment.findByIdAndDelete(req.params.id);
            if (!payment) {
                return res.status(404).json({ message: 'Vendor payment not found' });
            }
            res.json({ message: 'Vendor payment deleted successfully' });
        } catch (error) {
            console.error('Error deleting vendor payment:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Get expense types for vendor payments
    async getExpenseTypes(req, res) {
        try {
            const expenseTypes = [
                'Office Supplies',
                'Marketing',
                'Travel',
                'Utilities',
                'Rent',
                'Equipment',
                'Software/Licenses',
                'Professional Services',
                'Insurance',
                'Maintenance',
                'Other'
            ];
            res.json(expenseTypes);
        } catch (error) {
            console.error('Error fetching expense types:', error);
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

module.exports = vendorPaymentController;
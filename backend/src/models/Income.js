const mongoose = require('mongoose');

const incomeSchema = new mongoose.Schema({
    date: { type: Date, required: true },
    source: { type: String, required: true },
    category: { type: String, required: true },
    // Original currency fields
    originalCurrency: { type: String, default: 'INR' },
    originalAmountReceived: { type: Number, required: true },
    // INR equivalent amount
    amountReceived: { type: Number, required: true },
    // Exchange rate used for conversion
    exchangeRate: { type: Number, default: 1 },
    paymentMethod: { type: String, required: true },
    remarks: { type: String }
}, { timestamps: true });

module.exports = mongoose.model('Income', incomeSchema);

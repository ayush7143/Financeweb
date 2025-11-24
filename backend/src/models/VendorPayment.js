const mongoose = require('mongoose');

const vendorPaymentSchema = new mongoose.Schema({
    invoiceDate: { type: Date, required: true },
    vendorName: { type: String, required: true },
    gstNumber: { type: String },
    // Original currency fields
    originalCurrency: { type: String, default: 'INR' },
    originalAmountInclGST: { type: Number, required: true },
    originalAmountExclGST: { type: Number, required: true },
    originalIGST: { type: Number, default: 0 },
    originalCGST: { type: Number, default: 0 },
    // INR equivalent amounts
    amountInclGST: { type: Number, required: true },
    amountExclGST: { type: Number, required: true },
    IGST: { type: Number, default: 0 },
    CGST: { type: Number, default: 0 },
    // Exchange rate used for conversion
    exchangeRate: { type: Number, default: 1 },
    // Expense type
    expenseType: { 
        type: String, 
        required: true,
        enum: ['Office Supplies', 'Marketing', 'Travel', 'Utilities', 'Rent', 'Equipment', 'Software/Licenses', 'Professional Services', 'Insurance', 'Maintenance', 'Other']
    },
    remarks: { type: String },
    invoiceNumber: { type: String, required: true },
    status: { 
        type: String, 
        enum: ['Pending', 'Paid', 'Cancelled'], 
        default: 'Pending' 
    }
}, { timestamps: true });

module.exports = mongoose.model('VendorPayment', vendorPaymentSchema);

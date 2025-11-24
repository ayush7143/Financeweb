const mongoose = require('mongoose');

const employeeExpenseSchema = new mongoose.Schema({
    date: { type: Date, required: true },
    employeeName: { type: String, required: true },
    amountPaid: { type: Number, required: true },
    remarks: { type: String },
    expenseType: { type: String, required: true },
    status: { 
        type: String, 
        enum: ['Pending', 'Approved', 'Rejected'], 
        default: 'Pending' 
    },
    paymentStatus: {
        type: String,
        enum: ['Not Paid', 'Partially Paid', 'Fully Paid'],
        default: 'Not Paid'
    },
    paidAmount: { type: Number, default: 0 },
    paymentDate: { type: Date },
    paymentMethod: { type: String }
}, { timestamps: true });

module.exports = mongoose.model('EmployeeExpense', employeeExpenseSchema);

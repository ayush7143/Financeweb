const EmployeeExpense = require('../models/EmployeeExpense');

const employeeExpenseController = {
    // Create employee expense
    async createEmployeeExpense(req, res) {
        try {
            const employeeExpense = new EmployeeExpense(req.body);
            const savedExpense = await employeeExpense.save();
            res.status(201).json(savedExpense);
        } catch (error) {
            console.error('Error creating employee expense:', error);
            res.status(400).json({ message: error.message });
        }
    },

    // Get all employee expenses
    async getAllEmployeeExpenses(req, res) {
        try {
            const expenses = await EmployeeExpense.find().sort({ createdAt: -1 });
            res.json(expenses);
        } catch (error) {
            console.error('Error fetching employee expenses:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Get employee expense by ID
    async getEmployeeExpenseById(req, res) {
        try {
            const expense = await EmployeeExpense.findById(req.params.id);
            if (!expense) {
                return res.status(404).json({ message: 'Employee expense not found' });
            }
            res.json(expense);
        } catch (error) {
            console.error('Error fetching employee expense:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Update employee expense
    async updateEmployeeExpense(req, res) {
        try {
            const expense = await EmployeeExpense.findByIdAndUpdate(
                req.params.id,
                req.body,
                { new: true, runValidators: true }
            );

            if (!expense) {
                return res.status(404).json({ message: 'Employee expense not found' });
            }

            res.json(expense);
        } catch (error) {
            console.error('Error updating employee expense:', error);
            res.status(400).json({ message: error.message });
        }
    },

    // Delete employee expense
    async deleteEmployeeExpense(req, res) {
        try {
            const expense = await EmployeeExpense.findByIdAndDelete(req.params.id);
            if (!expense) {
                return res.status(404).json({ message: 'Employee expense not found' });
            }
            res.json({ message: 'Employee expense deleted successfully' });
        } catch (error) {
            console.error('Error deleting employee expense:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Update payment status
    async updatePaymentStatus(req, res) {
        try {
            const { paymentStatus, paidAmount, paymentDate, paymentMethod } = req.body;
            
            const expense = await EmployeeExpense.findByIdAndUpdate(
                req.params.id,
                {
                    paymentStatus,
                    paidAmount,
                    paymentDate,
                    paymentMethod
                },
                { new: true, runValidators: true }
            );

            if (!expense) {
                return res.status(404).json({ message: 'Employee expense not found' });
            }

            res.json(expense);
        } catch (error) {
            console.error('Error updating payment status:', error);
            res.status(400).json({ message: error.message });
        }
    },

    // Get payment status options
    async getPaymentStatusOptions(req, res) {
        try {
            const paymentStatusOptions = [
                'Not Paid',
                'Partially Paid',
                'Fully Paid'
            ];
            res.json(paymentStatusOptions);
        } catch (error) {
            console.error('Error fetching payment status options:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Get expenses by employee
    async getExpensesByEmployee(req, res) {
        try {
            const { employeeName } = req.params;
            const expenses = await EmployeeExpense.find({ employeeName }).sort({ createdAt: -1 });
            res.json(expenses);
        } catch (error) {
            console.error('Error fetching expenses by employee:', error);
            res.status(500).json({ message: error.message });
        }
    },

    // Get expense summary by payment status
    async getExpenseSummaryByPaymentStatus(req, res) {
        try {
            const summary = await EmployeeExpense.aggregate([
                {
                    $group: {
                        _id: '$paymentStatus',
                        count: { $sum: 1 },
                        totalAmount: { $sum: '$amountPaid' },
                        totalPaidAmount: { $sum: '$paidAmount' }
                    }
                }
            ]);
            res.json(summary);
        } catch (error) {
            console.error('Error generating expense summary:', error);
            res.status(500).json({ message: error.message });
        }
    }
};

module.exports = employeeExpenseController;
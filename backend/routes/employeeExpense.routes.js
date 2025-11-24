const express = require('express');
const router = express.Router();
const employeeExpenseController = require('../src/controllers/employeeExpenseController');

// Create employee expense
router.post('/', employeeExpenseController.createEmployeeExpense);

// Get all employee expenses
router.get('/', employeeExpenseController.getAllEmployeeExpenses);

// Get payment status options
router.get('/payment-status-options', employeeExpenseController.getPaymentStatusOptions);

// Get expense summary by payment status
router.get('/summary/payment-status', employeeExpenseController.getExpenseSummaryByPaymentStatus);

// Get expenses by employee
router.get('/employee/:employeeName', employeeExpenseController.getExpensesByEmployee);

// Get single employee expense
router.get('/:id', employeeExpenseController.getEmployeeExpenseById);

// Update employee expense
router.put('/:id', employeeExpenseController.updateEmployeeExpense);

// Update payment status
router.patch('/:id/payment-status', employeeExpenseController.updatePaymentStatus);

// Delete employee expense
router.delete('/:id', employeeExpenseController.deleteEmployeeExpense);

module.exports = router;

const express = require('express');
const router = express.Router();
const incomeController = require('../src/controllers/incomeController');

// Create income
router.post('/', incomeController.createIncome);

// Get all incomes
router.get('/', incomeController.getAllIncome);

// Get supported currencies
router.get('/currencies', incomeController.getSupportedCurrencies);

// Get income summary by currency
router.get('/summary/currency', incomeController.getIncomeSummaryByCurrency);

// Get single income
router.get('/:id', incomeController.getIncomeById);

// Update income
router.put('/:id', incomeController.updateIncome);

// Delete income
router.delete('/:id', incomeController.deleteIncome);

module.exports = router;

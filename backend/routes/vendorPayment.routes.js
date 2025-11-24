const express = require('express');
const router = express.Router();
const vendorPaymentController = require('../src/controllers/vendorPaymentController');

// Create vendor payment
router.post('/', vendorPaymentController.createVendorPayment);

// Get all vendor payments
router.get('/', vendorPaymentController.getAllVendorPayments);

// Get expense types
router.get('/expense-types', vendorPaymentController.getExpenseTypes);

// Get supported currencies
router.get('/currencies', vendorPaymentController.getSupportedCurrencies);

// Get single vendor payment
router.get('/:id', vendorPaymentController.getVendorPaymentById);

// Update vendor payment
router.put('/:id', vendorPaymentController.updateVendorPayment);

// Delete vendor payment
router.delete('/:id', vendorPaymentController.deleteVendorPayment);

module.exports = router;

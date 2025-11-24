const express = require('express');
const router = express.Router();
const { getProfitLossReport, exportExpenseData } = require('../controllers/reportController');

router.get('/profit-loss', getProfitLossReport);
router.get('/export-expenses', exportExpenseData);

module.exports = router;

const Income = require('../models/Income');
const EmployeeExpense = require('../models/EmployeeExpense');
const SalaryExpense = require('../models/SalaryExpense');
const VendorPayment = require('../models/VendorPayment');
const currencyService = require('../services/currencyService');

const getProfitLossReport = async (req, res) => {
    try {
        const year = parseInt(req.query.year) || new Date().getFullYear();
        const timeframe = req.query.timeframe || 'monthly';
        
        const startDate = new Date(year, 0, 1);
        const endDate = new Date(year, 11, 31);

        // Get all financial data for the year
        const [incomes, employeeExpenses, salaryExpenses, vendorPayments] = await Promise.all([
            Income.find({
                date: { $gte: startDate, $lte: endDate }
            }),
            EmployeeExpense.find({
                date: { $gte: startDate, $lte: endDate }
            }),
            SalaryExpense.find({
                paymentDate: { $gte: startDate, $lte: endDate }
            }),
            VendorPayment.find({
                paymentDate: { $gte: startDate, $lte: endDate }
            })
        ]);

        // Month names for formatting response
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        
        // Initialize monthly data structure
        const monthlyData = Array.from({ length: 12 }, (_, i) => ({
            month: i + 1,
            name: monthNames[i],
            income: 0,
            expenses: 0,
            profit: 0
        }));

        // Aggregate income
        incomes.forEach(income => {
            const month = new Date(income.date).getMonth();
            monthlyData[month].income += income.amount;
        });

        // Aggregate expenses
        const aggregateExpenses = (items, dateField) => {
            items.forEach(item => {
                const month = new Date(item[dateField]).getMonth();
                monthlyData[month].expenses += item.amount || item.salary;
            });
        };

        aggregateExpenses(employeeExpenses, 'date');
        aggregateExpenses(salaryExpenses, 'paymentDate');
        aggregateExpenses(vendorPayments, 'paymentDate');

        // Calculate profit for each month
        monthlyData.forEach(data => {
            data.profit = data.income - data.expenses;
        });

        // Format data based on timeframe
        let responseData;
        if (timeframe === 'quarterly') {
            // Group by quarters
            responseData = [
                { name: 'Q1', income: 0, expenses: 0, profit: 0 },
                { name: 'Q2', income: 0, expenses: 0, profit: 0 },
                { name: 'Q3', income: 0, expenses: 0, profit: 0 },
                { name: 'Q4', income: 0, expenses: 0, profit: 0 }
            ];
            
            monthlyData.forEach((data, index) => {
                const quarter = Math.floor(index / 3);
                responseData[quarter].income += data.income;
                responseData[quarter].expenses += data.expenses;
                responseData[quarter].profit += data.profit;
            });
        } else {
            // Monthly data (default)
            responseData = monthlyData.map(data => ({
                name: data.name,
                income: data.income,
                expenses: data.expenses,
                profit: data.profit
            }));
        }

        // Send direct array to match frontend expectations
        res.json(responseData);

    } catch (error) {
        console.error('Error generating P&L report:', error);
        res.status(500).json([]);  // Return empty array on error to match frontend expectations
    }
};

const exportExpenseData = async (req, res) => {
    try {
        const { startDate, endDate, format = 'json' } = req.query;
        
        // Set date range - default to current year if not provided
        const start = startDate ? new Date(startDate) : new Date(new Date().getFullYear(), 0, 1);
        const end = endDate ? new Date(endDate) : new Date(new Date().getFullYear(), 11, 31);

        // Fetch all expense data
        const [employeeExpenses, salaryExpenses, vendorPayments] = await Promise.all([
            EmployeeExpense.find({
                date: { $gte: start, $lte: end }
            }).lean(),
            SalaryExpense.find({
                paymentDate: { $gte: start, $lte: end }
            }).lean(),
            VendorPayment.find({
                invoiceDate: { $gte: start, $lte: end }
            }).lean()
        ]);

        // Format the data for export
        const expenseData = {
            summary: {
                totalEmployeeExpenses: employeeExpenses.length,
                totalSalaryExpenses: salaryExpenses.length,
                totalVendorPayments: vendorPayments.length,
                totalEmployeeExpenseAmount: employeeExpenses.reduce((sum, exp) => sum + (exp.amountPaid || 0), 0),
                totalSalaryExpenseAmount: salaryExpenses.reduce((sum, exp) => sum + (exp.amount || exp.salary || 0), 0),
                totalVendorPaymentAmount: vendorPayments.reduce((sum, exp) => sum + (exp.amountInclGST || 0), 0),
                exportDate: new Date().toISOString(),
                dateRange: { start: start.toISOString(), end: end.toISOString() }
            },
            employeeExpenses: employeeExpenses.map(expense => ({
                id: expense._id,
                date: expense.date,
                employeeName: expense.employeeName,
                expenseType: expense.expenseType,
                amountPaid: expense.amountPaid,
                paymentStatus: expense.paymentStatus || 'Not Paid',
                paidAmount: expense.paidAmount || 0,
                paymentDate: expense.paymentDate,
                paymentMethod: expense.paymentMethod,
                status: expense.status,
                remarks: expense.remarks,
                createdAt: expense.createdAt,
                updatedAt: expense.updatedAt
            })),
            salaryExpenses: salaryExpenses.map(expense => ({
                id: expense._id,
                paymentDate: expense.paymentDate || expense.date,
                employeeName: expense.employeeName,
                department: expense.department,
                amount: expense.amount || expense.salary,
                status: expense.status,
                remarks: expense.remarks,
                createdAt: expense.createdAt,
                updatedAt: expense.updatedAt
            })),
            vendorPayments: vendorPayments.map(payment => ({
                id: payment._id,
                invoiceDate: payment.invoiceDate,
                vendorName: payment.vendorName,
                invoiceNumber: payment.invoiceNumber,
                gstNumber: payment.gstNumber,
                expenseType: payment.expenseType,
                originalCurrency: payment.originalCurrency || 'INR',
                originalAmountInclGST: payment.originalAmountInclGST || payment.amountInclGST,
                originalAmountExclGST: payment.originalAmountExclGST || payment.amountExclGST,
                originalIGST: payment.originalIGST || payment.IGST,
                originalCGST: payment.originalCGST || payment.CGST,
                amountInclGST: payment.amountInclGST,
                amountExclGST: payment.amountExclGST,
                IGST: payment.IGST,
                CGST: payment.CGST,
                exchangeRate: payment.exchangeRate || 1,
                status: payment.status,
                remarks: payment.remarks,
                createdAt: payment.createdAt,
                updatedAt: payment.updatedAt
            })),
            categories: {
                employeeExpenseTypes: [...new Set(employeeExpenses.map(e => e.expenseType).filter(Boolean))],
                vendorExpenseTypes: [...new Set(vendorPayments.map(p => p.expenseType).filter(Boolean))],
                currencies: [...new Set(vendorPayments.map(p => p.originalCurrency || 'INR'))],
                paymentStatuses: [...new Set(employeeExpenses.map(e => e.paymentStatus).filter(Boolean))]
            }
        };

        if (format === 'csv') {
            // Convert to CSV format
            const csvData = convertToCSV(expenseData);
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename=expense-data-${new Date().toISOString().split('T')[0]}.csv`);
            res.send(csvData);
        } else {
            // Return JSON format
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Content-Disposition', `attachment; filename=expense-data-${new Date().toISOString().split('T')[0]}.json`);
            res.json(expenseData);
        }

    } catch (error) {
        console.error('Error exporting expense data:', error);
        res.status(500).json({ message: 'Failed to export expense data', error: error.message });
    }
};

const convertToCSV = (data) => {
    const csvRows = [];
    
    // Add headers for each expense type
    csvRows.push('EMPLOYEE EXPENSES');
    csvRows.push('ID,Date,Employee Name,Expense Type,Amount Paid,Payment Status,Paid Amount,Payment Date,Payment Method,Status,Remarks');
    
    data.employeeExpenses.forEach(expense => {
        csvRows.push([
            expense.id,
            expense.date,
            expense.employeeName,
            expense.expenseType,
            expense.amountPaid,
            expense.paymentStatus,
            expense.paidAmount,
            expense.paymentDate || '',
            expense.paymentMethod || '',
            expense.status,
            expense.remarks || ''
        ].join(','));
    });

    csvRows.push('');
    csvRows.push('SALARY EXPENSES');
    csvRows.push('ID,Payment Date,Employee Name,Department,Amount,Status,Remarks');
    
    data.salaryExpenses.forEach(expense => {
        csvRows.push([
            expense.id,
            expense.paymentDate,
            expense.employeeName,
            expense.department,
            expense.amount,
            expense.status,
            expense.remarks || ''
        ].join(','));
    });

    csvRows.push('');
    csvRows.push('VENDOR PAYMENTS');
    csvRows.push('ID,Invoice Date,Vendor Name,Invoice Number,GST Number,Expense Type,Original Currency,Original Amount (Incl GST),Original Amount (Excl GST),INR Amount (Incl GST),INR Amount (Excl GST),Exchange Rate,Status,Remarks');
    
    data.vendorPayments.forEach(payment => {
        csvRows.push([
            payment.id,
            payment.invoiceDate,
            payment.vendorName,
            payment.invoiceNumber,
            payment.gstNumber || '',
            payment.expenseType || '',
            payment.originalCurrency,
            payment.originalAmountInclGST,
            payment.originalAmountExclGST,
            payment.amountInclGST,
            payment.amountExclGST,
            payment.exchangeRate,
            payment.status,
            payment.remarks || ''
        ].join(','));
    });

    return csvRows.join('\n');
};

module.exports = {
    getProfitLossReport,
    exportExpenseData
};

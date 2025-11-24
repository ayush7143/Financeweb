const xlsx = require('xlsx');

class ExcelService {
    parseExcel(buffer, dataType) {
        const workbook = xlsx.read(buffer, { type: 'buffer' });
        const result = {};

        // Parse each sheet
        workbook.SheetNames.forEach(sheetName => {
            const sheet = workbook.Sheets[sheetName];
            const data = xlsx.utils.sheet_to_json(sheet);
            
            // Clean and validate data based on data type
            const cleanData = data.map(row => {
                return this._mapRowToModel(row, dataType);
            }).filter(row => row !== null);

            result[sheetName] = cleanData;
        });

        return result;
    }

    _mapRowToModel(row, dataType) {
        try {
            switch (dataType) {
                case 'employee':
                    return {
                        employeeName: row['Employee Name'] || row['employeeName'],
                        expenseType: row['Category'] || row['Expense Type'] || row['expenseType'],
                        amountPaid: Number(row['Amount Paid'] || row['Amount'] || row['amountPaid'] || 0),
                        date: this._parseExcelDate(row['Date'] || row['date']),
                        status: (row['Status'] || row['status'] || 'Pending'),
                        description: row['Description'] || row['Remarks'] || row['description'] || ''
                    };
                    
                case 'salary':
                    return {
                        employeeName: row['Employee Name'] || row['employeeName'],
                        department: row['Department'] || row['department'] || 'General',
                        basicSalary: Number(row['Basic Salary'] || row['basicSalary'] || 0),
                        allowances: Number(row['Allowances'] || row['allowances'] || 0),
                        deductions: Number(row['Deductions'] || row['deductions'] || 0),
                        amountPaid: Number(row['Net Salary'] || row['netSalary'] || row['amountPaid'] || 0),
                        date: this._parseExcelDate(row['Date'] || row['date']),
                        status: (row['Payment Status'] || row['status'] || 'Pending'),
                        description: row['Description'] || row['Remarks'] || row['description'] || ''
                    };
                    
                case 'vendor':
                    return {
                        vendorName: row['Vendor Name'] || row['vendorName'],
                        gstNumber: row['GST Number'] || row['gstNumber'] || '',
                        invoiceNumber: row['Invoice Number'] || row['invoiceNumber'],
                        invoiceDate: this._parseExcelDate(row['Invoice Date'] || row['invoiceDate'] || row['date']),
                        amountExclGST: Number(row['Amount'] || row['amountExclGST'] || 0),
                        taxAmount: Number(row['Tax Amount'] || row['taxAmount'] || 0),
                        amountInclGST: Number(row['Total Amount'] || row['amountInclGST'] || 0),
                        status: (row['Payment Status'] || row['status'] || 'Pending'),
                        remarks: row['Description'] || row['Remarks'] || row['remarks'] || ''
                    };
                    
                case 'income':
                    return {
                        source: row['Source'] || row['source'],
                        category: row['Category'] || row['category'] || 'General',
                        amountReceived: Number(row['Amount Received'] || row['Amount'] || row['amountReceived'] || 0),
                        date: this._parseExcelDate(row['Date'] || row['date']),
                        paymentMode: row['Payment Mode'] || row['paymentMode'] || 'Bank Transfer',
                        referenceNumber: row['Reference Number'] || row['referenceNumber'] || '',
                        description: row['Description'] || row['Remarks'] || row['description'] || ''
                    };
                    
                default:
                    return null;
            }
        } catch (error) {
            console.error('Error mapping row to model:', error);
            return null;
        }
    }

    _parseExcelDate(dateValue) {
        if (!dateValue) return new Date();

        // Handle Excel serial number dates
        if (typeof dateValue === 'number') {
            // Excel date serial number (days since 1900-01-01)
            const excelEpoch = new Date(1900, 0, 1);
            const days = dateValue - 1; // Excel starts counting from 1
            return new Date(excelEpoch.getTime() + days * 24 * 60 * 60 * 1000);
        }

        // Handle string dates
        if (typeof dateValue === 'string') {
            // Try different date formats
            const formats = [
                'yyyy-mm-dd',
                'mm/dd/yyyy',
                'dd/mm/yyyy',
                'yyyy/mm/dd'
            ];

            for (const format of formats) {
                const date = this._parseDateString(dateValue, format);
                if (date && !isNaN(date.getTime())) {
                    return date;
                }
            }
        }

        // If all parsing attempts fail, return current date
        return new Date();
    }

    _parseDateString(dateStr, format) {
        const parts = dateStr.split(/[-/]/);
        if (parts.length !== 3) return null;

        let year, month, day;

        if (format === 'yyyy-mm-dd') {
            [year, month, day] = parts;
        } else if (format === 'mm/dd/yyyy') {
            [month, day, year] = parts;
        } else if (format === 'dd/mm/yyyy') {
            [day, month, year] = parts;
        } else if (format === 'yyyy/mm/dd') {
            [year, month, day] = parts;
        }

        // Convert to numbers and adjust month (0-based)
        year = parseInt(year);
        month = parseInt(month) - 1;
        day = parseInt(day);

        // Validate date components
        if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
        if (month < 0 || month > 11) return null;
        if (day < 1 || day > 31) return null;

        return new Date(year, month, day);
    }

    validateData(data, dataType) {
        const validators = {
            employee: row => row.employeeName && row.expenseType && row.amountPaid && row.date,
            salary: row => row.employeeName && row.department && row.amountPaid && row.date,
            vendor: row => row.vendorName && row.invoiceNumber && row.amountInclGST && row.invoiceDate,
            income: row => row.source && row.amountReceived && row.date && row.category
        };

        const validator = validators[dataType];
        if (!validator) {
            console.error(`No validator found for data type: ${dataType}`);
            return false;
        }

        return data.every((row, index) => {
            const isValid = validator(row);
            if (!isValid) {
                console.warn(`Row ${index + 1} failed validation:`, row);
            }
            return isValid;
        });
    }
}

module.exports = new ExcelService();

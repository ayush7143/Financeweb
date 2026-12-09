import { addMoney, calculateGstAndTds, subMoney } from '../src/utils/money';

describe('Decimal Money & Tax Engine', () => {
  test('avoids floating-point drift on decimal addition/subtraction', () => {
    const sum = addMoney('0.1', '0.2', '100.33');
    expect(sum.toFixed(2)).toBe('100.63');
    expect(subMoney('100.00', '33.33').toFixed(2)).toBe('66.67');
  });

  test('computes intra-state tax-exclusive GST (CGST + SGST) and TDS accurately', () => {
    const res = calculateGstAndTds({
      amount: 10000,
      gstRatePercent: 18,
      tdsRatePercent: 10,
      supplyType: 'intra_state',
      isTaxInclusive: false,
    });

    expect(res.baseAmount).toBe('10000.00');
    expect(res.cgstAmount).toBe('900.00');
    expect(res.sgstAmount).toBe('900.00');
    expect(res.igstAmount).toBe('0.00');
    expect(res.totalTaxAmount).toBe('1800.00');
    expect(res.grossAmount).toBe('11800.00');
    expect(res.tdsAmount).toBe('1000.00');
    expect(res.netPayableAmount).toBe('10800.00');
  });

  test('splits odd-paise CGST and SGST so their sum equals totalTaxAmount', () => {
    const res = calculateGstAndTds({
      amount: 100.05,
      gstRatePercent: 5,
      supplyType: 'intra_state',
      isTaxInclusive: false,
    });
    // 100.05 * 5% = 5.0025 -> 5.00, odd example: 100.30 * 5% = 5.015 -> 5.02, let's test 100.10 * 5% = 5.005 -> 5.01
    const odd = calculateGstAndTds({
      amount: 100.1,
      gstRatePercent: 5,
      supplyType: 'intra_state',
      isTaxInclusive: false,
    });
    expect(odd.totalTaxAmount).toBe('5.01');
    expect(odd.cgstAmount).toBe('2.51');
    expect(odd.sgstAmount).toBe('2.50');
    expect(addMoney(odd.cgstAmount, odd.sgstAmount).toFixed(2)).toBe(odd.totalTaxAmount);
    void res;
  });

  test('computes inter-state tax-inclusive IGST and FX conversion', () => {
    const res = calculateGstAndTds({
      amount: 1180,
      gstRatePercent: 18,
      tdsRatePercent: 2,
      supplyType: 'inter_state',
      isTaxInclusive: true,
      exchangeRate: 83.5,
    });

    expect(res.baseAmount).toBe('1000.00');
    expect(res.igstAmount).toBe('180.00');
    expect(res.cgstAmount).toBe('0.00');
    expect(res.sgstAmount).toBe('0.00');
    expect(res.tdsAmount).toBe('20.00');
    expect(res.netPayableAmount).toBe('1160.00');
    expect(res.baseCurrencyNetPayable).toBe('96860.00');
  });

  test('handles exempt and zero-rated supplies cleanly', () => {
    const res = calculateGstAndTds({
      amount: 5000,
      gstRatePercent: 18,
      supplyType: 'exempt',
      isTaxInclusive: false,
    });
    expect(res.totalTaxAmount).toBe('0.00');
    expect(res.grossAmount).toBe('5000.00');
  });
});

import Decimal from 'decimal.js';
import mongoose from 'mongoose';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export type MoneyInput = string | number | Decimal | mongoose.Types.Decimal128 | null | undefined;

export function toDecimal(value: MoneyInput): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  if (value instanceof Decimal) {
    return value;
  }
  if (typeof value === 'object' && 'toString' in value) {
    return new Decimal(value.toString());
  }
  return new Decimal(value);
}

export function roundMoney(value: MoneyInput, scale = 2): Decimal {
  return toDecimal(value).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP);
}

export function toDecimal128(value: MoneyInput, scale = 2): mongoose.Types.Decimal128 {
  return mongoose.Types.Decimal128.fromString(roundMoney(value, scale).toFixed(scale));
}

export function decimalToNumber(value: MoneyInput, scale = 2): number {
  return Number(roundMoney(value, scale).toFixed(scale));
}

export function decimalToString(value: MoneyInput, scale = 2): string {
  return roundMoney(value, scale).toFixed(scale);
}

export function addMoney(...values: MoneyInput[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(toDecimal(v)), new Decimal(0));
}

export function subMoney(a: MoneyInput, b: MoneyInput): Decimal {
  return toDecimal(a).minus(toDecimal(b));
}

export function mulMoney(a: MoneyInput, b: MoneyInput): Decimal {
  return toDecimal(a).times(toDecimal(b));
}

export type GstSupplyType = 'intra_state' | 'inter_state' | 'exempt' | 'zero_rated';

export interface TaxCalculationInput {
  amount: MoneyInput;
  gstRatePercent: MoneyInput; // e.g., 0, 5, 12, 18, 28
  tdsRatePercent?: MoneyInput; // e.g., 0, 1, 2, 10
  supplyType: GstSupplyType;
  isTaxInclusive: boolean;
  exchangeRate?: MoneyInput; // default 1
}

export interface TaxCalculationResult {
  baseAmount: string;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  totalTaxAmount: string;
  grossAmount: string;
  tdsRate: string;
  tdsAmount: string;
  netPayableAmount: string;
  exchangeRate: string;
  baseCurrencyBaseAmount: string;
  baseCurrencyTaxAmount: string;
  baseCurrencyGrossAmount: string;
  baseCurrencyTdsAmount: string;
  baseCurrencyNetPayable: string;
}

/**
 * Deterministic Indian GST + TDS calculation using Decimal.js (ROUND_HALF_UP).
 * - intra_state: splits GST equally into CGST + SGST (IGST = 0)
 * - inter_state: applies full GST as IGST (CGST = 0, SGST = 0)
 * - exempt / zero_rated: 0 tax
 * - TDS is calculated on baseAmount (exclusive of GST) per standard Indian tax rules.
 */
export function calculateGstAndTds(input: TaxCalculationInput): TaxCalculationResult {
  const inputAmount = toDecimal(input.amount);
  const gstRate =
    input.supplyType === 'exempt' || input.supplyType === 'zero_rated'
      ? new Decimal(0)
      : toDecimal(input.gstRatePercent);
  const tdsRate = toDecimal(input.tdsRatePercent ?? 0);
  const fx = toDecimal(input.exchangeRate ?? 1);

  if (inputAmount.isNegative()) {
    throw new Error('Amount cannot be negative');
  }
  if (gstRate.isNegative() || gstRate.gt(100)) {
    throw new Error('GST rate must be between 0 and 100');
  }
  if (tdsRate.isNegative() || tdsRate.gt(100)) {
    throw new Error('TDS rate must be between 0 and 100');
  }
  if (fx.lte(0)) {
    throw new Error('Exchange rate must be greater than 0');
  }

  let baseAmount: Decimal;
  let totalTax: Decimal;
  let grossAmount: Decimal;

  if (input.isTaxInclusive) {
    grossAmount = roundMoney(inputAmount, 2);
    const divisor = new Decimal(1).plus(gstRate.div(100));
    baseAmount = roundMoney(grossAmount.div(divisor), 2);
    totalTax = roundMoney(grossAmount.minus(baseAmount), 2);
  } else {
    baseAmount = roundMoney(inputAmount, 2);
    totalTax = roundMoney(baseAmount.times(gstRate).div(100), 2);
    grossAmount = roundMoney(baseAmount.plus(totalTax), 2);
  }

  let cgstRate = new Decimal(0);
  let sgstRate = new Decimal(0);
  let igstRate = new Decimal(0);
  let cgstAmount = new Decimal(0);
  let sgstAmount = new Decimal(0);
  let igstAmount = new Decimal(0);

  if (input.supplyType === 'intra_state' && gstRate.gt(0)) {
    cgstRate = roundMoney(gstRate.div(2), 2);
    sgstRate = roundMoney(gstRate.div(2), 2);
    cgstAmount = roundMoney(totalTax.div(2), 2);
    // Ensure cgst + sgst === totalTax even on odd paise/cents
    sgstAmount = roundMoney(totalTax.minus(cgstAmount), 2);
  } else if (input.supplyType === 'inter_state' && gstRate.gt(0)) {
    igstRate = roundMoney(gstRate, 2);
    igstAmount = totalTax;
  }

  const tdsAmount = roundMoney(baseAmount.times(tdsRate).div(100), 2);
  const netPayableAmount = roundMoney(grossAmount.minus(tdsAmount), 2);

  const baseCurrencyBaseAmount = roundMoney(baseAmount.times(fx), 2);
  const baseCurrencyTaxAmount = roundMoney(totalTax.times(fx), 2);
  const baseCurrencyGrossAmount = roundMoney(grossAmount.times(fx), 2);
  const baseCurrencyTdsAmount = roundMoney(tdsAmount.times(fx), 2);
  const baseCurrencyNetPayable = roundMoney(netPayableAmount.times(fx), 2);

  return {
    baseAmount: baseAmount.toFixed(2),
    cgstRate: cgstRate.toFixed(2),
    sgstRate: sgstRate.toFixed(2),
    igstRate: igstRate.toFixed(2),
    cgstAmount: cgstAmount.toFixed(2),
    sgstAmount: sgstAmount.toFixed(2),
    igstAmount: igstAmount.toFixed(2),
    totalTaxAmount: totalTax.toFixed(2),
    grossAmount: grossAmount.toFixed(2),
    tdsRate: tdsRate.toFixed(2),
    tdsAmount: tdsAmount.toFixed(2),
    netPayableAmount: netPayableAmount.toFixed(2),
    exchangeRate: fx.toFixed(6),
    baseCurrencyBaseAmount: baseCurrencyBaseAmount.toFixed(2),
    baseCurrencyTaxAmount: baseCurrencyTaxAmount.toFixed(2),
    baseCurrencyGrossAmount: baseCurrencyGrossAmount.toFixed(2),
    baseCurrencyTdsAmount: baseCurrencyTdsAmount.toFixed(2),
    baseCurrencyNetPayable: baseCurrencyNetPayable.toFixed(2),
  };
}

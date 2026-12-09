import React from 'react';
import { Building2, Globe, Mail, MapPin, Phone, UserCheck } from 'lucide-react';
import { CompanyOnboardingFields } from '../../types';

interface CompanyOnboardingFieldsProps {
  values: CompanyOnboardingFields;
  onChange: (patch: Partial<CompanyOnboardingFields>) => void;
  idPrefix?: string;
}

const BUSINESS_TYPES = [
  'Private Limited',
  'LLP',
  'Partnership',
  'Sole Proprietorship',
  'Startup / SaaS',
  'Manufacturing / Retail',
  'Consulting / Agency',
  'Other',
];

export const EMPTY_COMPANY_FIELDS: CompanyOnboardingFields = {
  organizationName: '',
  businessEmail: '',
  contactPerson: '',
  phone: '',
  country: 'India',
  businessType: '',
  gstin: '',
  addressLine1: '',
  city: '',
  state: '',
  postalCode: '',
};

export function validateCompanyOnboardingFields(
  values: CompanyOnboardingFields
): string | null {
  if (values.organizationName.trim().length < 2) {
    return 'Company or organization name must be at least 2 characters';
  }
  const bizEmail = (values.businessEmail || '').trim();
  if (bizEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bizEmail)) {
    return 'Please enter a valid business email address';
  }
  return null;
}

export function buildCompanyOnboardingPayload(values: CompanyOnboardingFields) {
  return {
    organizationName: values.organizationName.trim(),
    businessEmail: values.businessEmail?.trim() || undefined,
    contactPerson: values.contactPerson?.trim() || undefined,
    phone: values.phone?.trim() || undefined,
    country: values.country?.trim() || 'India',
    businessType: values.businessType?.trim() || undefined,
    gstin: values.gstin?.trim().toUpperCase() || undefined,
    addressLine1: values.addressLine1?.trim() || undefined,
    city: values.city?.trim() || undefined,
    state: values.state?.trim() || undefined,
    postalCode: values.postalCode?.trim() || undefined,
  };
}

export const CompanyOnboardingFieldsGroup: React.FC<CompanyOnboardingFieldsProps> = ({
  values,
  onChange,
  idPrefix = 'co',
}) => {
  const inputCls =
    'w-full h-10 px-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20';

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
      <div>
        <label htmlFor={`${idPrefix}-org`} className="block text-xs font-medium text-slate-300 mb-1">
          Company / Organization Name <span className="text-rose-400">*</span>
        </label>
        <div className="relative">
          <Building2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id={`${idPrefix}-org`}
            type="text"
            required
            value={values.organizationName}
            onChange={(e) => onChange({ organizationName: e.target.value })}
            placeholder="Acme FinTech Pvt Ltd"
            className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={`${idPrefix}-biz-email`}
            className="block text-xs font-medium text-slate-300 mb-1"
          >
            Business Email
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id={`${idPrefix}-biz-email`}
              type="email"
              value={values.businessEmail || ''}
              onChange={(e) => onChange({ businessEmail: e.target.value })}
              placeholder="accounts@company.com"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-contact`}
            className="block text-xs font-medium text-slate-300 mb-1"
          >
            Contact Person
          </label>
          <div className="relative">
            <UserCheck className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id={`${idPrefix}-contact`}
              type="text"
              value={values.contactPerson || ''}
              onChange={(e) => onChange({ contactPerson: e.target.value })}
              placeholder="Primary admin contact"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-phone`} className="block text-xs font-medium text-slate-300 mb-1">
            Phone Number
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id={`${idPrefix}-phone`}
              type="tel"
              value={values.phone || ''}
              onChange={(e) => onChange({ phone: e.target.value })}
              placeholder="+91 98765 43210"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-country`}
            className="block text-xs font-medium text-slate-300 mb-1"
          >
            Country
          </label>
          <div className="relative">
            <Globe className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id={`${idPrefix}-country`}
              type="text"
              value={values.country || ''}
              onChange={(e) => onChange({ country: e.target.value })}
              placeholder="India"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={`${idPrefix}-biz-type`}
            className="block text-xs font-medium text-slate-300 mb-1"
          >
            Business Type
          </label>
          <select
            id={`${idPrefix}-biz-type`}
            value={values.businessType || ''}
            onChange={(e) => onChange({ businessType: e.target.value })}
            className={inputCls}
          >
            <option value="">Select type (optional)</option>
            {BUSINESS_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-gstin`} className="block text-xs font-medium text-slate-300 mb-1">
            GSTIN / Tax ID
          </label>
          <input
            id={`${idPrefix}-gstin`}
            type="text"
            value={values.gstin || ''}
            onChange={(e) => onChange({ gstin: e.target.value.toUpperCase() })}
            placeholder="27AABCU9603R1ZM"
            className={inputCls}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-addr`} className="block text-xs font-medium text-slate-300 mb-1">
            Street Address
          </label>
          <div className="relative">
            <MapPin className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id={`${idPrefix}-addr`}
              type="text"
              value={values.addressLine1 || ''}
              onChange={(e) => onChange({ addressLine1: e.target.value })}
              placeholder="123 MG Road"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-city`} className="block text-xs font-medium text-slate-300 mb-1">
            City
          </label>
          <input
            id={`${idPrefix}-city`}
            type="text"
            value={values.city || ''}
            onChange={(e) => onChange({ city: e.target.value })}
            placeholder="Mumbai"
            className={inputCls}
          />
        </div>
      </div>
    </div>
  );
};

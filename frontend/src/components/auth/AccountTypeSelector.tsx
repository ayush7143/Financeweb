import React from 'react';
import { Building2, User } from 'lucide-react';
import { AccountType } from '../../types';

interface AccountTypeSelectorProps {
  value: AccountType;
  onChange: (next: AccountType) => void;
}

export const AccountTypeSelector: React.FC<AccountTypeSelectorProps> = ({ value, onChange }) => {
  return (
    <div
      role="radiogroup"
      aria-label="Account Type"
      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-5"
    >
      <button
        type="button"
        role="radio"
        aria-checked={value === 'individual'}
        onClick={() => onChange('individual')}
        className={`text-left p-3 rounded-xl border transition-all ${
          value === 'individual'
            ? 'bg-emerald-500/15 border-emerald-500 text-white shadow-sm shadow-emerald-500/10'
            : 'bg-slate-800/60 border-slate-700/80 text-slate-300 hover:border-slate-600'
        }`}
      >
        <div className="flex items-center gap-2 mb-1">
          <User
            className={`w-4 h-4 ${value === 'individual' ? 'text-emerald-400' : 'text-slate-400'}`}
          />
          <span className="text-xs font-bold tracking-wide">Individual</span>
        </div>
        <p className="text-[11px] leading-snug text-slate-400">
          Personal income, expenses, monthly budgets &amp; savings.
        </p>
      </button>

      <button
        type="button"
        role="radio"
        aria-checked={value === 'business'}
        onClick={() => onChange('business')}
        className={`text-left p-3 rounded-xl border transition-all ${
          value === 'business'
            ? 'bg-emerald-500/15 border-emerald-500 text-white shadow-sm shadow-emerald-500/10'
            : 'bg-slate-800/60 border-slate-700/80 text-slate-300 hover:border-slate-600'
        }`}
      >
        <div className="flex items-center gap-2 mb-1">
          <Building2
            className={`w-4 h-4 ${value === 'business' ? 'text-emerald-400' : 'text-slate-400'}`}
          />
          <span className="text-xs font-bold tracking-wide">Business / Company</span>
        </div>
        <p className="text-[11px] leading-snug text-slate-400">
          Full Finance ERP, teams, payroll, vendors, GST &amp; RBAC.
        </p>
      </button>
    </div>
  );
};

import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Building2, Check, User } from 'lucide-react';
import { AccountType } from '../../types';

interface AccountTypeSelectorProps {
  value: AccountType;
  onChange: (next: AccountType) => void;
  layoutId?: string;
}

const OPTIONS: Array<{
  id: AccountType;
  title: string;
  description: string;
  Icon: typeof User;
}> = [
  {
    id: 'individual',
    title: 'Individual',
    description: 'Personal income, expenses, monthly budgets & savings.',
    Icon: User,
  },
  {
    id: 'business',
    title: 'Business / Company',
    description: 'Full Finance ERP, teams, payroll, vendors, GST & RBAC.',
    Icon: Building2,
  },
];

export const AccountTypeSelector: React.FC<AccountTypeSelectorProps> = ({
  value,
  onChange,
  layoutId = 'account-type-active-pill',
}) => {
  const reduced = useReducedMotion();

  return (
    <div
      role="radiogroup"
      aria-label="Account Type"
      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-5"
    >
      {OPTIONS.map(({ id, title, description, Icon }) => {
        const selected = value === id;
        return (
          <motion.button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            whileHover={reduced ? undefined : { y: -1 }}
            whileTap={reduced ? undefined : { scale: 0.985 }}
            onClick={() => onChange(id)}
            className={`relative overflow-hidden text-left p-3 rounded-xl border transition-colors ${
              selected
                ? 'border-emerald-500/80 text-white'
                : 'bg-slate-800/60 border-slate-700/80 text-slate-300 hover:border-slate-600'
            }`}
          >
            {selected && (
              <motion.span
                layoutId={layoutId}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 420, damping: 32 }
                }
                className="pointer-events-none absolute inset-0 rounded-xl bg-emerald-500/15 shadow-sm shadow-emerald-500/10"
              />
            )}
            <div className="relative z-10 flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2">
                <motion.span
                  animate={reduced ? undefined : { scale: selected ? 1.08 : 1 }}
                  transition={{ duration: 0.16 }}
                  className="inline-flex items-center justify-center"
                >
                  <Icon
                    className={`w-4 h-4 transition-colors ${
                      selected ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                </motion.span>
                <span className="text-xs font-bold tracking-wide">{title}</span>
              </div>
              <motion.span
                initial={false}
                animate={
                  reduced
                    ? undefined
                    : {
                        scale: selected ? 1 : 0.75,
                        opacity: selected ? 1 : 0,
                      }
                }
                transition={{ duration: 0.16 }}
                className="w-4 h-4 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </motion.span>
            </div>
            <p className="relative z-10 text-[11px] leading-snug text-slate-400">
              {description}
            </p>
          </motion.button>
        );
      })}
    </div>
  );
};

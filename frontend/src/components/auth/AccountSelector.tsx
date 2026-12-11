import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown, Trash2, UserPlus, Users } from 'lucide-react';
import { RememberedAccount } from '../../utils/rememberedAccounts';
import { UserAvatar } from '../ui/UserAvatar';
import { EASE_OUT } from '../motion/MotionPrimitives';

interface AccountSelectorProps {
  accounts: RememberedAccount[];
  selectedEmail: string;
  enabled: boolean;
  onSelectAccount: (account: RememberedAccount) => void;
  onUseAnotherAccount: () => void;
  onRemoveAccount: (email: string) => void;
  onToggleEnabled: (enabled: boolean) => void;
}

export const AccountSelector: React.FC<AccountSelectorProps> = ({
  accounts,
  selectedEmail,
  enabled,
  onSelectAccount,
  onUseAnotherAccount,
  onRemoveAccount,
  onToggleEnabled,
}) => {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const normalizedSelected = selectedEmail.trim().toLowerCase();
  const activeAccount = accounts.find((a) => a.email === normalizedSelected) || null;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  // Reset highlighted row whenever list opens or changes
  useEffect(() => {
    if (!open) return;
    const idx = accounts.findIndex((a) => a.email === normalizedSelected);
    setHighlightedIndex(idx >= 0 ? idx : 0);
  }, [open, accounts, normalizedSelected]);

  if (!enabled) {
    return (
      <div className="mb-4 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-800/45 border border-slate-800 text-[11px] text-slate-400">
        <span>Saved accounts are disabled on this device.</span>
        <button
          type="button"
          onClick={() => onToggleEnabled(true)}
          className="font-semibold text-emerald-400 hover:text-emerald-300 transition-colors shrink-0"
        >
          Enable
        </button>
      </div>
    );
  }

  if (accounts.length === 0) {
    return null;
  }

  const totalOptions = accounts.length + 1; // accounts + "Use another account"

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % totalOptions);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + totalOptions) % totalOptions);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHighlightedIndex(totalOptions - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (highlightedIndex < accounts.length) {
        onSelectAccount(accounts[highlightedIndex]);
      } else {
        onUseAnotherAccount();
      }
      setOpen(false);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative mb-4">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-emerald-400" />
          Account Selector
        </span>
        {activeAccount && (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onUseAnotherAccount();
            }}
            className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            Use another account
          </button>
        )}
      </div>

      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={activeAccount ? `Choose Account (${activeAccount.email})` : 'Choose Account'}
        onClick={() => setOpen((s) => !s)}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-left transition-all ${
          open
            ? 'bg-slate-800 border-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.14)]'
            : activeAccount
              ? 'bg-slate-800/80 border-emerald-500/45 hover:border-emerald-400/70'
              : 'bg-slate-800/75 border-slate-700 hover:border-slate-500'
        }`}
      >
        {activeAccount ? (
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <UserAvatar
              name={activeAccount.name || activeAccount.email}
              src={activeAccount.profileImageUrl}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-semibold text-white truncate">
                  {activeAccount.name || activeAccount.email}
                </p>
                {activeAccount.accountType && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide shrink-0 ${
                      activeAccount.accountType === 'individual'
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                    }`}
                  >
                    {activeAccount.accountType === 'individual' ? 'Personal' : 'Business'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate">{activeAccount.email}</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-sky-500/20 to-emerald-500/20 border border-emerald-500/35 text-emerald-300 flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-100">Choose Account</p>
              <p className="text-[11px] text-slate-400 truncate">
                {accounts.length} saved {accounts.length === 1 ? 'account' : 'accounts'} on this device
              </p>
            </div>
          </div>
        )}

        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-emerald-400' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={listId}
            role="listbox"
            aria-label="Recently used accounts"
            aria-activedescendant={`fincore-acc-opt-${highlightedIndex}`}
            initial={reduced ? false : { opacity: 0, y: -6, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -4, scale: 0.99 }}
            transition={{ duration: reduced ? 0 : 0.17, ease: EASE_OUT }}
            className="absolute left-0 right-0 mt-1.5 rounded-xl bg-slate-900/98 backdrop-blur-md border border-slate-700/90 shadow-2xl z-40 overflow-hidden divide-y divide-slate-800"
          >
            <div className="px-3 py-2 flex items-center justify-between gap-2 bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/30">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Recently used accounts
              </span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onToggleEnabled(false);
                }}
                className="text-[11px] font-medium text-slate-400 hover:text-rose-300 transition-colors"
              >
                Disable account memory
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto p-1.5 space-y-1">
              {accounts.map((acc, index) => {
                const isSelected = acc.email === normalizedSelected;
                const isHighlighted = highlightedIndex === index;
                return (
                  <div
                    key={acc.email}
                    id={`fincore-acc-opt-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    className={`flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 transition-colors ${
                      isSelected
                        ? 'bg-emerald-500/15 border border-emerald-500/40'
                        : isHighlighted
                          ? 'bg-slate-800 border border-slate-700/80'
                          : 'border border-transparent hover:bg-slate-800/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAccount(acc);
                        setOpen(false);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left focus:outline-none"
                    >
                      <UserAvatar
                        name={acc.name || acc.email}
                        src={acc.profileImageUrl}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-semibold text-white truncate">
                            {acc.name || acc.email}
                          </p>
                          {acc.accountType && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide shrink-0 ${
                                acc.accountType === 'individual'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-sky-500/15 text-sky-300'
                              }`}
                            >
                              {acc.accountType === 'individual' ? 'Personal' : 'Business'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">{acc.email}</p>
                      </div>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mr-1" />
                      )}
                    </button>

                    <button
                      type="button"
                      aria-label={`Remove ${acc.email} from saved accounts`}
                      title="Remove from this device"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveAccount(acc.email);
                      }}
                      className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="p-1.5 bg-slate-900/95">
              <button
                id={`fincore-acc-opt-${accounts.length}`}
                type="button"
                onMouseEnter={() => setHighlightedIndex(accounts.length)}
                onClick={() => {
                  onUseAnotherAccount();
                  setOpen(false);
                }}
                className={`w-full px-2.5 py-2 rounded-lg text-left text-xs font-semibold text-emerald-400 flex items-center gap-2 transition-colors ${
                  highlightedIndex === accounts.length
                    ? 'bg-slate-800'
                    : 'hover:bg-slate-800/80'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                Use another account
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

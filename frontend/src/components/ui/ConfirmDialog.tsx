import React from 'react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) => (
  <Modal open={open} onClose={onCancel} title={title} size="sm">
    <p className="text-sm text-slate-600 dark:text-slate-300 mb-6">{message}</p>
    <div className="flex justify-end gap-3">
      <button
        type="button"
        onClick={onCancel}
        className="btn-wave btn-wave-secondary px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
      >
        Cancel
      </button>
      <button
        type="button"
        disabled={loading}
        onClick={onConfirm}
        className={`btn-wave px-4 py-2 text-sm font-medium rounded-lg text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${
          danger ? 'bg-rose-600 btn-wave-danger' : 'bg-emerald-600 btn-wave-primary'
        }`}
      >
        {loading ? 'Processing...' : confirmLabel}
      </button>
    </div>
  </Modal>
);

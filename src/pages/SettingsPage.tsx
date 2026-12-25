import { LogOut } from 'lucide-react';

export function SettingsPage({ onLogout }: { onLogout: () => void }) {
  return (
    <button
      type="button"
      onClick={onLogout}
      className="mx-auto mt-auto flex min-h-12 w-full max-w-md items-center justify-center gap-2 rounded-xl border border-current text-sm font-semibold text-[var(--erp-overdue)] transition-colors hover:bg-[var(--erp-overdue-soft)]"
    >
      <LogOut size={18} aria-hidden="true" />
      Log out
    </button>
  );
}

import { Check, LogOut, Moon, Sun } from 'lucide-react';

interface SettingsPageProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export function SettingsPage({ darkMode, onToggleTheme, onLogout }: SettingsPageProps) {
  return (
    <div className="erp-page-stack mx-auto w-full max-w-md">
      <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
      <section className="erp-card erp-card-pad">
        <fieldset>
          <legend className="mb-4 text-lg font-semibold">Appearance</legend>
          <div className="grid grid-cols-2 gap-3">
            {[{ label: 'Light', icon: Sun, dark: false }, { label: 'Dark', icon: Moon, dark: true }].map(
              ({ label, icon: Icon, dark }) => (
                <label key={label} className="flex min-h-14 cursor-pointer items-center gap-2 rounded-xl border border-(--erp-border) px-3 text-sm font-semibold transition-colors hover:bg-(--erp-surface-secondary) has-checked:border-(--erp-btn-primary) has-checked:bg-(--erp-selected-bg) has-focus-visible:ring-2 has-focus-visible:ring-(--erp-accent)">
                  <input type="radio" name="theme" className="sr-only" checked={darkMode === dark} onChange={onToggleTheme} />
                  <Icon size={18} aria-hidden="true" />
                  {label}
                  {darkMode === dark && <Check className="ml-auto" size={17} aria-hidden="true" />}
                </label>
              ),
            )}
          </div>
        </fieldset>
      </section>
      <button
        type="button"
        onClick={onLogout}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-current text-sm font-semibold text-[var(--erp-text-secondary)] transition-colors hover:bg-[var(--erp-surface-secondary)]"
      >
        <LogOut size={18} aria-hidden="true" />
        Log out
      </button>
    </div>
  );
}

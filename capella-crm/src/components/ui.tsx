import { cn } from "@/lib/utils";

/** Briques d'interface communes — design system Capella CRM. */

export function WorkspaceHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 data-page-title tabIndex={-1} className="font-display text-[1.875rem] font-semibold leading-tight text-navy-900 sm:text-[2.125rem]">{title}</h1>
        {description && <p className="mt-1.5 text-sm leading-6 text-grey-brand">{description}</p>}
      </div>
      {actions}
    </header>
  );
}

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "crm-panel rounded-xl border border-navy-100 bg-white",
        "transition-colors duration-150",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="crm-panel-heading relative flex items-start justify-between gap-4 rounded-t-xl border-b border-navy-100 bg-white px-5 py-4">
      <span className="absolute inset-y-3 left-0 w-[3px] bg-star-500" aria-hidden />
      <div>
        <h2 className="font-display text-base font-semibold text-navy-800">{title}</h2>
        {hint ? <p className="mt-1 text-sm leading-5 text-grey-brand">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" };

export function Button({ variant = "primary", className, ...props }: ButtonProps) {
  const styles = {
    primary: "bg-star-700 text-white hover:bg-star-800 disabled:bg-star-200 disabled:text-white/70",
    secondary: "bg-navy-800 text-white hover:bg-navy-700 disabled:bg-navy-300",
    ghost: "border border-navy-200 bg-white text-navy-700 hover:border-navy-300 hover:bg-sky-capella-50",
  }[variant];

  return (
    <button
      className={cn(
        "crm-button inline-flex h-11 min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold",
        "transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100",
        styles,
        className,
      )}
      {...props}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-navy-700">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-xs leading-5 text-grey-brand">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-lg border border-navy-200 bg-white px-3 text-sm",
        "placeholder:text-navy-500 hover:border-navy-300",
        "focus:border-star-500 focus:outline-none focus:ring-2 focus:ring-star-500/15",
        className,
      )}
      {...props}
    />
  );
}

/** Pastille d'étape, renforcée pour être identifiable instantanément. */
export function StageBadge({ label, color, className }: { label: string; color: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-navy-200 px-2.5 py-1",
        "whitespace-nowrap text-[11px] font-semibold text-navy-800",
        className,
      )}
      style={{ backgroundColor: color }}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-navy-700/70" aria-hidden />
      {label}
    </span>
  );
}

/** Tuile KPI : plus de profondeur, sans surcharger de couleur. */
export function KpiTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="px-5 py-5">
      <div className="text-sm font-medium text-grey-brand">{label}</div>
      <div className="tabular mt-3 font-display text-2xl font-semibold text-navy-900">{value}</div>
      {hint ? <p className="mt-1 text-xs leading-5 text-grey-brand">{hint}</p> : null}
    </Card>
  );
}

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Card used to group fields inside client-panel popups. */
export function FormSection({ icon: Icon, title, subtitle, children }: { icon: LucideIcon; title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-gray-200 shadow-sm">
      <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-gray-100">
        <div className="w-8 h-8 rounded-lg bg-[#8ED26B]/15 text-[#4E9A2E] flex items-center justify-center flex-shrink-0">
          <Icon size={16} />
        </div>
        <div>
          <h3 className="text-sm font-bold text-gray-900">{title}</h3>
          {subtitle && <p className="text-[11px] text-gray-400">{subtitle}</p>}
        </div>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

/** Field label with optional red * and a right-aligned hint. */
export function FieldLabel({ children, required, hint }: { children: ReactNode; required?: boolean; hint?: string }) {
  return (
    <label className="flex items-center gap-1 text-xs font-semibold text-gray-600 mb-1.5">
      {children}
      {required && <span className="text-red-500">*</span>}
      {hint && <span className="ml-auto text-[10px] font-medium text-gray-400">{hint}</span>}
    </label>
  );
}

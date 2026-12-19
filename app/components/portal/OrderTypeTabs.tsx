'use client';

import { Box, Layers, type LucideIcon } from 'lucide-react';

export type OrderType = 'normal' | 'modular';

const OPTIONS: { id: OrderType; label: string; icon: LucideIcon }[] = [
  { id: 'normal', label: 'Normal Orders', icon: Box },
  { id: 'modular', label: 'Modular Orders', icon: Layers },
];

/** Compact segmented switch between Normal and Modular orders (sits in the dashboard header). */
export default function OrderTypeTabs({ value, onChange }: { value: OrderType; onChange: (v: OrderType) => void }) {
  return (
    <div role="tablist" aria-label="Order type" className="inline-flex items-center rounded-xl border border-gray-200 bg-gray-100 p-1">
      {OPTIONS.map(({ id, label, icon: Icon }) => {
        const active = value === id;
        return (
          <button
            key={id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              active ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Icon size={15} className={active ? 'text-[#4E9A2E]' : ''} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

import React from 'react';

/* Round badge with a person's initials — replaces avatar pictures loaded from an outside site */
export default function Initials({ name, size = 40 }: { name?: string; size?: number }) {
  const text = String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full bg-[#a3803f] font-bold text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>{text}</span>
  );
}

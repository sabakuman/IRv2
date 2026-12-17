import React, { useState } from 'react';

/* Small country badge: the flag when it loads, otherwise the first letters of the name */
export default function CountryMark({ name, flag, className = '' }: { name?: string; flag?: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  const size = /(^|\s)h-/.test(className) ? '' : 'h-6 w-[34px]';
  const code = String(name || '?').replace(/^(republic of|kingdom of|state of|the)\s+/i, '').trim().slice(0, 2).toUpperCase();
  if (flag && !broken) {
    return <img src={flag} alt="" onError={() => setBroken(true)} className={`${size} shrink-0 rounded border border-[#dde2e8] object-cover ${className}`} />;
  }
  return <span aria-hidden="true" className={`flex ${size} shrink-0 items-center justify-center rounded bg-[#e9edf2] text-[11px] font-bold text-[#0d2c4f] ${className}`}>{code}</span>;
}

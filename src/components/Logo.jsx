import React, { useId } from 'react';

export function LogoMark({ size = 44, className = '' }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      role="img"
      aria-label="HelpBuddy"
    >
      <defs>
        <linearGradient id={`bg-${id}`} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0b7f76" />
          <stop offset="1" stopColor="#0a4d57" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill={`url(#bg-${id})`} />
      <path
        d="M20.2 29.1l-2.6 2.6a5.1 5.1 0 0 1-7.2-7.2l5.6-5.6a5.1 5.1 0 0 1 7.2 0"
        stroke="#ffffff"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M27.8 18.9l2.6-2.6a5.1 5.1 0 0 1 7.2 7.2l-5.6 5.6a5.1 5.1 0 0 1-7.2 0"
        stroke="#ffffff"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path d="M18.7 29.3 29.3 18.7" stroke="#ffbf47" strokeWidth="3.6" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ compact = false, light = false }) {
  return (
    <div className={`brand ${light ? 'brand-light' : ''}`} aria-label="HelpBuddy home">
      <LogoMark size={compact ? 36 : 42} />
      <span className="brand-word">
        Help<span>Buddy</span>
      </span>
    </div>
  );
}

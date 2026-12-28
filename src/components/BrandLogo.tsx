import React from "react";

interface BrandLogoProps {
  className?: string;
  size?: number;
}

/**
 * Clean geometric starburst-compass logo inspired by modern minimal AI assistants.
 * Uses a calm slate-teal / indigo tone (non-orange).
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ className = "", size = 34 }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="brand-logo-grad" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#2dd4bf" />
        </linearGradient>
      </defs>
      <path
        d="M18 3C18 11.284 24.716 18 33 18C24.716 18 18 24.716 18 33C18 24.716 11.284 18 3 18C11.284 18 18 11.284 18 3Z"
        fill="url(#brand-logo-grad)"
      />
      <circle cx="18" cy="18" r="2.6" fill="var(--canvas, #1f1e1d)" fillOpacity="0.88" />
    </svg>
  );
};

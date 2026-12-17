import React from "react";

interface KovaLogoProps {
  size?: number;
  className?: string;
}

export const KovaLogo: React.FC<KovaLogoProps> = ({ size = 24, className = "" }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Kova"
    >
      <defs>
        <linearGradient id="kovaPlate" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e2027" />
          <stop offset="100%" stopColor="#111216" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#kovaPlate)" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="14.25"
        stroke="rgba(255,255,255,0.10)"
        strokeWidth="1.5"
      />
      {/* Left Precision Pillar */}
      <path d="M18.5 16H25V48H18.5V16Z" fill="#eceef2" />
      {/* Machined K Chevron */}
      <path d="M25 32L40.5 16H48.5L33 32L48.5 48H40.5L25 32Z" fill="#9aa1ae" />
      <path d="M25 32L40.5 16H48.5L33 32H25Z" fill="#eceef2" />
    </svg>
  );
};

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
        <linearGradient id="kovaBg" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#161925" />
          <stop offset="100%" stopColor="#090a0e" />
        </linearGradient>
        <linearGradient id="kovaAccent" x1="30" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#kovaBg)" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="14.25"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1.5"
      />
      {/* Left Precision Pillar */}
      <path d="M18 16H25V48H18V16Z" fill="#f8fafc" />
      {/* Velocity K-Prism Chevron */}
      <path d="M25 31.5L40.5 16H49L33.5 31.5L49 48H40.5L25 31.5Z" fill="#f8fafc" />
      <path d="M33.5 31.5L49 16H44L29.5 30.5L33.5 31.5Z" fill="url(#kovaAccent)" />
    </svg>
  );
};

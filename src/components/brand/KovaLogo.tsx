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
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill="#181920"
        stroke="rgba(255,255,255,0.10)"
        strokeWidth="1.5"
      />
      {/* Left Precision Pillar */}
      <path d="M18.5 16H25.5V48H18.5V16Z" fill="#f1f2f5" />
      {/* Machined K Lower/Back Leg */}
      <path d="M25.5 32L40.5 16H48.5L33.5 32L48.5 48H40.5L25.5 32Z" fill="#b4bac7" />
      {/* Single Signal Accent Diagonal Slash */}
      <path d="M33.5 32L48.5 16H42L27.5 31.4L33.5 32Z" style={{ fill: "var(--accent)" }} />
    </svg>
  );
};

import type { SVGProps } from "react";

export type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function baseProps(size = 16, props: SVGProps<SVGSVGElement>): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    ...props,
  };
}

export function SidebarLeftIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="2.5" y="3.5" width="15" height="13" rx="2.5" />
      <line x1="7" y1="3.5" x2="7" y2="16.5" />
      <line x1="4.2" y1="6.8" x2="5.4" y2="6.8" />
      <line x1="4.2" y1="9.5" x2="5.4" y2="9.5" />
      <line x1="4.2" y1="12.2" x2="5.4" y2="12.2" />
    </svg>
  );
}

export function ChevronLeftIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M12.5 4.5L7 10l5.5 5.5" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M7.5 4.5L13 10l-5.5 5.5" />
    </svg>
  );
}

export function ShieldIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M10 2.5L4 5v4.5c0 4 2.5 7 6 8.2 3.5-1.2 6-4.2 6-8.2V5l-6-2.5z" />
    </svg>
  );
}

export function LockFillIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="5.5" y="9" width="9" height="7" rx="1.8" fill="currentColor" stroke="none" />
      <path d="M7.5 9V6.8a2.5 2.5 0 0 1 5 0V9" />
    </svg>
  );
}

export function ReloadIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M15.5 10a5.5 5.5 0 1 1-1.4-3.7" />
      <path d="M15.5 4v3h-3" />
    </svg>
  );
}

export function XMarkIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
    </svg>
  );
}

export function ReaderIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="3.5" y="3" width="13" height="14" rx="2" strokeOpacity="0.45" />
      <line x1="6" y1="6.5" x2="14" y2="6.5" />
      <line x1="6" y1="9.2" x2="14" y2="9.2" />
      <line x1="6" y1="11.9" x2="14" y2="11.9" />
      <line x1="6" y1="14.6" x2="11.2" y2="14.6" />
    </svg>
  );
}

export function ShareIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M10 12V3.5M10 3.5L7 6.5M10 3.5l3 3" />
      <path d="M5.5 9.5H4.8A1.8 1.8 0 0 0 3 11.3v4.4a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-4.4a1.8 1.8 0 0 0-1.8-1.8h-.7" />
    </svg>
  );
}

export function PlusIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M10 4.5v11M4.5 10h11" />
    </svg>
  );
}

export function TabOverviewIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="3.5" y="5.5" width="9" height="9" rx="2" />
      <path d="M7.5 5.5V5a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 16.5 5v6a1.5 1.5 0 0 1-1.5 1.5h-.5" />
    </svg>
  );
}

export function DownloadsIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v6.5M7.5 10l2.5 2.5 2.5-2.5" />
    </svg>
  );
}

export function BookmarkIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M5.5 3.5h9a1 1 0 0 1 1 1v12.5l-5.5-3.5-5.5 3.5V4.5a1 1 0 0 1 1-1z" />
    </svg>
  );
}

export function GlassesIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="6.2" cy="11" r="3" />
      <circle cx="13.8" cy="11" r="3" />
      <path d="M9.1 10.6a1.4 1.4 0 0 1 1.8 0" />
      <path d="M3.2 10.5L4.5 6a1.5 1.5 0 0 1 1.4-1h.6M16.8 10.5L15.5 6a1.5 1.5 0 0 0-1.4-1h-.6" />
    </svg>
  );
}

export function GearIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="10" cy="10" r="2.6" />
      <path d="M10 3.2v1.6M10 15.2v1.6M3.2 10h1.6M15.2 10h1.6M5.2 5.2l1.1 1.1M13.7 13.7l1.1 1.1M14.8 5.2l-1.1 1.1M6.3 13.7l-1.1 1.1" />
      <circle cx="10" cy="10" r="5.2" strokeDasharray="2.2 1.9" />
    </svg>
  );
}

export function SearchIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="8.8" cy="8.8" r="5" />
      <path d="M12.6 12.6L16.5 16.5" />
    </svg>
  );
}

export function SpeakerWaveIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3.5 8.2v3.6h2.7l3.6 3V5.2l-3.6 3H3.5z" />
      <path d="M12.8 7.5a3.5 3.5 0 0 1 0 5M14.8 5.6a6 6 0 0 1 0 8.8" />
    </svg>
  );
}

export function SpeakerSlashIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3.5 8.2v3.6h2.7l3.6 3V5.2l-3.6 3H3.5z" />
      <path d="M12.5 7.5l4 5M16.5 7.5l-4 5" />
    </svg>
  );
}

export function PinIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M7 3.8h6l-1 4.2 2 2.2v1.3H6v-1.3l2-2.2-1-4.2zM10 11.5v5" />
    </svg>
  );
}

export function FolderIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3 5.5a1.5 1.5 0 0 1 1.5-1.5h3.2l1.6 1.8h6.2A1.5 1.5 0 0 1 17 7.3v7.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5v-9z" />
    </svg>
  );
}

export function ClockIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="10" cy="10" r="6.8" />
      <path d="M10 6.2v4l2.7 1.6" />
    </svg>
  );
}

export function PersonCircleIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="10" cy="10" r="7" />
      <circle cx="10" cy="7.8" r="2.2" />
      <path d="M5.6 15.2a5 5 0 0 1 8.8 0" />
    </svg>
  );
}

export function TrashIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M4.2 5.5h11.6M7.8 5.5V4a1 1 0 0 1 1-1h2.4a1 1 0 0 1 1 1v1.5M6 5.5l.6 10a1.2 1.2 0 0 0 1.2 1.1h4.4a1.2 1.2 0 0 0 1.2-1.1l.6-10" />
    </svg>
  );
}

export function CheckIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M4.5 10.5l3.8 3.8 7.2-8" />
    </svg>
  );
}

export function GlobeIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="10" cy="10" r="6.8" />
      <ellipse cx="10" cy="10" rx="3.1" ry="6.8" />
      <line x1="3.4" y1="10" x2="16.6" y2="10" />
    </svg>
  );
}

export function IncognitoIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3 10.5h14M5.2 10.5l1.3-5.2a1.2 1.2 0 0 1 1.2-.9h4.6a1.2 1.2 0 0 1 1.2.9l1.3 5.2" />
      <circle cx="7.2" cy="13.8" r="1.9" />
      <circle cx="12.8" cy="13.8" r="1.9" />
      <path d="M9.1 13.8h1.8" />
    </svg>
  );
}

export function CopyIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="7" y="7" width="9" height="9" rx="1.8" />
      <path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7" />
    </svg>
  );
}

export function ChevronDownIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M5.5 7.8L10 12.2l4.5-4.4" />
    </svg>
  );
}

export function ChevronRightSmallIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M7.8 5.5L12.2 10l-4.4 4.5" />
    </svg>
  );
}

export function SlidersIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <line x1="4" y1="6" x2="16" y2="6" />
      <line x1="4" y1="10" x2="16" y2="10" />
      <line x1="4" y1="14" x2="16" y2="14" />
      <circle cx="7.5" cy="6" r="1.5" fill="currentColor" />
      <circle cx="12.5" cy="10" r="1.5" fill="currentColor" />
      <circle cx="8.5" cy="14" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function CodeIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M7 6.5L3.5 10 7 13.5M13 6.5l3.5 3.5-3.5 3.5M11 4.5l-2 11" />
    </svg>
  );
}

export function ImageIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="3" y="4" width="14" height="12" rx="2" />
      <circle cx="7" cy="8" r="1.2" fill="currentColor" stroke="none" />
      <path d="M4.5 14.5l3.8-4 2.8 2.8 2-2 2.4 3.2" />
    </svg>
  );
}

export function StarIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M10 3.2l2 4.1 4.5.6-3.2 3.2.8 4.5-4.1-2.2-4.1 2.2.8-4.5-3.2-3.2 4.5-.6 2-4.1z" />
    </svg>
  );
}

export function MoonIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M15.4 12.2A5.8 5.8 0 0 1 7.8 4.6a6.2 6.2 0 1 0 7.6 7.6z" />
    </svg>
  );
}

export function BoltIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M11 2.8L5.2 11h4.6l-1 6.2L14.8 9h-4.6l.8-6.2z" />
    </svg>
  );
}

export function PuzzleIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M7.8 4.2a1.7 1.7 0 0 1 3.4 0H14a1.5 1.5 0 0 1 1.5 1.5v2.8a1.7 1.7 0 0 1 0 3.4v2.6A1.5 1.5 0 0 1 14 16H5.5A1.5 1.5 0 0 1 4 14.5v-2.6a1.7 1.7 0 0 0 0-3.4V5.7A1.5 1.5 0 0 1 5.5 4.2h2.3z" />
    </svg>
  );
}

export function BridgeIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="5" cy="10" r="2.2" />
      <circle cx="15" cy="10" r="2.2" />
      <path d="M7.2 10h5.6" />
      <path d="M9.5 7.2L12.8 10l-3.3 2.8" />
    </svg>
  );
}

export function SparklesIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M11 3l1.1 3.4L15.5 7.5l-3.4 1.1L11 12l-1.1-3.4L6.5 7.5l3.4-1.1L11 3z" />
      <path d="M5.5 12.5l.6 1.9 1.9.6-1.9.6-.6 1.9-.6-1.9-1.9-.6 1.9-.6.6-1.9z" />
    </svg>
  );
}

export function MicIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="7.5" y="2.8" width="5" height="9.2" rx="2.5" />
      <path d="M4.8 9.8a5.2 5.2 0 0 0 10.4 0" />
      <path d="M10 15v2.5" />
      <path d="M7.5 17.5h5" />
    </svg>
  );
}

export function SplitViewIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="2.8" y="4" width="14.4" height="12" rx="2.2" />
      <path d="M10 4v12" />
    </svg>
  );
}

export function EyeSlashIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3 10s2.8-4.5 7-4.5c1.5 0 2.8.5 3.9 1.2" />
      <path d="M17 10s-2.8 4.5-7 4.5c-1.5 0-2.8-.5-3.9-1.2" />
      <circle cx="10" cy="10" r="1.8" />
      <path d="M3.5 16.5l13-13" />
    </svg>
  );
}

export function CommandIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M7 7h6v6H7z" />
      <path d="M7 7V5.2a1.8 1.8 0 1 0-1.8 1.8H7zm6 0h1.8A1.8 1.8 0 1 0 13 5.2V7zm0 6v1.8a1.8 1.8 0 1 0 1.8-1.8H13zm-6 0H5.2A1.8 1.8 0 1 0 7 14.8V13z" />
    </svg>
  );
}

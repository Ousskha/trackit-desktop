interface Props {
  size?: number;
  className?: string;
}

/** Trackit brand mark: a bold "T" with a tracking dot on a violet-to-indigo gradient tile. */
export default function TrackitLogo({ size = 40, className = "" }: Props) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Trackit">
      <defs>
        <linearGradient id="tk-grad" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill="url(#tk-grad)" />
      <path d="M18 21h28M32 21v25" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" />
      <circle cx="47" cy="45" r="4.2" fill="#FDE68A" />
    </svg>
  );
}

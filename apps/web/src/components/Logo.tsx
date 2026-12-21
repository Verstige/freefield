export function FreeFieldLogo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${className ?? ''}`}
      style={{ width: size, height: size }}
    >
      {/* Ambient glow behind the mark */}
      <div
        className="pointer-events-none absolute -inset-1 rounded-xl opacity-55 blur-md"
        style={{
          background:
            'conic-gradient(from 140deg, #c8ff00, #00e5ff, #a855f7, #ff4fd8, #c8ff00)',
        }}
      />
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]"
        aria-label="FreeField Studio logo"
      >
        <defs>
          <linearGradient id="ff-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#12151f" />
            <stop offset="100%" stopColor="#07080d" />
          </linearGradient>
          <linearGradient id="ff-ring" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#c8ff00" />
            <stop offset="50%" stopColor="#00e5ff" />
            <stop offset="100%" stopColor="#b26bff" />
          </linearGradient>
          <linearGradient id="ff-blade-1" x1="8" y1="6" x2="32" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#d8ff3d" />
            <stop offset="100%" stopColor="#00e5ff" />
          </linearGradient>
          <linearGradient id="ff-blade-2" x1="32" y1="8" x2="10" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00e5ff" />
            <stop offset="100%" stopColor="#b26bff" />
          </linearGradient>
          <linearGradient id="ff-core" x1="14" y1="14" x2="26" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#c8ff00" />
          </linearGradient>
        </defs>

        {/* Rounded obsidian badge */}
        <rect x="1" y="1" width="38" height="38" rx="10" fill="url(#ff-bg)" />
        <rect x="1" y="1" width="38" height="38" rx="10" stroke="url(#ff-ring)" strokeWidth="1.5" strokeOpacity="0.85" />

        {/* Dynamic aperture / cinema prism blades forming an abstract F + lens */}
        <path
          d="M11 11.5C11 10.67 11.67 10 12.5 10H28.5L24.5 16H17V19.5H24L20.5 25H17V30L11 26.5V11.5Z"
          fill="url(#ff-blade-1)"
        />
        {/* Sweeping kinetic optical arc */}
        <path
          d="M29.5 13.5C31.2 16.3 31.6 19.9 30.2 23.2C28.7 26.7 25.6 29.2 21.8 29.8"
          stroke="url(#ff-blade-2)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Crisp star-spark core accent */}
        <circle cx="28.5" cy="28" r="2.2" fill="url(#ff-core)" />
      </svg>
    </div>
  );
}

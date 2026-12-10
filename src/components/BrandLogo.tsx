export interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * RozNaam geometric brand emblem ("Modern Bahi-Khata"):
 * Rounded deep emerald square housing a crisp white paper ledger
 * with bound spine, folded page corner notch, and 3 acoustic voice bars.
 */
export function BrandLogo({ size = 36, className = '' }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      {/* Rounded emerald emblem base */}
      <rect width="40" height="40" rx="10" fill="#0F5132" />
      <rect
        x="0.75"
        y="0.75"
        width="38.5"
        height="38.5"
        rx="9.25"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
        strokeWidth="1.5"
      />

      {/* Paper ledger bound spine */}
      <rect
        x="8.5"
        y="9"
        width="3.5"
        height="22"
        rx="1.5"
        fill="#E8F5EE"
        fillOpacity="0.88"
      />

      {/* Crisp white khata page with top-right folded notch */}
      <path
        d="M14 10.5C14 9.67157 14.6716 9 15.5 9H26.25L31.5 14.25V29.5C31.5 30.3284 30.8284 31 30 31H15.5C14.6716 31 14 30.3284 14 29.5V10.5Z"
        fill="#FFFFFF"
      />

      {/* Folded page corner notch */}
      <path
        d="M26.25 9V13C26.25 13.6904 26.8096 14.25 27.5 14.25H31.5L26.25 9Z"
        fill="#CBE5D7"
      />

      {/* 3 minimal acoustic voice bars etched in emerald */}
      <rect x="17.5" y="19" width="2.4" height="6" rx="1.2" fill="#0F5132" />
      <rect x="21.55" y="15.75" width="2.4" height="12.5" rx="1.2" fill="#0F5132" />
      <rect x="25.6" y="18.25" width="2.4" height="7.5" rx="1.2" fill="#0F5132" />
    </svg>
  );
}

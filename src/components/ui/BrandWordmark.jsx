import { useTheme } from '../../context/ThemeContext';

/**
 * Renders the MuviDB wordmark aligned with the active theme, overlaying the
 * festive Santa hat on the top-left emblem arc when Christmas mode is active.
 */
export default function BrandWordmark({
  className = 'h-8 sm:h-9',
  showHat = true,
  forceLightOnDark,
}) {
  const { isChristmas } = useTheme();

  return (
    <span className="relative inline-flex items-center shrink-0 select-none">
      {forceLightOnDark !== undefined ? (
        <img
          src={
            forceLightOnDark
              ? '/images/MuviDB Brand/White Wordmark.svg'
              : '/images/MuviDB Brand/Wordmark.svg'
          }
          alt="MuviDB"
          className={`${className} w-auto object-contain`}
        />
      ) : (
        <>
          <img
            src="/images/MuviDB Brand/Wordmark.svg"
            alt="MuviDB"
            className={`hidden [.light_&]:block ${className} w-auto object-contain`}
          />
          <img
            src="/images/MuviDB Brand/White Wordmark.svg"
            alt="MuviDB"
            className={`block [.light_&]:hidden ${className} w-auto object-contain`}
          />
        </>
      )}

      {showHat && isChristmas && (
        <img
          src="/images/MuviDB Brand/santa-hat.svg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -left-[1.2%] -top-[12%] h-[66%] w-auto max-w-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)] transition-transform duration-300 group-hover:-rotate-3"
        />
      )}
    </span>
  );
}

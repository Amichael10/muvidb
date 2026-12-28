/**
 * Renders the MuviDB wordmark aligned with the active light or dark theme.
 */
export default function BrandWordmark({
  className = 'h-8 sm:h-9',
  forceLightOnDark,
}) {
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
    </span>
  );
}

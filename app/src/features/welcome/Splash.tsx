/** Opening splash, ported from the prototype's Splash (AD-39): logo at 132 px, 1.7 s fade-in. */
export const SPLASH_MS = 1700

export function Splash() {
  return (
    <div className="splash" role="status" aria-label="Stitch Connect">
      <div className="splash-mark">
        <img className="logo-img" src="/brand/stitch-logo.png" alt="Stitch Connect" width={132} height={132} />
      </div>
    </div>
  )
}

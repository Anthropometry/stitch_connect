import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { LanguageSwitch } from './LanguageSwitch'
import { LOGO_LIGHT, SLIDE_MS, SLIDES } from './slides'

/**
 * Welcome photo carousel, ported from the prototype's WelcomeCarousel (AD-39):
 * same markup and classes, 4.5 s per photo, pauses while the app is hidden,
 * all photos preloaded so the cross-fade never shows a blank frame.
 */
export function WelcomeCarousel() {
  const { t } = useI18n()
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    SLIDES.forEach((s) => {
      const img = new Image()
      img.src = s.src
    })
  }, [])

  useEffect(() => {
    if (paused) return
    const timer = setTimeout(() => setIndex((i) => (i + 1) % SLIDES.length), SLIDE_MS)
    return () => clearTimeout(timer)
  }, [index, paused])

  useEffect(() => {
    const onVisibility = () => setPaused(document.visibilityState !== 'visible')
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  const slide = SLIDES[index]
  return (
    <div className="welcome-photo" aria-roledescription="carousel" aria-label={t('carousel.label')}>
      {SLIDES.map((s, i) => (
        <img
          key={s.src}
          src={s.src}
          alt={i === index ? t(s.alt) : ''}
          aria-hidden={i !== index}
          className={'slide' + (i === index ? ' on' : '')}
        />
      ))}
      <div className="welcome-brand">
        <img className="logo-img" src={LOGO_LIGHT} alt={t('app.name')} width={46} height={46} />
      </div>
      <LanguageSwitch />
      <div className="slide-caption" key={index} aria-live="polite">
        <span className="slide-tag">{t(slide.tag)}</span>
        <span className="slide-line">{t(slide.line)}</span>
      </div>
      <div className="slide-dots">
        {SLIDES.map((s, i) => (
          <button
            key={s.src}
            className={i === index ? 'on' : ''}
            onClick={() => setIndex(i)}
            aria-label={t('carousel.showPhoto') + ' ' + (i + 1)}
          />
        ))}
      </div>
    </div>
  )
}

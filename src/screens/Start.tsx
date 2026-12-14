import { ScreenHeader } from '../components/ScreenHeader'
import { haptic } from '../lib/telegram'
import { strings } from '../strings'

interface StartScreenProps {
  /** How many words the first batch holds. */
  count: number
  onStart: () => void
  /** Only passed where Telegram's native BackButton isn't available. */
  onBack?: () => void
}

/** Between the intro and the first lesson: one line about what comes and one button. Back leads Home. */
export function StartScreen({ count, onStart, onBack }: StartScreenProps) {
  const t = strings.start
  return (
    <main className="screen fill start-screen">
      {onBack && <ScreenHeader title={strings.learn.title} onBack={onBack} />}
      <div className="start-body">
        <h1>{t.title}</h1>
        <p>{t.text(count)}</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            haptic('tap')
            onStart()
          }}
        >
          {t.button}
        </button>
      </div>
    </main>
  )
}

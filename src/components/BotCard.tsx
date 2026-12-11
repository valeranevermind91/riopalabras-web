import { strings } from '../strings'

/**
 * The card on Home that tells people about the bot: say a word in Russian, by voice or in text, and it goes into the learning queue. One button opens the bot's chat; the cross closes the card
 * for good (Home writes that). It carries data-hint="bot", which is where the last step of the tour points.
 */
export function BotCard({ onOpen, onClose }: { onOpen: () => void; onClose: () => void }) {
  const t = strings.home.botCard
  return (
    <div className="bot-card" data-hint="bot">
      <span className="bot-card-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="3.5" width="6" height="11" rx="3" />
          <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
        </svg>
      </span>
      <div className="bot-card-body">
        <p className="bot-card-text">{t.text}</p>
        <button type="button" className="bot-card-open" onClick={onOpen}>
          {t.open}
        </button>
      </div>
      <button type="button" className="bot-card-close" aria-label={t.close} onClick={onClose}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
  )
}

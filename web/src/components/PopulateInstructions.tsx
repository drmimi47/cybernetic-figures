import { useRef } from 'react'

/** Automatic Populate (ADR 0096, 0116, 0117): what the user can say about the building and the people in it,
 *  and its Generate, the same button as Manual Populate's, so either way of populating reads as one choice
 *  (an "- OR -" between them, App). Generate reads the brief by fixed word rules (brief.ts): it places the
 *  people named, gives each their type and a pose from the activity words, and App does the placing
 *  (`onGenerate` with the brief, or null when there is none yet). Its heading is set as Manual Populate's
 *  (`options-title`). */
export function PopulateInstructions({
  value,
  onChange,
  onGenerate,
  busy,
}: {
  value: string
  onChange: (v: string) => void
  onGenerate: (brief: string | null) => void
  busy: boolean
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const generate = () => {
    const brief = value.trim()
    if (!brief) input.current?.focus()
    onGenerate(brief || null)
  }
  return (
    <section className="populate-instructions">
      <h3 className="options-title" id="populate-instructions">
        Automatic Populate
      </h3>
      <p className="option-help">
        Describe the building and the people in it: who comes, how many and what they are doing.
      </p>
      <textarea
        ref={input}
        aria-labelledby="populate-instructions"
        className="instructions-input"
        rows={4}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. A small dental clinic in Zurich on a weekday morning: two staff talking, three to five patients waiting, one of them using a wheelchair."
      />
      <div className="populate-actions">
        <button
          className="primary generate auto-generate"
          onClick={generate}
          disabled={busy}
          title="Place the people the brief names: each typed (adult, teenager, child, elderly) and posed from what they are doing (walking, reaching, reading, playing, talking; otherwise standing)"
        >
          Generate
        </button>
      </div>
    </section>
  )
}

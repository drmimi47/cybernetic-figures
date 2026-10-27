/** Automatic Populate (ADR 0096): what the user can say about the building and the people in it, from which
 *  Populate is to choose how many seeds to place and which participants they are. Not wired yet: the text is
 *  kept, and Generate reads only Manual Populate. Its heading is set as Manual Populate's (`options-title`). */
export function PopulateInstructions({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <section className="populate-instructions">
      <h3 className="options-title" id="populate-instructions">
        Automatic Populate
      </h3>
      <p className="option-help">
        Describe the building and the people in it: what it is, where it is, when it is busy and who comes.
      </p>
      <textarea
        aria-labelledby="populate-instructions"
        className="instructions-input"
        rows={4}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. A small dental clinic in Zurich on a weekday morning: two staff, three to five patients waiting, one of them using a wheelchair."
      />
    </section>
  )
}

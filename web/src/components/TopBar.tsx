import { STAGE_HINT, STAGE_LABEL, type Stage } from '../stages'
import { CheckIcon, CodeIcon, PlayIcon, PlusIcon } from './icons'

interface Props {
  /** The steps added so far, in order, and the one shown. */
  steps: Stage[]
  stage: Stage
  onStage: (s: Stage) => void
  /** Adds the next step (`nextStep`); offered while there is one to add. */
  onAddStep: (() => void) | null
  nextStep: Stage | null
  /** Steps with a result: the plan parsed, its layers computed, seeds placed. */
  done: Record<Stage, boolean>
  /** Get Code: the changed layer parameters as layers.yaml (null: none changed). */
  onGetCode: (() => void) | null
  /** Starts or stops the live demo (ADR 0115). */
  onDemo: () => void
  demoOn: boolean
}

/** The bar over the canvas and panel (ADR 0076): where you are (Build / step), the live demo before the
 *  pipeline's steps (ADR 0115), Get Code. */
export function TopBar({ steps, stage, onStage, onAddStep, nextStep, done, onGetCode, onDemo, demoOn }: Props) {
  return (
    <header className="topbar">
      <nav className="crumbs" aria-label="Breadcrumb">
        <span className="muted">Build</span>
        <span className="crumb-sep">/</span>
        <span className="crumb-here">{STAGE_LABEL[stage]}</span>
      </nav>
      <ol className="steps" aria-label="Pipeline">
        <li className="step-item">
          <button
            className={`demo-step${demoOn ? ' on' : ''}`}
            aria-pressed={demoOn}
            onClick={onDemo}
            title={demoOn ? 'Stop the demo' : 'Play a walkthrough of the pipeline on a sample plan, step by step'}
          >
            <span className="demo-dot">
              <PlayIcon />
            </span>
            <span className="step-label">Demo</span>
          </button>
          <span className="step-link demo-link" aria-hidden />
        </li>
        {steps.map((s, i) => (
          <li key={s} className="step-item">
            {i > 0 && <span className="step-link" aria-hidden />}
            <button
              className={`step${stage === s ? ' on' : ''}${done[s] ? ' done' : ''}`}
              aria-current={stage === s ? 'step' : undefined}
              onClick={() => onStage(s)}
            >
              <span className="step-dot">{done[s] ? <CheckIcon /> : i + 1}</span>
              <span className="step-label">{STAGE_LABEL[s]}</span>
            </button>
          </li>
        ))}
        {onAddStep && (
          <li className="step-item">
            <span className="step-link" aria-hidden />
            <button
              className="step add"
              onClick={onAddStep}
              title={nextStep ? `Add the ${STAGE_LABEL[nextStep]} step: ${STAGE_HINT[nextStep]}` : undefined}
            >
              <span className="step-dot">
                <PlusIcon />
              </span>
              <span className="step-label">Add step</span>
            </button>
          </li>
        )}
      </ol>
      <div className="top-actions">
        <button
          className="ghost-btn"
          onClick={onGetCode ?? undefined}
          disabled={!onGetCode}
          title={
            onGetCode
              ? 'Copy the changed layer parameters as layers.yaml entries'
              : 'Change a layer parameter (Syntax) to get its layers.yaml entries'
          }
        >
          <CodeIcon />
          Get Code
        </button>
      </div>
    </header>
  )
}

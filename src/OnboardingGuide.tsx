import { useState } from 'react';
import { messages, type Locale } from './i18n.ts';

export function OnboardingGuide({ locale, onDone }: { locale: Locale; onDone: () => void }) {
  const [stepIndex, setStepIndex] = useState(0);
  const t = messages[locale].onboarding;
  const step = t.steps[stepIndex];
  const isLastStep = stepIndex === t.steps.length - 1;

  return (
    <div className="onboarding-guide">
      <div className="onboarding-guide-step" aria-live="polite" aria-atomic="true">
        <span>{stepIndex + 1} / {t.steps.length}</span>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
      </div>
      <div className="onboarding-guide-actions">
        <button type="button" className="subtle-button onboarding-guide-skip" onClick={onDone}>
          {t.skipAction}
        </button>
        <button
          type="button"
          className="subtle-button onboarding-guide-back"
          disabled={stepIndex === 0}
          onClick={() => setStepIndex(index => index - 1)}
        >
          {t.backAction}
        </button>
        <button
          type="button"
          className="primary-button onboarding-guide-next"
          onClick={() => isLastStep ? onDone() : setStepIndex(index => index + 1)}
        >
          {isLastStep ? t.finishAction : t.nextAction}
        </button>
      </div>
    </div>
  );
}

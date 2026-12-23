import { useEffect, useId, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { PageHeader } from '../components/finance/PageHeader';
import { SaveButton, type SaveState } from '../components/motion/SaveButton';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { FEEDBACK_LENGTH } from '../services/cloud/feedbackService';
import { sendFeedback } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { haptic } from '../utils/haptics';
import { refuse } from '../utils/shake';
import type { PageProps } from './pageProps';

const STARS = [1, 2, 3, 4, 5] as const;
const CHECK_MS = 560;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Profile → Feedback: stars and a suggestion. Works offline like every other change. */
export function FeedbackPage({ goBack }: PageProps) {
  const id = useId();
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>('idle');
  const busy = useRef(false);
  const open = useRef(true);
  /** The same feedback sent again keeps its id, so it can only arrive once. */
  const sent = useRef({ key: '', id: '' });
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const submit = async () => {
    if (busy.current) return;
    if (rating === 0) return setError(refuse('Choose a rating.'));
    const key = `${rating}:${message.trim()}`;
    if (sent.current.key !== key) sent.current = { key, id: newId() };
    const feedback = { id: sent.current.id, rating, message: message.trim() };
    busy.current = true;
    setError(null);
    setState('saving');
    try {
      const [arrived] = await Promise.all([sendFeedback(feedback, feedback.id), pause(480)]);
      setState('saved');
      await pause(CHECK_MS);
      if (arrived) showToast('Thanks for your feedback');
      if (open.current) goBack();
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
      setState('idle');
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className="page">
      <PageHeader title="Feedback" onBack={goBack} />
      <section className="card">
        <form
          id={`${id}-form`}
          className="form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <fieldset className="field stars">
            <legend className="field__label">Rate FinTrack</legend>
            <div className="stars__row">
              {STARS.map((value) => (
                <label key={value} className={`stars__star${value <= rating ? ' is-on' : ''}`} data-testid={`star-${value}`}>
                  <input
                    type="radio"
                    name={`${id}-rating`}
                    className="visually-hidden"
                    value={value}
                    checked={value === rating}
                    onChange={() => {
                      haptic();
                      setError(null);
                      setRating(value);
                    }}
                    aria-label={value === 1 ? '1 star' : `${value} stars`}
                  />
                  <Star size={34} aria-hidden="true" />
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor={`${id}-message`} className="field__label">
              What should be better?
            </label>
            <textarea id={`${id}-message`} className="field__input field__textarea" rows={5} maxLength={FEEDBACK_LENGTH} placeholder="Optional" value={message} onChange={(event) => setMessage(event.target.value)} data-testid="feedback-message" />
            <span className="field__hint">Your name and email are sent with it.</span>
          </div>
          {error && (
            <p className="inline-alert" role="alert">
              {error}
            </p>
          )}
          <SaveButton state={state} form={`${id}-form`} label="Send" testId="send-feedback" />
        </form>
      </section>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { isValidDateKey, todayKey } from '../../domain/ledger';
import { addDays } from '../../domain/plans';
import { dayKey, firstDayOfWeek, monthCells, monthOf, shiftMonth } from '../../utils/calendar';
import { formatDay } from '../finance/format';
import { Popover } from './Popover';
import { formatDate } from '../../utils/intl';

interface DateFieldProps {
  id?: string;
  /** YYYY-MM-DD, or '' for none. */
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  /** The date may be left out: shows Clear. */
  optional?: boolean;
  invalid?: boolean;
  ariaLabel?: string;
  testId?: string;
}

const inDays: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** A date as a short field; its calendar opens from it. Tap the month's name to jump to another month. */
export function DateField({ id, value, onChange, min, max, optional = false, invalid = false, ariaLabel, testId }: DateFieldProps) {
  const today = todayKey();
  const valid = isValidDateKey(value);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(() => monthOf(valid ? value : today));
  const [picking, setPicking] = useState<'day' | 'month'>('day');
  const [cursor, setCursor] = useState(valid ? value : today);
  const button = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const focusCursor = useRef(false);
  const weekStart = useMemo(firstDayOfWeek, []);
  const cells = useMemo(() => monthCells(shown, weekStart), [shown, weekStart]);
  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);

  const show = () => {
    const start = valid ? value : min && min > today ? min : max && max < today ? max : today;
    setShown(monthOf(start));
    setCursor(start);
    setPicking('day');
    focusCursor.current = true;
    setOpen(true);
  };
  const hide = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus({ preventScroll: true });
  };
  const choose = (day: string) => {
    onChange(day);
    hide();
  };

  useEffect(() => {
    if (!open || !focusCursor.current) return;
    focusCursor.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus({ preventScroll: true });
  }, [open, cursor, shown]);

  const onGridKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = inDays[event.key];
    if (step === undefined || picking !== 'day') return;
    event.preventDefault();
    const next = addDays(cursor, step);
    if (!allowed(next)) return;
    focusCursor.current = true;
    setCursor(next);
    setShown(monthOf(next));
  };

  const title = formatDate(new Date(shown.year, shown.month - 1, 1), { month: 'long', year: 'numeric' });
  // 1 January 2023 was a Sunday.
  const weekdays = Array.from({ length: 7 }, (_, index) => formatDate(new Date(2023, 0, 1 + ((weekStart + index) % 7)), { weekday: 'narrow' }));
  const text = valid ? formatDay(value, today) : '';

  return (
    <>
      <button
        ref={button}
        id={id}
        type="button"
        className="picker"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}: ${text || 'not set'}` : undefined}
        aria-invalid={invalid || undefined}
        onClick={() => (open ? hide() : show())}
        data-value={value}
        data-testid={testId}
      >
        <span className={`picker__text${text ? '' : ' picker__text--empty'}`}>{text || (optional ? 'None' : 'Choose')}</span>
        <CalendarDays size={16} aria-hidden="true" />
      </button>
      {open && (
        <Popover anchor={button} onClose={(reason) => hide(reason === 'escape')} align="end" props={{ role: 'dialog', 'aria-label': 'Choose a date', 'data-testid': 'calendar' }}>
          <div className="calendar">
            <div className="calendar__head">
              <button type="button" className="icon-button" onClick={() => setShown((m) => shiftMonth(m, picking === 'day' ? -1 : -12))} aria-label={picking === 'day' ? 'Previous month' : 'Previous year'} data-testid="calendar-previous">
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button type="button" className="calendar__title" onClick={() => setPicking((p) => (p === 'day' ? 'month' : 'day'))} aria-live="polite" data-testid="calendar-title">
                {picking === 'day' ? title : shown.year}
              </button>
              <button type="button" className="icon-button" onClick={() => setShown((m) => shiftMonth(m, picking === 'day' ? 1 : 12))} aria-label={picking === 'day' ? 'Next month' : 'Next year'} data-testid="calendar-next">
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
            {picking === 'day' ? (
              <div ref={grid} className="calendar__grid" onKeyDown={onGridKey}>
                {weekdays.map((name, index) => (
                  <span key={index} className="calendar__weekday" aria-hidden="true">
                    {name}
                  </span>
                ))}
                {cells.map((day, index) =>
                  day === null ? (
                    <span key={`blank-${index}`} />
                  ) : (
                    <button
                      key={day}
                      type="button"
                      className={`calendar__day${day === value ? ' is-selected' : ''}${day === today ? ' is-today' : ''}`}
                      onClick={() => choose(day)}
                      disabled={!allowed(day)}
                      tabIndex={day === cursor ? 0 : -1}
                      aria-pressed={day === value}
                      aria-current={day === today ? 'date' : undefined}
                      aria-label={formatDate(new Date(`${day}T00:00:00`), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                      data-day={day}
                    >
                      {Number(day.slice(8))}
                    </button>
                  ),
                )}
              </div>
            ) : (
              <div className="calendar__grid calendar__grid--months">
                {Array.from({ length: 12 }, (_, index) => {
                  const month = { year: shown.year, month: index + 1 };
                  const empty = (max !== undefined && dayKey(month, 1) > max) || (min !== undefined && dayKey(month, 31) < min);
                  return (
                    <button
                      key={index}
                      type="button"
                      className={`calendar__day${value.startsWith(dayKey(month, 1).slice(0, 7)) ? ' is-selected' : ''}`}
                      disabled={empty}
                      onClick={() => {
                        setShown(month);
                        setPicking('day');
                      }}
                      data-month={index + 1}
                    >
                      {formatDate(new Date(shown.year, index, 1), { month: 'short' })}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="calendar__foot">
              {optional && value ? (
                <button type="button" className="link-button" onClick={() => choose('')} data-testid="calendar-clear">
                  Clear
                </button>
              ) : (
                <span />
              )}
              {allowed(today) && (
                <button type="button" className="link-button" onClick={() => choose(today)} data-testid="calendar-today">
                  Today
                </button>
              )}
            </div>
          </div>
        </Popover>
      )}
    </>
  );
}

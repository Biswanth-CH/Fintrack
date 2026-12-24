import { useEffect, useId, useState } from 'react';
import { MAX_REPORT_NAME, withSavedReport, type SavedReport } from '../../domain/savedReports';
import { newId } from '../../lib/ids';
import { showToast } from '../../store/toastStore';
import { updateUiPreferences, useUiPreferences } from '../../store/uiPreferencesStore';
import { refuse } from '../../utils/shake';
import { Modal } from '../Modal';
import { Req } from '../ui/Req';
import { useClearOnChange } from '../../hooks/useClearOnChange';

interface SaveReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The report as it is set up now. */
  setup: Pick<SavedReport, 'shape' | 'conditions'>;
  /** The saved one it was opened from. */
  current: SavedReport | null;
  onSaved: (id: string | null) => void;
}

/** Names a custom report, or renames, updates or deletes a saved one. Saving always keeps what is set up now. */
export function SaveReportModal({ isOpen, onClose, setup, current, onSaved }: SaveReportModalProps) {
  const reports = useUiPreferences((p) => p.savedReports);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  useClearOnChange({ name }, () => setError(null));
  const fid = useId();
  useEffect(() => {
    if (!isOpen) return;
    setName(current?.name ?? '');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const save = (id: string) => {
    const trimmed = name.trim();
    if (!trimmed) return setError(refuse('Give it a name.'));
    if (reports.some((each) => each.id !== id && each.name.toLowerCase() === trimmed.toLowerCase())) return setError(refuse('Another filter has this name.'));
    const next = withSavedReport(reports, { id, name: trimmed, ...setup });
    if (!next) return setError(refuse('No room for another filter. Delete one first.'));
    updateUiPreferences(() => ({ savedReports: next }));
    showToast(`${trimmed} saved`);
    onSaved(id);
    onClose();
  };
  const remove = (gone: SavedReport) => {
    const at = reports.findIndex((each) => each.id === gone.id);
    updateUiPreferences((p) => ({ savedReports: p.savedReports.filter((each) => each.id !== gone.id) }));
    showToast(`${gone.name} deleted`, 'success', {
      label: 'Undo',
      lasts: 6000,
      onPress: () => updateUiPreferences((p) => (p.savedReports.some((each) => each.id === gone.id) ? {} : { savedReports: [...p.savedReports.slice(0, at), gone, ...p.savedReports.slice(at)] })),
    });
    onSaved(null);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={current ? 'Edit filter' : 'Save filter'} placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          save(current?.id ?? newId());
        }}
        noValidate
      >
        <div className="field">
          <label htmlFor={`${fid}-name`} className="field__label">
            Name<Req />
          </label>
          <input id={`${fid}-name`} className="field__input" maxLength={MAX_REPORT_NAME} value={name} onChange={(event) => setName(event.target.value)} data-autofocus data-testid="report-name" />
        </div>
        {current && (
          <button type="button" className="link-button" onClick={() => save(newId())} data-testid="save-report-new">
            Save as a new filter
          </button>
        )}
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          {current ? (
            <button type="button" className="button button--danger" onClick={() => remove(current)} data-testid="delete-report">
              Delete
            </button>
          ) : (
            <button type="button" className="button button--ghost" onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="submit" className="button button--primary" data-testid="save-report">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

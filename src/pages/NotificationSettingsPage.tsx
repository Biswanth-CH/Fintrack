import { PageHeader } from '../components/finance/PageHeader';
import { SettingsSwitch } from '../components/SettingsRow';
import { TOPIC_TEXT } from '../domain/notificationTopics';
import { NOTIFICATION_TOPICS } from '../domain/uiPreferences';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import type { PageProps } from './pageProps';

/** Profile → Notifications: which kinds to be told about. */
export function NotificationSettingsPage({ goBack }: PageProps) {
  const muted = useUiPreferences((p) => p.mutedTopics);
  return (
    <div className="page">
      <PageHeader title="Notification settings" onBack={goBack} />
      <section className="card settings-list" aria-label="Notifications">
        <SettingsSwitch label="All notifications" checked={muted.length < NOTIFICATION_TOPICS.length} onChange={(on) => updateUiPreferences(() => ({ mutedTopics: on ? [] : [...NOTIFICATION_TOPICS] }))} testId="notify-all" />
      </section>
      <section className="card settings-list" aria-label="Notifications by topic">
        {NOTIFICATION_TOPICS.map((topic) => (
          <SettingsSwitch
            key={topic}
            label={TOPIC_TEXT[topic].label}
            hint={TOPIC_TEXT[topic].hint}
            checked={!muted.includes(topic)}
            onChange={(on) => updateUiPreferences((p) => ({ mutedTopics: NOTIFICATION_TOPICS.filter((each) => (each === topic ? !on : p.mutedTopics.includes(each))) }))}
            testId={`notify-${topic}`}
          />
        ))}
      </section>
    </div>
  );
}

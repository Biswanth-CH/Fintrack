import { Bell } from 'lucide-react';
import { ProfileAvatar } from './ProfileAvatar';

interface TopBarProps {
  title: string;
  /** Display name or email, for the avatar initials. */
  userName: string;
  photoUrl?: string | null;
  unreadCount: number;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}

/** Page title with the notification bell and profile picture top-right (on every main screen). */
export function TopBar({ title, userName, photoUrl = null, unreadCount, onOpenNotifications, onOpenProfile }: TopBarProps) {
  return (
    <header className="top-bar">
      <h1 className="top-bar__title">{title}</h1>
      <div className="top-bar__actions">
        <button
          type="button"
          className="icon-button top-bar__bell"
          onClick={onOpenNotifications}
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
          data-testid="open-notifications"
        >
          <Bell size={20} aria-hidden="true" />
          {unreadCount > 0 && <span className="badge-dot">{unreadCount > 9 ? '9+' : unreadCount}</span>}
        </button>
        <button type="button" className="top-bar__avatar" onClick={onOpenProfile} aria-label="Profile settings" data-testid="open-profile">
          <ProfileAvatar name={userName} photoUrl={photoUrl} size={36} />
        </button>
      </div>
    </header>
  );
}

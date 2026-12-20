/** Round avatar: the profile picture when there is one (Phase 1), otherwise initials. */
export function ProfileAvatar({ name, photoUrl, size = 36 }: { name: string; photoUrl?: string | null; size?: number }) {
  const initials =
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?';
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">
      {photoUrl ? <img src={photoUrl} alt="" className="avatar__img" /> : initials}
    </span>
  );
}

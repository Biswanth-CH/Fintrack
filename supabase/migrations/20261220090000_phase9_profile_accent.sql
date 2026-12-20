-- Phase 9: custom accent colour on the profile, so it follows the person to other devices.
-- Additive and safe to run more than once: one nullable column, a format check, and a column grant.
-- null = FinTrack's default green. The app keeps working before this runs (it falls back to
-- storing the colour on the device only).

alter table public.profiles add column if not exists accent_color text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_accent_color_format' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_accent_color_format check (accent_color is null or accent_color ~ '^#[0-9A-F]{6}$');
  end if;
end;
$$;

comment on column public.profiles.accent_color is 'Custom accent colour as #RRGGBB (upper case), or null for the default.';

grant update (accent_color) on public.profiles to authenticated;

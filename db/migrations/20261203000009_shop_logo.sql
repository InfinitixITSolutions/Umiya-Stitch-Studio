-- The shop's logo, kept as a small picture inside the database (a data URL), so no file storage is needed.
-- The app shrinks it to 320 px first; the limits here are a second guard.
alter table public.shop_settings
  add column logo text
  check (logo is null or (length(logo) <= 300000 and logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'));

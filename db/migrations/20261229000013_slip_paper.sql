-- The paper the slip prints on, and how large the text is on a thermal roll.
--
-- A5 stays the default, so nothing prints differently until the shop picks a roll in Settings.
-- slip_text_size is for the rolls only; A5 has one size.

alter table public.shop_settings
  add column slip_paper text not null default 'a5' check (slip_paper in ('a5', '80mm', '58mm')),
  add column slip_text_size text not null default 'large' check (slip_text_size in ('normal', 'large', 'xlarge'));

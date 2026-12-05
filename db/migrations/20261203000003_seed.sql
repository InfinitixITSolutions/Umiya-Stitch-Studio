-- Starting data: the shop's details and the garments and fields from slip 1744.
-- The owner adds the remaining fields in Settings.

insert into public.shop_settings (id, name, address, phone, next_slip_start)
values (
  1,
  'Umiya Stitch Studio',
  '1st floor, Metro Complex, near Ramji Mandir, Gundawadi Main Road, Rajkot',
  '98898 34334',
  1745
);

with garments as (
  insert into public.garment_types (name, sort_order)
  values
    ('Shirt', 1),
    ('Pant', 2),
    ('Blazer', 3),
    ('Koti', 4),
    ('Kurta', 5),
    ('Jodhpuri', 6),
    ('Indo-western', 7),
    ('Safari', 8)
  returning id, name
)
insert into public.measurement_fields (garment_type_id, label, field_type, sort_order)
select g.id, f.label, 'number', f.sort_order
from garments g
join (
  values
    ('Shirt', 'Length', 1), ('Shirt', 'Shoulder', 2), ('Shirt', 'Sleeve', 3), ('Shirt', 'Chest', 4),
    ('Shirt', 'Stomach', 5), ('Shirt', 'Seat', 6), ('Shirt', 'Collar', 7),
    ('Pant', 'Length', 1), ('Pant', 'Waist', 2), ('Pant', 'Seat', 3), ('Pant', 'Thigh', 4),
    ('Pant', 'Knee', 5), ('Pant', 'Bottom', 6), ('Pant', 'Rise', 7),
    ('Blazer', 'Length', 1),
    ('Koti', 'Length', 1),
    ('Kurta', 'Length', 1),
    ('Jodhpuri', 'Length', 1),
    ('Indo-western', 'Length', 1),
    ('Safari', 'Length', 1)
) as f (garment, label, sort_order) on f.garment = g.name;

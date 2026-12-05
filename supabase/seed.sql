-- Starter data: the product range and the two distributors.
-- SAMPLE prices and names — change them in the dashboard (Catalog / Team) or here before running.
-- Reps, beats and outlets are created from the manager dashboard.

insert into public.products (sku, name, short_name, category, pack_size, mrp, ptr, gst_rate, case_size, color, sort) values
  ('MK-PP-70',  'Roasted Makhana · Peri Peri',                   'Peri Peri',      'Makhana', '70 g',  99,  74,  5, 24, '#d94a2b', 10),
  ('MK-SP-70',  'Roasted Makhana · Himalayan Salt & Pepper',     'Salt & Pepper',  'Makhana', '70 g',  99,  74,  5, 24, '#2f5d8a', 20),
  ('MK-CO-70',  'Roasted Makhana · Cream & Onion',               'Cream & Onion',  'Makhana', '70 g',  99,  74,  5, 24, '#3f8f5a', 30),
  ('MK-PD-70',  'Roasted Makhana · Pudina',                      'Pudina',         'Makhana', '70 g',  99,  74,  5, 24, '#1f8a70', 40),
  ('MK-TT-70',  'Roasted Makhana · Tangy Tomato',                'Tangy Tomato',   'Makhana', '70 g',  99,  74,  5, 24, '#c8295f', 50),
  ('MK-SP-140', 'Roasted Makhana · Salt & Pepper Family Pack',   'Family Pack',    'Makhana', '140 g', 179, 134, 5, 12, '#24476b', 60),
  ('CS-PP-100', 'Roasted Cashew · Peri Peri',                    'Cashew Peri',    'Cashew',  '100 g', 249, 186, 5, 20, '#b5541c', 70),
  ('CS-SP-100', 'Roasted Cashew · Salt & Pepper',                'Cashew S&P',     'Cashew',  '100 g', 249, 186, 5, 20, '#6b4f2a', 80),
  ('CS-CL-200', 'Roasted Cashew · Classic Salted',               'Cashew Classic', 'Cashew',  '200 g', 449, 336, 5, 12, '#8a6d1f', 90)
on conflict (sku) do nothing;

insert into public.distributors (name, city) values
  ('Shree Sai Distributors', 'West Pune'),
  ('Deccan Agencies', 'East Pune');

-- Starter data: the Only Truth general-trade range (from ONLY_TRUTH_SKU_List-_GT.xlsx, Dec 2026)
-- and two SAMPLE distributors. ptr = retailer landing price ÷ 1.05 (landing includes 5% GST).
-- Reps, beats and outlets are created from the manager dashboard.

insert into public.products (sku, name, short_name, category, pack_size, mrp, ptr, gst_rate, case_size, color, sort) values
  ('MK-GRN-200', 'Makhana Green 200g', 'Green 200g', 'Makhana', '200 g', 599, 161.90, 5, 50, '#2f8f5a', 10),
  ('MK-RED-200', 'Premium Makhana Red 200g', 'Premium Red', 'Makhana', '200 g', 599, 200.00, 5, 45, '#c8292f', 20),
  ('MK-BLU-250', 'Makhana Blue 250g', 'Blue 250g', 'Makhana', '250 g', 599, 200.00, 5, 40, '#2f5d8a', 30),
  ('MK-RED-100', 'Makhana Red 100g', 'Red 100g', 'Makhana', '100 g', 299, 90.48, 5, 90, '#c8292f', 40),
  ('RM-LPP-80J', 'Lime Peri Peri Roasted Makhana 80g Jar', 'Lime Peri Peri', 'Roasted Makhana', '80 g jar', 199, 126.03, 5, 24, '#d94a2b', 50),
  ('RM-MMS-80J', 'Magic Masala Roasted Makhana 80g Jar', 'Magic Masala', 'Roasted Makhana', '80 g jar', 199, 126.03, 5, 24, '#c77700', 60),
  ('RM-MNT-80J', 'Mint Masti Roasted Makhana 80g Jar', 'Mint Masti', 'Roasted Makhana', '80 g jar', 199, 126.03, 5, 24, '#1f8a70', 70),
  ('RM-CHH-80J', 'Cheese & Herbs Roasted Makhana 80g Jar', 'Cheese & Herbs', 'Roasted Makhana', '80 g jar', 199, 126.03, 5, 24, '#b8860b', 80),
  ('RM-TOM-80J', 'Tangy Tomato Roasted Makhana 80g Jar', 'Tangy Tomato', 'Roasted Makhana', '80 g jar', 199, 126.03, 5, 24, '#c8295f', 90),
  ('RM-HSP-80J', 'Himalayan Salt & Black Pepper Roasted Makhana 80g Jar', 'Salt & Pepper', 'Roasted Makhana', '80 g jar', 199, 126.03, 5, 24, '#24476b', 100),
  ('RM-LPP-25P', 'Lime Peri Peri Roasted Makhana 25g Pouch', 'Lime Peri Peri', 'Roasted Makhana', '25 g pouch', 50, 31.67, 5, 50, '#d94a2b', 110),
  ('RM-MMS-25P', 'Magic Masala Roasted Makhana 25g Pouch', 'Magic Masala', 'Roasted Makhana', '25 g pouch', 50, 31.67, 5, 50, '#c77700', 120),
  ('RM-MNT-25P', 'Mint Masti Roasted Makhana 25g Pouch', 'Mint Masti', 'Roasted Makhana', '25 g pouch', 50, 31.67, 5, 50, '#1f8a70', 130),
  ('RM-HSP-25P', 'Himalayan Salt & Black Pepper Roasted Makhana 25g Pouch', 'Salt & Pepper', 'Roasted Makhana', '25 g pouch', 50, 31.67, 5, 50, '#24476b', 140),
  ('CH-MLT-150', 'Multigrain Chilla 150g', 'Multigrain', 'Chilla', '150 g', 99, 59.40, 5, 40, '#8a6d1f', 150),
  ('CH-OAT-150', 'Oats Chilla 150g', 'Oats', 'Chilla', '150 g', 99, 59.40, 5, 40, '#a0522d', 160)
on conflict (sku) do nothing;

insert into public.distributors (name, city) values
  ('Shree Sai Distributors', 'West Pune'),
  ('Deccan Agencies', 'East Pune');

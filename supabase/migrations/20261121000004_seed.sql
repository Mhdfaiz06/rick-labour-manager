-- 0004 – Reference data. Safe to re-run.
insert into public.roads (code, name, length_km) values
  ('KK', 'KK Road', 36.1),
  ('VC', 'VC Road', 21.9)
on conflict (code) do nothing;

insert into public.wage_rates (effective_from, basic_rate, grass_rate)
values ('2025-01-01', 850, 150)
on conflict (effective_from) do nothing;

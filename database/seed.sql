-- Optional demo packages. Confirm pricing before running.
insert into public.promotion_packages(name,price_minor,currency,duration_days)
select 'Starter',50000,'KES',3
where not exists(select 1 from public.promotion_packages where name='Starter');
insert into public.promotion_packages(name,price_minor,currency,duration_days)
select 'Growth',100000,'KES',7
where not exists(select 1 from public.promotion_packages where name='Growth');
insert into public.promotion_packages(name,price_minor,currency,duration_days)
select 'Premium',250000,'KES',14
where not exists(select 1 from public.promotion_packages where name='Premium');

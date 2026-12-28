-- Benarkan invois dengan baki kredit (jumlah negatif) — cth. kredit melebihi caj bulan itu
alter table public.invoices drop constraint if exists invoices_amount_check;
alter table public.invoices add constraint invoices_amount_check check (amount > -100000);

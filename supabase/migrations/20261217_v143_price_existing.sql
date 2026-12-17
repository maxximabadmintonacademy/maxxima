-- v143: harga pelajar lama per pakej katalog
alter table packages add column if not exists price_existing numeric(10,2);
comment on column packages.price_existing is 'Harga untuk pelajar lama (kekal harga asal). Null = sama dengan price.';

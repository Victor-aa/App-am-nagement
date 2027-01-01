-- Vérifie les droits de la base des comptes : psql -v ON_ERROR_STOP=1 -f tests/comptes.sql sur une base PostgreSQL vide.
-- Ce que Supabase fournit d'avance :
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
\ir ../supabase/migrations/20270101230000_comptes.sql
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');

create function pg_temp.refuse(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'Aurait dû être refusé : %', q;
end $$;
create function pg_temp.verifier(ok boolean, quoi text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'Échec : %', quoi; end if; end $$;

set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into public.documents (id, contenu) values ('projet/p1', 'AAAA');
select pg_temp.refuse($$insert into public.documents (id, contenu, user_id) values ('projet/p2', 'x', '00000000-0000-0000-0000-00000000000b')$$);
select pg_temp.refuse($$insert into public.documents (id, contenu, revision) values ('projet/p2', 'x', 1)$$);
select pg_temp.refuse($$insert into public.documents (id, contenu) values ('../p2', 'x')$$);
select pg_temp.refuse($$insert into public.documents (id, contenu) values ('projet/p2', repeat('x', 2000001))$$);
select pg_temp.refuse($$insert into public.documents (id, contenu) select 'projet/g' || n, repeat('x', 2000000) from generate_series(1, 11) n$$);
select pg_temp.refuse($$update public.documents set user_id = '00000000-0000-0000-0000-00000000000b'$$);
select pg_temp.refuse($$delete from public.documents$$);
select revision as avant from public.documents \gset
update public.documents set contenu = 'BBBB' where revision = :avant;
select pg_temp.verifier((select revision > :avant from public.documents), 'la révision avance');
with u as (update public.documents set contenu = 'CCCC' where revision = :avant returning 1) select pg_temp.verifier((select count(*) = 0 from u), 'une écriture en retard ne change rien');

set test.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.verifier((select count(*) = 0 from public.documents), 'les documents des autres sont invisibles');
with u as (update public.documents set contenu = 'PIRATE' returning 1) select pg_temp.verifier((select count(*) = 0 from u), 'et intouchables');
insert into public.documents (id, contenu) values ('projet/p1', 'DDDD');
select public.supprimer_compte();

reset role; set role anon; set test.uid = '';
select pg_temp.refuse($$select * from public.documents$$);
select pg_temp.refuse($$insert into public.documents (id, contenu) values ('projet/x', 'x')$$);
select pg_temp.refuse($$select public.supprimer_compte()$$);

reset role;
select pg_temp.verifier((select count(*) = 1 from auth.users), 'seul son propre compte est supprimé');
select pg_temp.verifier((select array_agg(contenu) = array['BBBB'] from public.documents), 'ses documents partent avec lui, pas ceux des autres');
\echo Droits de la base des comptes : tout est bon.

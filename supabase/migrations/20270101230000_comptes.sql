-- Projets et meubles des comptes Atelier Van. Chaque personne ne voit et ne change que ses lignes.
create sequence public.documents_revision;

create table public.documents (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (id ~ '^(projet|meuble)/[A-Za-z0-9_-]{1,60}$'),
  -- JSON compressé, en base64. Vide quand le document est supprimé.
  contenu text not null check (length(contenu) <= 2000000),
  -- Un document supprimé garde sa ligne : les autres appareils savent ainsi qu'ils doivent le retirer.
  supprime boolean not null default false check (not supprime or contenu = ''),
  revision bigint not null default 0,
  modifie timestamptz not null default now(),
  primary key (user_id, id)
);

-- Le numéro de révision vient toujours du serveur : un appareil en retard ne peut pas écraser un autre.
create function public.documents_avant() returns trigger language plpgsql security definer set search_path = '' as $$
declare nombre bigint; total bigint;
begin
  select count(*), coalesce(sum(length(contenu)), 0) into nombre, total
    from public.documents where user_id = new.user_id and id <> new.id;
  if nombre >= 1000 or total + length(new.contenu) > 20000000 then
    raise exception 'compte_plein' using errcode = 'P0001';
  end if;
  new.revision := nextval('public.documents_revision');
  new.modifie := now();
  return new;
end $$;
create trigger documents_avant before insert or update on public.documents
  for each row execute function public.documents_avant();

alter table public.documents enable row level security;
create policy "lire les siens" on public.documents for select to authenticated using ((select auth.uid()) = user_id);
create policy "ajouter les siens" on public.documents for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "changer les siens" on public.documents for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.documents from anon, authenticated;
revoke all on sequence public.documents_revision from anon, authenticated;
grant select, insert (id, contenu, supprime), update (contenu, supprime) on public.documents to authenticated;

-- Efface le compte de la personne connectée ; ses documents partent avec lui.
create function public.supprimer_compte() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.supprimer_compte() from public, anon;
grant execute on function public.supprimer_compte() to authenticated;
revoke all on function public.documents_avant() from public, anon, authenticated;

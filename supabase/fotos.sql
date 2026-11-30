-- NosVemos: foto de perfil obligatoria.
-- Ejecutar una sola vez en SQL Editor, después de esquema.sql y ubicacion.sql.
begin;
-- Una foto por persona, JPEG reducido (máximo aproximado de 90 KB).
create table public.fotos (
  id uuid primary key references public.profiles(id) on delete cascade,
  datos text not null check (char_length(datos) <= 120000 and datos ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'),
  actualizada timestamptz not null default now(),
  consentimiento_en timestamptz not null default now()
);
alter table public.fotos enable row level security;
revoke all on public.fotos from anon, authenticated;

create function public.guardar_foto(p_datos text, p_consiente boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_consiente is not true then raise exception 'Falta tu consentimiento para publicar la foto.'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid()) then raise exception 'Primero guardá tu perfil.'; end if;
  insert into public.fotos (id, datos) values (auth.uid(), p_datos)
    on conflict (id) do update set datos = excluded.datos, actualizada = now(), consentimiento_en = now();
end $$;

-- Foto propia, o de alguien compatible o con una solicitud visible. Sin acceso en otro caso.
create function public.ver_foto(p_usuario uuid) returns text
language sql security definer stable set search_path = '' as $$
  select f.datos from public.fotos f where f.id = p_usuario and (
    p_usuario = auth.uid()
    or exists (select 1 from public.compatibles() c where c.id = p_usuario)
    or exists (select 1 from public.mis_solicitudes() s where s.otro = p_usuario));
$$;

create or replace function public.cambiar_visibilidad(p_visible boolean) returns setof public.profiles
language plpgsql security definer set search_path = '' as $$
begin
  if p_visible is true then
    if not exists (select 1 from public.fotos where id = auth.uid()) then
      raise exception 'Para estar visible tenés que subir una foto.';
    end if;
    if not exists (select 1 from public.ubicaciones where id = auth.uid() and actualizada > now() - interval '10 minutes') then
      raise exception 'Para estar visible necesitás compartir tu ubicación.';
    end if;
  else
    delete from public.ubicaciones where id = auth.uid();
  end if;
  return query update public.profiles set visible_hasta = case when p_visible then now() + interval '60 minutes' end
    where id = auth.uid() returning *;
end $$;

-- Si se elimina una foto (por ejemplo, por moderación), la persona queda oculta.
create function public.ocultar_sin_foto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set visible_hasta = null where id = old.id;
  return old;
end $$;
create trigger foto_eliminada after delete on public.fotos for each row execute function public.ocultar_sin_foto();

update public.profiles set visible_hasta = null where visible_hasta is not null;

revoke execute on function public.guardar_foto(text,boolean), public.ver_foto(uuid), public.ocultar_sin_foto()
  from public, anon, authenticated;
grant execute on function public.guardar_foto(text,boolean), public.ver_foto(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;

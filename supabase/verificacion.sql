-- NosVemos: selfie con gesto, revisada a mano (opcional).
-- Ejecutar una sola vez en SQL Editor, después de fotos.sql.
begin;
create table public.verificaciones (
  id uuid primary key references public.profiles(id) on delete cascade,
  gesto text not null,
  estado text not null default 'pedida' check (estado in ('pedida','pendiente','aprobada','rechazada')),
  selfie text check (char_length(selfie) <= 150000 and selfie ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'),
  consentimiento_en timestamptz,
  enviada timestamptz,
  decidida timestamptz,
  check (estado <> 'pendiente' or selfie is not null)
);
alter table public.verificaciones enable row level security;
revoke all on public.verificaciones from anon, authenticated;

-- Al decidir (cambiando "estado" en el panel) la selfie se borra sola.
create function public.cerrar_verificacion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.estado in ('aprobada','rechazada') then
    if old.estado = 'pedida' then raise exception 'Todavía no hay selfie para revisar.'; end if;
    new.selfie := null;
    if new.estado is distinct from old.estado then new.decidida := now(); end if;
  end if;
  return new;
end $$;
create trigger verificacion_decidida before update on public.verificaciones
  for each row execute function public.cerrar_verificacion();

-- Cambiar o borrar la foto de perfil anula la revisión.
create function public.anular_verificacion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' or new.datos is distinct from old.datos then
    delete from public.verificaciones where id = old.id;
  end if;
  return null;
end $$;
create trigger foto_cambiada after update or delete on public.fotos
  for each row execute function public.anular_verificacion();

create function public.mi_verificacion() returns table (estado text, gesto text)
language sql security definer stable set search_path = '' as $$
  select coalesce(v.estado, 'sin pedir'), v.gesto
  from (select 1) x left join public.verificaciones v on v.id = auth.uid();
$$;

create function public.pedir_gesto() returns void
language plpgsql security definer set search_path = '' as $$
declare
  gestos text[] := array['mostrá dos dedos junto a la cara','tocate la nariz con un dedo',
    'apoyá la palma abierta en la mejilla','levantá el pulgar junto a la cara','tocate una oreja con la mano'];
  g text;
begin
  if not exists (select 1 from public.fotos where id = auth.uid()) then raise exception 'Primero subí tu foto de perfil.'; end if;
  g := gestos[1 + floor(random() * array_length(gestos, 1))::int];
  -- El gesto no se vuelve a sortear mientras haya un pedido en curso.
  insert into public.verificaciones as v (id, gesto) values (auth.uid(), g)
    on conflict (id) do update set gesto = excluded.gesto, estado = 'pedida', enviada = null, decidida = null
    where v.estado = 'rechazada' and v.decidida < now() - interval '1 hour';
  if exists (select 1 from public.verificaciones where id = auth.uid() and estado = 'rechazada') then
    raise exception 'Podés volver a intentar una hora después del rechazo.';
  end if;
end $$;

create function public.enviar_selfie(p_datos text, p_consiente boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_consiente is not true then raise exception 'Falta tu consentimiento para enviar la selfie.'; end if;
  if p_datos is null then raise exception 'Falta la selfie.'; end if;
  update public.verificaciones set selfie = p_datos, estado = 'pendiente', consentimiento_en = now(), enviada = now()
    where id = auth.uid() and estado = 'pedida';
  if not found then raise exception 'Primero pedí un gesto.'; end if;
end $$;

-- Retira la selfie pendiente o la marca de revisión.
create function public.retirar_verificacion() returns void
language sql security definer set search_path = '' as $$
  delete from public.verificaciones where id = auth.uid() and estado in ('pendiente','aprobada');
$$;

-- Solo informa la marca de quienes ya podés ver.
create function public.foto_revisada(p_usuario uuid) returns boolean
language sql security definer stable set search_path = '' as $$
  select public.ver_foto(p_usuario) is not null
    and exists (select 1 from public.verificaciones where id = p_usuario and estado = 'aprobada');
$$;

revoke execute on function public.cerrar_verificacion(), public.anular_verificacion(), public.mi_verificacion(),
  public.pedir_gesto(), public.enviar_selfie(text,boolean), public.retirar_verificacion(), public.foto_revisada(uuid)
  from public, anon, authenticated;
grant execute on function public.mi_verificacion(), public.pedir_gesto(), public.enviar_selfie(text,boolean),
  public.retirar_verificacion(), public.foto_revisada(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;

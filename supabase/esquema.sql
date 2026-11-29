-- NosVemos: ejecutar completo, una vez, en Supabase > SQL Editor.
begin;

create table public.profiles (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 2 and 30),
  edad int not null check (edad between 18 and 99),
  genero text not null check (genero in ('Hombre','Mujer','Hombre Trans','Mujer Trans','No Binario')),
  interes text[] not null check (cardinality(interes) between 1 and 5
    and interes <@ array['Hombre','Mujer','Hombre Trans','Mujer Trans','No Binario']),
  edad_min int not null check (edad_min between 18 and 99),
  edad_max int not null check (edad_max between 18 and 99),
  situacion text not null check (situacion in ('Solo charlar','Tomar un café','Ir a un evento')),
  visible_hasta timestamptz,
  consentimiento_en timestamptz not null default now(),
  version_avisos int not null default 1,
  check (edad_min <= edad_max)
);
create table public.solicitudes (
  id uuid primary key default gen_random_uuid(),
  de uuid not null references public.profiles(id) on delete cascade,
  para uuid not null references public.profiles(id) on delete cascade,
  estado text not null default 'pendiente' check (estado in ('pendiente','aceptada','rechazada')),
  creada timestamptz not null default now(),
  check (de <> para)
);
create unique index solicitud_unica on public.solicitudes (least(de,para), greatest(de,para));
create table public.bloqueos (
  quien uuid not null references public.profiles(id) on delete cascade,
  a_quien uuid not null references public.profiles(id) on delete cascade,
  primary key (quien, a_quien)
);
-- Sin claves foráneas: la denuncia se conserva aunque se borre la cuenta.
create table public.denuncias (
  id bigint generated always as identity primary key,
  de uuid not null, contra uuid not null,
  motivo text not null check (char_length(motivo) between 10 and 500),
  creada timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.solicitudes enable row level security;
alter table public.bloqueos enable row level security;
alter table public.denuncias enable row level security;

-- Cada persona accede directamente solo a su perfil. El resto pasa por funciones.
revoke all on public.profiles, public.solicitudes, public.bloqueos, public.denuncias from anon, authenticated;
grant select on public.profiles to authenticated;
grant insert (nombre,edad,genero,interes,edad_min,edad_max,situacion) on public.profiles to authenticated;
grant update (nombre,edad,genero,interes,edad_min,edad_max,situacion) on public.profiles to authenticated;
create policy propio_ver on public.profiles for select to authenticated using (id = auth.uid());
create policy propio_crear on public.profiles for insert to authenticated with check (id = auth.uid());
create policy propio_editar on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create function public.app_lista() returns int language sql set search_path = '' as 'select 1';

create function public.cambiar_visibilidad(p_visible boolean) returns setof public.profiles
language sql security definer set search_path = '' as $$
  update public.profiles set visible_hasta = case when p_visible then now() + interval '60 minutes' end
  where id = auth.uid() returning *;
$$;

-- Coincidencia recíproca: visibilidad, género, edad y sin bloqueos.
create function public.compatibles() returns table (id uuid, nombre text, genero text, rango_edad text, situacion text)
language sql security definer stable set search_path = '' as $$
  select p.id, p.nombre, p.genero,
    case when p.edad < 25 then '18 a 24' when p.edad < 35 then '25 a 34' when p.edad < 45 then '35 a 44' else '45 o más' end,
    p.situacion
  from public.profiles yo join public.profiles p on p.id <> yo.id
  where yo.id = auth.uid() and yo.visible_hasta > now() and p.visible_hasta > now()
    and p.genero = any(yo.interes) and yo.genero = any(p.interes)
    and p.edad between yo.edad_min and yo.edad_max and yo.edad between p.edad_min and p.edad_max
    and not exists (select 1 from public.bloqueos b
      where (b.quien = yo.id and b.a_quien = p.id) or (b.quien = p.id and b.a_quien = yo.id))
  order by p.visible_hasta desc limit 100;
$$;

create function public.enviar_solicitud(p_para uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.profiles where id = auth.uid() for update;
  if not exists (select 1 from public.compatibles() c where c.id = p_para) then
    raise exception 'Esa persona ya no está disponible.';
  end if;
  if (select count(*) from public.solicitudes where de = auth.uid() and creada > now() - interval '1 day') >= 20 then
    raise exception 'Llegaste al límite de solicitudes por día.';
  end if;
  insert into public.solicitudes (de, para) values (auth.uid(), p_para) on conflict do nothing;
end $$;

-- A quien envía no se le informa el rechazo: la ve como pendiente.
create function public.mis_solicitudes() returns table (id uuid, otro uuid, nombre text, genero text, estado text, recibida boolean)
language sql security definer stable set search_path = '' as $$
  select s.id, p.id, p.nombre, p.genero,
    case when s.estado = 'rechazada' then 'pendiente' else s.estado end, s.para = auth.uid()
  from public.solicitudes s
  join public.profiles p on p.id = case when s.de = auth.uid() then s.para else s.de end
  where (s.de = auth.uid() or (s.para = auth.uid() and s.estado <> 'rechazada'))
    and not exists (select 1 from public.bloqueos b
      where (b.quien = auth.uid() and b.a_quien = p.id) or (b.quien = p.id and b.a_quien = auth.uid()))
  order by s.creada desc;
$$;

create function public.responder_solicitud(p_id uuid, p_aceptar boolean) returns void
language sql security definer set search_path = '' as $$
  update public.solicitudes set estado = case when p_aceptar then 'aceptada' else 'rechazada' end
  where id = p_id and para = auth.uid() and estado = 'pendiente';
$$;

create function public.bloquear(p_usuario uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.bloqueos (quien, a_quien) values (auth.uid(), p_usuario) on conflict do nothing;
$$;

create function public.denunciar(p_usuario uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid())
     or not exists (select 1 from public.profiles where id = p_usuario) then
    raise exception 'No se pudo registrar la denuncia.';
  end if;
  if (select count(*) from public.denuncias where de = auth.uid() and creada > now() - interval '1 day') >= 10 then
    raise exception 'Llegaste al límite de denuncias por día. Escribí al contacto.';
  end if;
  insert into public.denuncias (de, contra, motivo) values (auth.uid(), p_usuario, p_motivo);
end $$;

create function public.borrar_mi_cuenta() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;

revoke execute on function public.app_lista(), public.cambiar_visibilidad(boolean), public.compatibles(),
  public.enviar_solicitud(uuid), public.mis_solicitudes(), public.responder_solicitud(uuid,boolean),
  public.bloquear(uuid), public.denunciar(uuid,text), public.borrar_mi_cuenta() from public, anon, authenticated;
grant execute on function public.app_lista() to anon, authenticated;
grant execute on function public.cambiar_visibilidad(boolean), public.compatibles(),
  public.enviar_solicitud(uuid), public.mis_solicitudes(), public.responder_solicitud(uuid,boolean),
  public.bloquear(uuid), public.denunciar(uuid,text), public.borrar_mi_cuenta() to authenticated;

notify pgrst, 'reload schema';
commit;

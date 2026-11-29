-- NosVemos: ubicación y cercanía.
-- Ejecutar completo, una sola vez, en Supabase > SQL Editor, DESPUÉS de esquema.sql.
begin;

-- Solo la última posición, redondeada a 3 decimales (alrededor de 100 m). Sin historial.
create table public.ubicaciones (
  id uuid primary key references public.profiles(id) on delete cascade,
  lat numeric(6,3) not null check (lat between -90 and 90),
  lon numeric(6,3) not null check (lon between -180 and 180),
  radio int not null check (radio in (300,500,1000,2000)),
  actualizada timestamptz not null default now()
);
-- Consentimiento y límite de cambios (sin coordenadas).
create table public.control_ubicacion (
  id uuid primary key references public.profiles(id) on delete cascade,
  consentimiento_en timestamptz not null default now(),
  ultimo_cambio timestamptz,
  dia date not null default current_date,
  cambios int not null default 0
);
alter table public.ubicaciones enable row level security;
alter table public.control_ubicacion enable row level security;
revoke all on public.ubicaciones, public.control_ubicacion from anon, authenticated;

create function public.ubicacion_lista() returns int language sql set search_path = '' as 'select 1';

-- Devuelve false si la posición nueva todavía no se aplicó por el límite de 2 minutos.
create function public.actualizar_ubicacion(p_lat double precision, p_lon double precision, p_radio int, p_consiente boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  c public.control_ubicacion; u public.ubicaciones;
  v_lat numeric; v_lon numeric;
begin
  if p_consiente is not true then raise exception 'Falta tu consentimiento para usar la ubicación.'; end if;
  perform 1 from public.profiles where id = auth.uid();
  if not found then raise exception 'Primero guardá tu perfil.'; end if;
  if p_lat is null or p_lon is null or not (p_lat between -90 and 90 and p_lon between -180 and 180)
     or p_radio is null or p_radio not in (300,500,1000,2000) then
    raise exception 'Ubicación o distancia no válida.';
  end if;
  v_lat := round(p_lat::numeric, 3); v_lon := round(p_lon::numeric, 3);
  delete from public.ubicaciones where actualizada < now() - interval '10 minutes';
  insert into public.control_ubicacion (id) values (auth.uid()) on conflict (id) do nothing;
  select * into c from public.control_ubicacion where id = auth.uid() for update;
  if c.dia <> current_date then
    update public.control_ubicacion set dia = current_date, cambios = 0 where id = auth.uid();
    c.cambios := 0;
  end if;
  select * into u from public.ubicaciones where id = auth.uid();
  if u.id is not null and u.lat = v_lat and u.lon = v_lon then
    update public.ubicaciones set radio = p_radio, actualizada = now() where id = auth.uid();
    return true;
  end if;
  if c.ultimo_cambio > now() - interval '2 minutes' then
    if u.id is null then raise exception 'Esperá 2 minutos antes de volver a compartir tu ubicación.'; end if;
    update public.ubicaciones set radio = p_radio where id = auth.uid();
    return false;
  end if;
  if c.cambios >= 40 then raise exception 'Llegaste al límite diario de cambios de ubicación.'; end if;
  insert into public.ubicaciones (id, lat, lon, radio) values (auth.uid(), v_lat, v_lon, p_radio)
    on conflict (id) do update set lat = excluded.lat, lon = excluded.lon, radio = excluded.radio, actualizada = now();
  update public.control_ubicacion set ultimo_cambio = now(), cambios = cambios + 1 where id = auth.uid();
  return true;
end $$;

-- Al ocultarse se borra la ubicación. Para mostrarse hace falta una ubicación reciente.
create or replace function public.cambiar_visibilidad(p_visible boolean) returns setof public.profiles
language plpgsql security definer set search_path = '' as $$
begin
  if p_visible is true then
    if not exists (select 1 from public.ubicaciones where id = auth.uid() and actualizada > now() - interval '10 minutes') then
      raise exception 'Para estar visible necesitás compartir tu ubicación.';
    end if;
  else
    delete from public.ubicaciones where id = auth.uid();
  end if;
  return query update public.profiles set visible_hasta = case when p_visible then now() + interval '60 minutes' end
    where id = auth.uid() returning *;
end $$;

drop function public.compatibles();
create function public.compatibles()
returns table (id uuid, nombre text, genero text, rango_edad text, situacion text, distancia text)
language sql security definer stable set search_path = '' as $$
  select p.id, p.nombre, p.genero,
    case when p.edad < 25 then '18 a 24' when p.edad < 35 then '25 a 34' when p.edad < 45 then '35 a 44' else '45 o más' end,
    p.situacion,
    case when d.m <= 300 then 'a menos de 300 m' when d.m <= 500 then 'entre 300 y 500 m'
         when d.m <= 1000 then 'entre 500 m y 1 km' else 'entre 1 y 2 km' end
  from public.profiles yo
  join public.ubicaciones uy on uy.id = yo.id
  join public.profiles p on p.id <> yo.id
  join public.ubicaciones up on up.id = p.id
  cross join lateral (select 12742000 * asin(least(1, sqrt(
      power(sin(radians(up.lat - uy.lat) / 2), 2) +
      cos(radians(uy.lat)) * cos(radians(up.lat)) * power(sin(radians(up.lon - uy.lon) / 2), 2)))) as m) d
  where yo.id = auth.uid() and yo.visible_hasta > now() and p.visible_hasta > now()
    and uy.actualizada > now() - interval '10 minutes' and up.actualizada > now() - interval '10 minutes'
    and d.m <= least(uy.radio, up.radio)
    and p.genero = any(yo.interes) and yo.genero = any(p.interes)
    and p.edad between yo.edad_min and yo.edad_max and yo.edad between p.edad_min and p.edad_max
    and not exists (select 1 from public.bloqueos b
      where (b.quien = yo.id and b.a_quien = p.id) or (b.quien = p.id and b.a_quien = yo.id))
  order by p.nombre limit 100;
$$;

-- Quienes estaban visibles deben volver a activarse compartiendo ubicación.
update public.profiles set visible_hasta = null where visible_hasta is not null;

revoke execute on function public.ubicacion_lista(), public.compatibles(),
  public.actualizar_ubicacion(double precision,double precision,int,boolean) from public, anon, authenticated;
grant execute on function public.ubicacion_lista() to anon, authenticated;
grant execute on function public.compatibles(),
  public.actualizar_ubicacion(double precision,double precision,int,boolean) to authenticated;

notify pgrst, 'reload schema';
commit;

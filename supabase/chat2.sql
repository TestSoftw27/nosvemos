-- NosVemos: lista de chats, no leídos y señales en tiempo real. Ejecutar una sola vez, después de chat.sql.
begin;
-- Nombre secreto del canal de cada chat. Solo lo reciben sus dos participantes.
alter table public.solicitudes add column canal uuid not null default gen_random_uuid();

-- Marca de lectura propia. Nunca se muestra a la otra persona (no hay "visto").
create table public.lecturas (
  solicitud uuid not null references public.solicitudes(id) on delete cascade,
  usuario uuid not null references public.profiles(id) on delete cascade,
  hasta bigint not null,
  primary key (solicitud, usuario)
);
alter table public.lecturas enable row level security;
revoke all on public.lecturas from anon, authenticated;
-- Los mensajes anteriores a esta actualización se consideran leídos.
insert into public.lecturas (solicitud, usuario, hasta)
  select m.solicitud, u.usuario, max(m.id) from public.mensajes m
  join public.solicitudes s on s.id = m.solicitud
  cross join lateral (values (s.de), (s.para)) u(usuario)
  group by m.solicitud, u.usuario;

create function public.mis_chats() returns table (
  solicitud uuid, otro uuid, nombre text, canal uuid, ultimo bigint, texto text, mio boolean, creado timestamptz, sin_leer int)
language sql security definer stable set search_path = '' as $$
  select s.id, p.id, p.nombre::text, s.canal, u.id, left(u.texto, 80), u.de = auth.uid(), u.creado,
    (select count(*)::int from public.mensajes m where m.solicitud = s.id and m.de <> auth.uid()
      and m.id > coalesce((select l.hasta from public.lecturas l where l.solicitud = s.id and l.usuario = auth.uid()), 0))
  from public.solicitudes s
  join public.profiles p on p.id = case when s.de = auth.uid() then s.para else s.de end
  left join lateral (select * from public.mensajes m where m.solicitud = s.id order by m.id desc limit 1) u on true
  where auth.uid() in (s.de, s.para) and public.puede_chatear(s.id)
  order by u.id desc nulls last, s.creada desc;
$$;

create function public.marcar_leido(p_solicitud uuid, p_hasta bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare tope bigint;
begin
  if not public.puede_chatear(p_solicitud) then raise exception 'Este chat no está disponible.'; end if;
  select max(m.id) into tope from public.mensajes m where m.solicitud = p_solicitud and m.id <= p_hasta;
  if tope is null then return; end if;
  insert into public.lecturas as l (solicitud, usuario, hasta) values (p_solicitud, auth.uid(), tope)
  on conflict (solicitud, usuario) do update set hasta = greatest(l.hasta, excluded.hasta);
end $$;

-- Señal "hay algo nuevo", sin texto ni identidades. Si falla, el mensaje se envía igual.
create function public.avisar_mensaje() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform realtime.send(payload => '{}'::jsonb, event => 'nuevo',
      topic => (select 'chat:' || s.canal from public.solicitudes s where s.id = new.solicitud), private => false);
  exception when others then
    raise warning 'No se pudo enviar la señal en tiempo real.';
  end;
  return new;
end $$;
create trigger avisar_mensaje after insert on public.mensajes for each row execute function public.avisar_mensaje();

-- Al bloquear se cambia el canal, para que la persona bloqueada no reciba más señales.
create function public.cambiar_canal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.solicitudes set canal = gen_random_uuid()
    where (de = new.quien and para = new.a_quien) or (de = new.a_quien and para = new.quien);
  return new;
end $$;
create trigger cambiar_canal after insert on public.bloqueos for each row execute function public.cambiar_canal();

revoke execute on function public.mis_chats(), public.marcar_leido(uuid,bigint), public.avisar_mensaje(), public.cambiar_canal()
  from public, anon, authenticated;
grant execute on function public.mis_chats(), public.marcar_leido(uuid,bigint) to authenticated;
notify pgrst, 'reload schema';
commit;

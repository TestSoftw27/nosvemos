-- NosVemos: chat de texto. Ejecutar una sola vez en SQL Editor, después de esquema.sql.
begin;
create table public.mensajes (
  id bigint generated always as identity primary key,
  solicitud uuid not null references public.solicitudes(id) on delete cascade,
  de uuid not null references public.profiles(id) on delete cascade,
  texto text not null check (char_length(btrim(texto)) between 1 and 500),
  creado timestamptz not null default now()
);
create index on public.mensajes (solicitud, id);
create index on public.mensajes (de, creado);
alter table public.mensajes enable row level security;
revoke all on public.mensajes from anon, authenticated;

-- Solo participantes de una solicitud aceptada y sin bloqueos.
create function public.puede_chatear(p_solicitud uuid) returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.solicitudes s
    where s.id = p_solicitud and s.estado = 'aceptada' and auth.uid() in (s.de, s.para)
      and not exists (select 1 from public.bloqueos b
        where (b.quien = s.de and b.a_quien = s.para) or (b.quien = s.para and b.a_quien = s.de)));
$$;

create function public.ver_mensajes(p_solicitud uuid) returns table (id bigint, mio boolean, texto text, creado timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.puede_chatear(p_solicitud) then raise exception 'Este chat no está disponible.'; end if;
  return query select u.id, u.de = auth.uid(), u.texto, u.creado from (
    select * from public.mensajes m where m.solicitud = p_solicitud order by m.id desc limit 100) u order by u.id;
end $$;

create function public.enviar_mensaje(p_solicitud uuid, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.puede_chatear(p_solicitud) then raise exception 'Este chat no está disponible.'; end if;
  if p_texto is null or char_length(btrim(p_texto)) not between 1 and 500 then
    raise exception 'El mensaje debe tener entre 1 y 500 caracteres.';
  end if;
  perform 1 from public.profiles where id = auth.uid() for update;
  if (select count(*) from public.mensajes where de = auth.uid() and creado > now() - interval '1 minute') >= 20 then
    raise exception 'Estás enviando demasiados mensajes. Esperá un minuto.';
  end if;
  insert into public.mensajes (solicitud, de, texto) values (p_solicitud, auth.uid(), btrim(p_texto));
end $$;

revoke execute on function public.puede_chatear(uuid), public.ver_mensajes(uuid), public.enviar_mensaje(uuid,text)
  from public, anon, authenticated;
grant execute on function public.ver_mensajes(uuid), public.enviar_mensaje(uuid,text) to authenticated;
notify pgrst, 'reload schema';
commit;

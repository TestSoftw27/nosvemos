// Conexión con Supabase. La clave "publishable" es pública; el acceso lo limitan las reglas de la base.
const api = (() => {
  const URL_BASE = 'https://bwpznywsbrxproisuqvh.supabase.co';
  const CLAVE = 'sb_publishable_KNk-1s9Hj58IQn0dLT3RFg_nkqtQcYQ';
  let sesion = null, conUbicacion = false;
  try { sesion = JSON.parse(sessionStorage.getItem('nv')); } catch {}
  const guardarSesion = s => {
    sesion = s;
    try { s ? sessionStorage.setItem('nv', JSON.stringify(s)) : sessionStorage.removeItem('nv'); } catch {}
  };
  const MENSAJES = {
    invalid_credentials: 'Correo o contraseña incorrectos.',
    user_already_exists: 'Ese correo ya está registrado.',
    weak_password: 'Elegí una contraseña más segura.',
    signup_disabled: 'El registro está pausado.',
    over_request_rate_limit: 'Demasiados intentos. Esperá unos minutos.'
  };
  async function pedir(ruta, {metodo = 'GET', cuerpo, prefer, reintento = true} = {}) {
    const h = {apikey: CLAVE, 'Content-Type': 'application/json'};
    if (sesion) h.Authorization = 'Bearer ' + sesion.access_token;
    if (prefer) h.Prefer = prefer;
    let r;
    try { r = await fetch(URL_BASE + ruta, {method: metodo, headers: h, body: cuerpo && JSON.stringify(cuerpo)}); }
    catch { throw new Error('Sin conexión con el servidor.'); }
    if (r.status === 401 && sesion && reintento) {
      const vieja = sesion; guardarSesion(null);
      try {
        guardarSesion(await pedir('/auth/v1/token?grant_type=refresh_token', {metodo: 'POST', cuerpo: {refresh_token: vieja.refresh_token}}));
      } catch { location.reload(); throw new Error('La sesión venció. Ingresá de nuevo.'); }
      return pedir(ruta, {metodo, cuerpo, prefer, reintento: false});
    }
    const texto = await r.text();
    let d = null; try { d = texto ? JSON.parse(texto) : null; } catch {}
    if (!r.ok) {
      const codigo = d?.error_code || d?.code;
      // P0001: mensajes propios de la base, escritos para la persona usuaria.
      throw new Error(MENSAJES[codigo] || (codigo === 'P0001' ? d.message : `No se pudo completar la acción (error ${r.status}).`));
    }
    return d;
  }
  const rpc = (f, args = {}) => pedir('/rest/v1/rpc/' + f, {metodo: 'POST', cuerpo: args});
  const chatRpc = async (f, args) => {
    try { return await rpc(f, args); }
    catch (e) { throw e.message.includes('error 404') ? new Error('El chat todavía no está activado en el servidor.') : e; }
  };
  async function autenticar(ruta, email, password) {
    guardarSesion(null);
    const d = await pedir(ruta, {metodo: 'POST', cuerpo: {email, password}});
    if (!d?.access_token) throw new Error('No se pudo iniciar la sesión. Revisá que la confirmación de correo esté desactivada en el servidor.');
    guardarSesion(d);
  }
  return {
    aviso: 'Versión de prueba, solo para mayores de 18.',
    iniciar: async () => {
      try { await pedir('/rest/v1/rpc/app_lista', {metodo: 'POST', cuerpo: {}, reintento: true}); }
      catch (e) {
        document.querySelectorAll('#fAcceso button').forEach(b => b.disabled = true);
        throw new Error('El registro todavía no está disponible. Probá recargar más tarde.');
      }
      // Se activa sola cuando se ejecuta supabase/ubicacion.sql.
    },
    conSesion: () => !!sesion,
    correo: () => sesion?.user?.email || '',
    hayUbicacion: () => conUbicacion,
    // Se vuelve a consultar mientras no esté activa, sin obligar a recargar la página.
    revisarUbicacion: async () => {
      if (!conUbicacion) try { conUbicacion = await rpc('ubicacion_lista') === 1; } catch {}
    },
    ubicar: (lat, lon, radio, consiente) => rpc('actualizar_ubicacion', {p_lat: lat, p_lon: lon, p_radio: radio, p_consiente: consiente}),
    crear: (e, p) => autenticar('/auth/v1/signup', e, p),
    entrar: (e, p) => autenticar('/auth/v1/token?grant_type=password', e, p),
    salir: async () => { try { await pedir('/auth/v1/logout?scope=local', {metodo: 'POST'}); } catch {} guardarSesion(null); },
    borrar: async () => { await rpc('borrar_mi_cuenta'); guardarSesion(null); },
    perfil: async () => (await pedir('/rest/v1/profiles?select=*'))[0] || null,
    guardar: async (d, nuevo) => (await pedir('/rest/v1/profiles' + (nuevo ? '' : '?id=eq.' + sesion.user.id),
      {metodo: nuevo ? 'POST' : 'PATCH', cuerpo: d, prefer: 'return=representation'}))[0],
    visibilidad: async on => (await rpc('cambiar_visibilidad', {p_visible: on}))[0],
    compatibles: () => rpc('compatibles'),
    solicitudes: () => rpc('mis_solicitudes'),
    mensajes: id => chatRpc('ver_mensajes', {p_solicitud: id}),
    mensaje: (id, t) => chatRpc('enviar_mensaje', {p_solicitud: id, p_texto: t}),
    // null mientras no se ejecute supabase/chat2.sql; otros errores se informan.
    misChats: async () => {
      try { return await rpc('mis_chats'); }
      catch (e) { if (e.message.includes('error 404')) return null; throw e; }
    },
    marcarLeido: (id, hasta) => rpc('marcar_leido', {p_solicitud: id, p_hasta: hasta}),
    urlTiempoReal: URL_BASE.replace('https:', 'wss:') + '/realtime/v1/websocket?apikey=' + CLAVE + '&vsn=1.0.0',
    // Mientras no se ejecute supabase/fotos.sql, la consulta falla y la foto no se pide.
    miFoto: async () => {
      try { return {activa: true, datos: await rpc('ver_foto', {p_usuario: sesion.user.id})}; }
      catch { return {activa: false, datos: null}; }
    },
    foto: id => rpc('ver_foto', {p_usuario: id}),
    guardarFoto: d => rpc('guardar_foto', {p_datos: d, p_consiente: true}),
    // Si no se ejecutó supabase/verificacion.sql, la sección queda oculta.
    miRevision: async () => { try { return (await rpc('mi_verificacion'))[0]; } catch { return null; } },
    pedirGesto: () => rpc('pedir_gesto'),
    enviarSelfie: d => rpc('enviar_selfie', {p_datos: d, p_consiente: true}),
    retirarRevision: () => rpc('retirar_verificacion'),
    revisada: id => rpc('foto_revisada', {p_usuario: id}),
    enviar: id => rpc('enviar_solicitud', {p_para: id}),
    responder: (id, v) => rpc('responder_solicitud', {p_id: id, p_aceptar: v}),
    bloquear: id => rpc('bloquear', {p_usuario: id}),
    denunciar: (id, m) => rpc('denunciar', {p_usuario: id, p_motivo: m})
  };
})();

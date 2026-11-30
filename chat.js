// Chats: lista, ventana a pantalla completa, ventanas colapsadas, "escribiendo…" y avisos.
const chats = (() => {
  const el = id => document.getElementById(id);
  const ROMPEHIELOS = ['¡Hola! ¿Cómo va tu día?', '¿Qué plan te gusta para un fin de semana?',
    '¿Qué música estás escuchando últimamente?', '¿Te copa tomar un café en un lugar público?'];
  const datos = new Map(); // solicitud -> estado del chat
  let abierto = null, colapsados = [], conServidor = false, primera = true;
  let cargandoLista = null, otraVez = false, ultimaLista = 0, ultimaVentana = 0, ultimaTecla = 0;

  const guardar = () => { try { sessionStorage.setItem('nvch', JSON.stringify(colapsados)); } catch {} };
  const hora = f => new Date(f).toLocaleTimeString('es-AR', {hour: '2-digit', minute: '2-digit'});
  const elemento = (tipo, clase, texto) => {
    const e = document.createElement(tipo); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e;
  };
  const fotosChat = new Map(); // se vuelve a pedir pasado un minuto
  function fotoDe(id) {
    let c = fotosChat.get(id);
    if (!c || Date.now() - c.hora > 60000) {
      c = {hora: Date.now(), pedido: api.foto(id).catch(() => { fotosChat.delete(id); return null; })}; fotosChat.set(id, c);
    }
    return c.pedido;
  }
  const globo = n => elemento('span', 'globo', n > 99 ? '99+' : n);

  // La lista sale de mis_chats (chat2.sql); sin ese archivo, de las solicitudes aceptadas.
  async function leerLista(sol) {
    const filas = await api.misChats();
    conServidor = !!filas;
    if (filas) return filas;
    return (sol || await api.solicitudes()).filter(s => s.estado === 'aceptada')
      .map(s => ({solicitud: s.id, otro: s.otro, nombre: s.nombre, sin_leer: 0}));
  }
  async function aplicar(filas) {
    let nuevos = false;
    const vivos = new Set();
    for (const f of filas) {
      vivos.add(f.solicitud);
      let c = datos.get(f.solicitud);
      if (!c) { c = {id: f.solicitud, borrador: '', mensajes: null, ultimo: null}; datos.set(c.id, c); }
      if (!primera && f.sin_leer > 0 && f.ultimo > (c.ultimo || 0) && !(abierto === c.id && !document.hidden)) nuevos = true;
      Object.assign(c, {otro: f.otro, nombre: f.nombre, canal: f.canal, ultimo: f.ultimo, texto: f.texto, mio: f.mio,
        creado: f.creado, sinLeer: f.sin_leer});
    }
    for (const id of datos.keys()) if (!vivos.has(id)) quitar(id);
    colapsados = colapsados.filter(id => vivos.has(id));
    // Se respeta el orden por actividad que manda el servidor.
    const orden = filas.map(f => datos.get(f.solicitud));
    primera = false;
    tiempo.canales(orden.map(c => c.canal).filter(Boolean));
    dibujarLista(orden); dibujarColapsados(); titulo();
    if (nuevos) avisar();
  }
  // Junta los pedidos simultáneos para no repetir consultas.
  function actualizar(sol) {
    if (cargandoLista) { otraVez = true; return cargandoLista; }
    ultimaLista = Date.now();
    cargandoLista = (async () => { await aplicar(await leerLista(sol)); })().finally(() => {
      cargandoLista = null;
      if (otraVez) { otraVez = false; actualizar().catch(() => {}); }
    });
    return cargandoLista;
  }

  function dibujarLista(orden) {
    const caja = el('listaChats');
    caja.replaceChildren(...orden.map(c => {
      const b = elemento('button', 'itemChat'); b.type = 'button'; b.onclick = () => abrir(c.id);
      const t = elemento('span', 'resumen');
      t.append(elemento('strong', '', c.nombre),
        elemento('span', 'previa', c.texto ? (c.mio ? 'Vos: ' : '') + c.texto : conServidor ? 'Todavía no hay mensajes.' : 'Tocá para abrir el chat.'));
      b.append(t);
      if (c.creado) b.append(elemento('time', '', hora(c.creado)));
      if (c.sinLeer) { b.append(globo(c.sinLeer)); b.classList.add('nuevo'); }
      const img = elemento('img', 'foto'); img.alt = ''; img.hidden = true; b.prepend(img);
      fotoDe(c.otro).then(d => { if (d) { img.src = d; img.hidden = false; } });
      return b;
    }));
    if (!orden.length) caja.textContent = 'Cuando una solicitud sea aceptada, el chat aparece acá.';
  }
  function dibujarColapsados() {
    const barra = el('colapsados');
    barra.replaceChildren(...colapsados.filter(id => id !== abierto && datos.has(id)).map(id => {
      const c = datos.get(id), d = elemento('div', 'ficha');
      const volver = elemento('button', 'restaurar', '▲ ' + c.nombre); volver.type = 'button';
      volver.setAttribute('aria-label', 'Restaurar chat con ' + c.nombre); volver.onclick = () => {
        // Si hay otro chat en pantalla, queda colapsado en lugar de cerrarse.
        if (abierto && !colapsados.includes(abierto)) colapsados.push(abierto);
        abrir(id);
      };
      if (c.sinLeer) volver.append(globo(c.sinLeer));
      const x = elemento('button', 'quitar', '×'); x.type = 'button';
      x.setAttribute('aria-label', 'Cerrar ventana de ' + c.nombre);
      x.onclick = () => { colapsados = colapsados.filter(i => i !== id); c.borrador = ''; guardar(); dibujarColapsados(); };
      d.append(volver, x); return d;
    }));
    barra.hidden = !barra.children.length;
    document.body.classList.toggle('conColapsados', !barra.hidden && !abierto);
  }
  function titulo() {
    const n = [...datos.values()].reduce((s, c) => s + (c.sinLeer || 0), 0);
    document.title = (n ? `(${n}) ` : '') + '¿NosVemos?';
  }

  function dibujarMensajes(c, alFinal) {
    const caja = el('mensajes'), m = c.mensajes;
    const marca = c.id + ':' + (m ? m.at(-1)?.id ?? 'vacio' : 'cargando');
    if (caja.dataset.marca === marca) return;
    const abajo = alFinal || !caja.dataset.marca?.startsWith(c.id + ':') || caja.scrollHeight - caja.scrollTop - caja.clientHeight < 80;
    caja.dataset.marca = marca;
    if (!m) return caja.replaceChildren(elemento('p', 'nota', 'Cargando…'));
    caja.replaceChildren(...m.map(x => {
      const p = elemento('div', 'burbuja ' + (x.mio ? 'mia' : 'suya'));
      p.setAttribute('aria-label', x.mio ? 'Vos' : c.nombre);
      p.append(elemento('span', '', x.texto), elemento('time', '', hora(x.creado))); return p;
    }));
    if (!m.length) {
      caja.append(elemento('p', 'nota', 'Todavía no hay mensajes. Podés empezar con una de estas frases y editarla antes de enviar:'),
        ...ROMPEHIELOS.map(f => {
          const b = elemento('button', 'sec frase', f); b.type = 'button';
          b.onclick = () => { el('texto').value = f; el('texto').focus(); }; return b;
        }));
    }
    if (abajo) caja.scrollTop = caja.scrollHeight;
  }
  async function verMensajes(alFinal) {
    const c = datos.get(abierto);
    if (!c) return;
    ultimaVentana = Date.now();
    const m = await api.mensajes(c.id);
    if (abierto !== c.id) return;
    // Una respuesta atrasada no debe pisar otra más nueva.
    if ((m.at(-1)?.id ?? 0) >= (c.mensajes?.at(-1)?.id ?? 0)) c.mensajes = m;
    dibujarMensajes(c, alFinal);
    const ult = c.mensajes.at(-1)?.id;
    if (conServidor && ult && !document.hidden && (c.sinLeer || ult > (c.leido || 0))) {
      await api.marcarLeido(c.id, ult);
      c.leido = ult; c.sinLeer = 0; await actualizar();
    }
  }
  const fallo = e => { el('chatError').textContent = e.message; };

  function guardarBorrador() { const c = datos.get(abierto); if (c) c.borrador = el('texto').value; }
  function abrir(id) {
    const c = datos.get(id);
    if (!c) return;
    guardarBorrador();
    abierto = id; ultimaTecla = 0; colapsados = colapsados.filter(i => i !== id); guardar(); el('chatError').textContent = ''; noEscribe();
    el('chatTitulo').textContent = c.nombre; el('texto').value = c.borrador;
    el('chatFoto').hidden = true; el('chatFoto').removeAttribute('src');
    fotoDe(c.otro).then(d => { if (d && abierto === id) { el('chatFoto').src = d; el('chatFoto').hidden = false; } });
    el('chatSeguridad').replaceChildren(...seguridad(c.otro, c.nombre));
    el('chatMenu').open = false;
    el('chat').hidden = false; document.body.classList.add('chatAbierto');
    el('chat').insertBefore(el('colapsados'), el('mensajes'));
    if (!history.state?.chat) history.pushState({chat: true}, '');
    ajustar(); dibujarColapsados(); dibujarMensajes(c, true);
    verMensajes(true).catch(fallo);
  }
  function ocultar() {
    abierto = null; noEscribe();
    el('chat').hidden = true; document.body.classList.remove('chatAbierto');
    el('mensajes').replaceChildren(); delete el('mensajes').dataset.marca; el('texto').value = '';
    document.body.append(el('colapsados'));
    dibujarColapsados();
  }
  const retroceder = () => { if (history.state?.chat) history.back(); };
  function volver() { if (!abierto) return; guardarBorrador(); ocultar(); retroceder(); }
  function colapsar() {
    if (!abierto) return;
    if (!colapsados.includes(abierto)) colapsados.push(abierto);
    guardar(); volver();
  }
  function quitar(id) {
    colapsados = colapsados.filter(i => i !== id); guardar();
    if (abierto === id) { ocultar(); retroceder(); decir('Ese chat ya no está disponible.'); }
    datos.delete(id);
  }

  let apagar = null;
  function noEscribe() { clearTimeout(apagar); el('escribiendo').textContent = ''; }
  function senal(canal, evento) {
    const c = [...datos.values()].find(x => x.canal === canal);
    if (!c) return;
    if (evento === 'escribe') {
      if (abierto !== c.id) return;
      el('escribiendo').textContent = 'escribiendo…';
      clearTimeout(apagar); apagar = setTimeout(noEscribe, 4000);
    } else if (evento === 'nuevo') {
      if (abierto === c.id) { noEscribe(); verMensajes().catch(() => {}); }
      actualizar().catch(() => {});
    }
  }

  // Avisos mientras la app siga activa. No incluyen nombres ni texto, por la pantalla bloqueada.
  const puedeAvisar = () => 'Notification' in window && 'serviceWorker' in navigator;
  const avisosActivos = () => puedeAvisar() && Notification.permission === 'granted';
  function estadoAvisos() {
    el('activarAvisos').hidden = !puedeAvisar() || Notification.permission !== 'default';
    el('estadoAvisos').textContent = !puedeAvisar() ? 'Este navegador no permite avisos desde esta página.'
      : avisosActivos() ? 'Avisos activados. Solo llegan mientras la app siga abierta, aunque sea en segundo plano, y el celular puede pausarla.'
      : Notification.permission === 'denied' ? 'Los avisos están bloqueados. Se habilitan desde los permisos del sitio en el navegador.' : '';
  }
  async function avisar() {
    if (!document.hidden) { navigator.vibrate?.(80); return; }
    if (!avisosActivos()) return;
    try {
      const r = await navigator.serviceWorker.ready;
      await r.showNotification('¿NosVemos?', {body: 'Tenés un mensaje nuevo.', tag: 'mensaje', renotify: true});
    } catch {}
  }
  const registrar = () => navigator.serviceWorker.register('sw.js').catch(() => {});

  // La ventana se ajusta al espacio visible cuando aparece el teclado.
  function ajustar() {
    const v = window.visualViewport;
    if (!v || !abierto) return;
    el('chat').style.height = v.height + 'px'; el('chat').style.top = v.offsetTop + 'px';
  }

  // Respaldo por consulta: más seguido si no hay tiempo real.
  function tic() {
    if (!datos.size) return;
    const ahora = Date.now();
    if (document.hidden) {
      if (avisosActivos() && conServidor && ahora - ultimaLista >= 30000) actualizar().catch(() => {});
      return;
    }
    const c = datos.get(abierto);
    if (c && ahora - ultimaVentana >= (tiempo.activo(c.canal) ? 20000 : 3500)) verMensajes().catch(fallo);
    const todos = [...datos.values()].every(x => tiempo.activo(x.canal));
    if (conServidor && ahora - ultimaLista >= (todos ? 45000 : 12000)) actualizar().catch(() => {});
  }

  function iniciar() {
    try { colapsados = JSON.parse(sessionStorage.getItem('nvch')) || []; } catch {}
    tiempo.configurar(api.urlTiempoReal, senal);
    el('volverChat').onclick = volver;
    el('colapsarChat').onclick = colapsar;
    addEventListener('popstate', () => { if (!history.state?.chat && abierto) { guardarBorrador(); ocultar(); } });
    window.visualViewport?.addEventListener('resize', ajustar);
    window.visualViewport?.addEventListener('scroll', ajustar);
    el('texto').oninput = () => {
      const c = datos.get(abierto);
      if (c && el('texto').value.trim() && Date.now() - ultimaTecla > 2500) { ultimaTecla = Date.now(); tiempo.escribir(c.canal); }
    };
    el('fChat').onsubmit = async e => {
      e.preventDefault();
      const c = datos.get(abierto), t = el('texto').value.trim(), b = el('enviar');
      if (!c || !t || b.disabled) return;
      b.disabled = true; el('chatError').textContent = '';
      try {
        await api.mensaje(c.id, t);
        ultimaTecla = 0; c.borrador = '';
        if (abierto === c.id) { el('texto').value = ''; await verMensajes(true); el('texto').focus(); }
      } catch (err) { fallo(err); }
      finally { b.disabled = false; }
    };
    el('activarAvisos').onclick = async () => {
      if (await Notification.requestPermission() === 'granted') await registrar();
      estadoAvisos();
    };
    if (avisosActivos()) registrar();
    estadoAvisos();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !datos.size) return;
      actualizar().catch(() => {});
      if (abierto) verMensajes().catch(fallo);
    });
    setInterval(tic, 1000);
  }
  function olvidar() { tiempo.cerrar(); datos.clear(); colapsados = []; fotosChat.clear(); try { sessionStorage.removeItem('nvch'); } catch {} }
  return {iniciar, actualizar, abrir, olvidar};
})();

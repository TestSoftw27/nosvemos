const $ = id => document.getElementById(id);
const GENEROS = ['Hombre','Mujer','Hombre Trans','Mujer Trans','No Binario'];
let perfil = null, cola = Promise.resolve(), ultimaGeo = 0, foto = {activa: false, datos: null}, fotoNueva = null;
let selfie = null;
const fotos = new Map(); // fotos ajenas ya pedidas, con su hora

for (const g of GENEROS) {
  $('genero').add(new Option(g, g));
  const l = document.createElement('label'), c = document.createElement('input');
  c.type = 'checkbox'; c.value = g; l.append(c, ' ' + g); $('interes').append(l);
}
const decir = t => { $('msg').textContent = t || ''; $('chatError').textContent = t || ''; };
// Ejecuta las acciones de a una y muestra los errores.
function hacer(f, silencioso) {
  cola = cola.then(async () => {
    if (!silencioso) decir('');
    try { await f(); } catch (e) { decir(e.message); }
  });
}
const visible = () => !!perfil?.visible_hasta && new Date(perfil.visible_hasta) > new Date();

const AYUDA_BLOQUEO = 'El permiso de ubicación está bloqueado y la app no puede abrir los ajustes. ' +
  'Android (Chrome): tocá el ícono a la izquierda de la dirección > Permisos > Ubicación > Permitir. ' +
  'iPhone: Ajustes > Privacidad y seguridad > Localización: activala y permitila para Safari; en Safari, menú de la página > Configuración del sitio web > Ubicación > Permitir. ' +
  'Los nombres pueden variar. Si abriste el enlace desde WhatsApp o Instagram, abrilo en Chrome o Safari. Después recargá la página.';

// Muestra el pedido de permiso del navegador, si todavía no se respondió.
function posicion() {
  return new Promise((ok, mal) => {
    if (!navigator.geolocation) return mal(new Error('Este navegador no permite obtener la ubicación.'));
    navigator.geolocation.getCurrentPosition(p => { $('ayudaGeo').textContent = 'Ubicación permitida.'; ok(p); }, e => {
      if (e.code === 1) $('ayudaGeo').textContent = AYUDA_BLOQUEO;
      mal(new Error(e.code === 1 ? 'No hay permiso de ubicación. Mirá los pasos debajo del botón "Permitir ubicación".'
        : 'No se pudo obtener tu ubicación. Activá la ubicación del celular y probá de nuevo.'));
    }, {enableHighAccuracy: true, timeout: 20000, maximumAge: 15000});
  });
}

// Pide la posición al celular y la envía; el redondeo definitivo lo hace el servidor.
async function ubicar() {
  if (!$('consGeo').checked) throw new Error('Para estar visible, marcá el consentimiento de ubicación.');
  const pos = await posicion();
  if (pos.coords.accuracy > 200) throw new Error('La ubicación es poco precisa. Activá el GPS y probá en un lugar abierto.');
  // Se redondea también acá para no enviar la posición exacta.
  const r = n => Math.round(n * 1000) / 1000;
  const aplicada = await api.ubicar(r(pos.coords.latitude), r(pos.coords.longitude), +$('radio').value, true);
  ultimaGeo = Date.now();
  if (aplicada === false) decir('Tu nueva posición se aplicará en un par de minutos.');
}

// Recorta al centro y reduce a 400 px. Al volver a dibujarla se descartan metadatos como el GPS.
async function reducir(archivo, entera) {
  const url = URL.createObjectURL(archivo), img = new Image();
  try { img.src = url; await img.decode(); }
  catch { throw new Error('No se pudo leer la imagen. Probá con una foto JPG o PNG.'); }
  finally { URL.revokeObjectURL(url); }
  const lado = Math.min(img.naturalWidth, img.naturalHeight);
  if (lado < 200) throw new Error('La foto es muy chica: necesita al menos 200 píxeles por lado.');
  const c = document.createElement('canvas'); c.width = c.height = Math.min(400, lado);
  let origen = [(img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado];
  if (entera) {
    const f = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    origen = [0, 0, img.naturalWidth, img.naturalHeight];
  }
  c.getContext('2d').drawImage(img, ...origen, 0, 0, c.width, c.height);
  for (const q of [0.8, 0.65, 0.5, 0.35]) { const d = c.toDataURL('image/jpeg', q); if (d.length <= (entera ? 150000 : 120000)) return d; }
  throw new Error('No se pudo reducir la foto. Probá con otra.');
}
function mostrarMiFoto(d) { $('miFoto').hidden = !d; if (d) $('miFoto').src = d; }
// Agrega la foto de otra persona cuando llega; se vuelve a pedir pasado un minuto.
function conFoto(elemento, id) {
  if (!foto.activa) return elemento;
  const img = document.createElement('img'); img.className = 'foto'; img.alt = 'Foto de perfil'; img.hidden = true;
  elemento.prepend(img);
  let c = fotos.get(id);
  if (!c || Date.now() - c.hora > 60000) { c = {hora: Date.now(), pedido: api.foto(id)}; fotos.set(id, c); }
  api.revisada(id).then(si => {
    if (!si) return;
    const m = document.createElement('strong'); m.textContent = '✓ Foto revisada'; img.after(m);
  }, () => {});
  c.pedido.then(d => { if (d) { img.src = d; img.hidden = false; } }, () => fotos.delete(id));
  return elemento;
}

// Estado de la revisión manual de la foto.
async function verRevision() {
  const v = perfil && foto.datos ? await api.miRevision() : null;
  $('bloqueRev').hidden = !v;
  if (!v) return;
  $('estadoRev').textContent = {
    'sin pedir': 'Podés pedir que comparemos tu foto con una selfie. No acredita identidad ni edad.',
    pedida: `Sacate una selfie y ${v.gesto}.`,
    pendiente: 'Selfie enviada: pendiente de revisión.',
    aprobada: 'Tu perfil muestra "Foto revisada".',
    rechazada: 'La revisión no fue aprobada. Podés intentar de nuevo una hora después.'
  }[v.estado];
  $('formRev').hidden = v.estado !== 'pedida';
  $('pedirRev').hidden = !['sin pedir','rechazada'].includes(v.estado);
  $('retirarRev').hidden = !['pendiente','aprobada'].includes(v.estado);
}
function limpiarSelfie() { selfie = null; $('selfie').value = ''; $('consRev').checked = false; $('vistaSelfie').hidden = true; $('vistaSelfie').removeAttribute('src'); }

function boton(texto, accion, sec) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = texto; if (sec) b.className = 'sec';
  if (accion) b.onclick = () => hacer(accion); else b.disabled = true;
  return b;
}
function fila(texto, ...botones) {
  const d = document.createElement('div'), p = document.createElement('p');
  d.className = 'fila'; p.textContent = texto; d.append(p, ...botones); return d;
}
const seguridad = (id, nombre) => [
  boton('Bloquear', async () => {
    if (!confirm(`¿Bloquear a ${nombre}? En esta etapa no se puede deshacer desde la app.`)) return;
    await api.bloquear(id); await refrescar();
  }, true),
  boton('Denunciar', async () => {
    const motivo = prompt(`Motivo de la denuncia contra ${nombre} (10 a 500 caracteres):`);
    if (motivo === null) return;
    if (motivo.trim().length < 10 || motivo.trim().length > 500) throw new Error('El motivo debe tener entre 10 y 500 caracteres.');
    await api.denunciar(id, motivo.trim()); decir('Denuncia registrada. Para urgencias, llamá al 911.');
  }, true)
];

// "Así me ven": reproduce con los datos guardados lo que reciben otras personas.
const rangoEdad = e => e < 25 ? '18 a 24' : e < 35 ? '25 a 34' : e < 45 ? '35 a 44' : '45 o más'; // igual que en el servidor
const nodo = (tipo, texto, clase) => {
  const e = document.createElement(tipo); if (texto != null) e.textContent = texto; if (clase) e.className = clase; return e;
};
async function verAsiMeVen() {
  $('asiMeVen').hidden = !perfil;
  if (!perfil) $('vistaPropia').hidden = true;
  $('asiMeVen').setAttribute('aria-expanded', !$('vistaPropia').hidden);
  $('asiMeVen').textContent = $('vistaPropia').hidden ? '👁 Así me ven' : 'Ocultar "Así me ven"';
  if ($('vistaPropia').hidden) return;
  const revisada = foto.datos ? await api.revisada(perfil.id).catch(() => false) : false;
  const geo = api.hayUbicacion();
  const tarjeta = (clase, ...lineas) => {
    const t = nodo('div', null, 'tarjeta');
    if (foto.datos) { const i = nodo('img', null, clase); i.alt = 'Tu foto'; i.src = foto.datos; t.append(i); }
    else if (foto.activa) t.append(nodo('p', 'Todavía no subiste una foto.'));
    t.append(...lineas); return t;
  };
  const marca = () => revisada ? [nodo('p', '✓ Foto revisada')] : [];
  const hasta = visible() ? new Date(perfil.visible_hasta).toLocaleTimeString('es-AR', {hour:'2-digit', minute:'2-digit'}) : null;
  const privados = nodo('dl');
  for (const [t, d] of [
    ['Correo', api.correo()],
    ['Edad exacta', `${perfil.edad} años (otros ven solo el rango)`],
    ['Interés en', perfil.interes.join(', ')],
    ['Edades que querés ver y que te vean', `de ${perfil.edad_min} a ${perfil.edad_max} años`],
    ...(geo ? [['Distancia máxima elegida en esta pantalla', $('radio').selectedOptions[0].text]] : []),
    ['Visibilidad', hasta ? `Visible hasta las ${hasta}` : 'Oculto/a'],
    ...($('bloqueRev').hidden ? [] : [['Revisión de foto', $('estadoRev').textContent]])
  ]) if (d) privados.append(nodo('dt', t), nodo('dd', d));
  const solo = nodo('div', null, 'privado');
  solo.append(nodo('h3', '🔒 Solo vos ves'),
    nodo('p', 'La app no le muestra estos datos a otras personas. El responsable puede acceder a ellos para administrarla.', 'nota'), privados);
  $('vistaPropia').replaceChildren(
    nodo('p', (hasta ? 'Ahora estás visible. ' : 'Ahora estás oculto/a: nadie nuevo te ve en "Personas visibles". Así te verían al activar la visibilidad. ') +
      'Se muestra lo último que guardaste.', 'nota'),
    nodo('h3', 'En "Personas visibles"'),
    tarjeta('grande', ...marca(), nodo('p', `${perfil.nombre} · ${perfil.genero} · ${rangoEdad(perfil.edad)} años · ${perfil.situacion}` +
      (geo ? ' · distancia aproximada (por rango)' : ''))),
    nodo('h3', 'En una solicitud'),
    tarjeta('grande', ...marca(), nodo('p', `${perfil.nombre} · ${perfil.genero}`)),
    nodo('h3', 'En el chat'),
    tarjeta('redonda', nodo('strong', perfil.nombre)),
    nodo('h3', 'Quién puede verte'),
    nodo('p', `Mientras estás visible: personas visibles cuyo género esté en tu "Interés en", que hayan marcado "${perfil.genero}" en el suyo, ` +
      `con edades compatibles en ambos sentidos${geo ? ', dentro de la distancia máxima de ambos' : ''} y sin bloqueos. ` +
      'Quienes ya tienen una solicitud con vos siguen viendo tu nombre, género y foto aunque te ocultes.'),
    nodo('p', 'Aunque no se muestren, quien te ve puede deducir que su género está entre tus intereses y su edad dentro de tu rango.', 'nota'),
    solo);
}

async function refrescar() {
  $('social').hidden = !perfil;
  $('consentimientos').hidden = !!perfil;
  document.querySelectorAll('.c').forEach(c => c.required = !perfil);
  if (!foto.activa) foto = await api.miFoto();
  $('bloqueFoto').hidden = !foto.activa;
  mostrarMiFoto(fotoNueva || foto.datos);
  await verRevision();
  if (!perfil) return verAsiMeVen();
  await api.revisarUbicacion();
  const geo = api.hayUbicacion();
  $('geo').hidden = !geo;
  $('notaGeo').textContent = geo ? 'La distancia es aproximada. Mantené la app abierta: tras 10 minutos sin actualizar dejás de aparecer.' : 'Distancia no disponible: la búsqueda por cercanía todavía no está activada.';
  $('visible').textContent = visible() ? 'Ocultarme' : 'Estar visible 60 minutos';
  await verAsiMeVen();
  $('estado').textContent = visible()
    ? 'Visible hasta las ' + new Date(perfil.visible_hasta).toLocaleTimeString('es-AR', {hour:'2-digit', minute:'2-digit'})
    : 'Estás oculto/a. Activá la visibilidad para ver a otras personas.';
  const [gente, sol] = await Promise.all([api.compatibles(), api.solicitudes()]);
  const conSolicitud = new Set(sol.map(s => s.otro));
  $('personas').replaceChildren(...gente.filter(p => !conSolicitud.has(p.id)).map(p =>
    conFoto(fila(`${p.nombre} · ${p.genero} · ${p.rango_edad} años · ${p.situacion}${p.distancia ? ' · ' + p.distancia : ''}`,
      boton('Enviar solicitud', async () => { await api.enviar(p.id); await refrescar(); }),
      ...seguridad(p.id, p.nombre)), p.id)));
  if (!$('personas').children.length) $('personas').textContent = 'No hay personas nuevas para mostrar.';
  $('solicitudes').replaceChildren(...sol.map(s => {
    const base = `${s.nombre} · ${s.genero} · `;
    const acciones = [];
    let texto;
    if (s.estado === 'aceptada') {
      texto = 'Solicitud aceptada';
      acciones.push(boton('Chatear', async () => { await chats.actualizar(sol); chats.abrir(s.id); }));
    }
    else if (!s.recibida) texto = 'Enviada, sin respuesta';
    else {
      texto = 'Te envió una solicitud';
      for (const [t, v] of [['Aceptar', true], ['Rechazar', false]])
        acciones.push(boton(t, async () => { await api.responder(s.id, v); await refrescar(); }, !v));
    }
    return conFoto(fila(base + texto, ...acciones, ...seguridad(s.otro, s.nombre)), s.otro);
  }));
  if (!sol.length) $('solicitudes').textContent = 'No tenés solicitudes.';
  await chats.actualizar(sol);
}

async function abrir() {
  perfil = await api.perfil();
  $('acceso').hidden = true; $('app').hidden = false;
  if (perfil) {
    for (const [id, k] of [['nombre','nombre'],['edad','edad'],['genero','genero'],['desde','edad_min'],['hasta','edad_max'],['situacion','situacion']]) $(id).value = perfil[k];
    document.querySelectorAll('#interes input').forEach(c => c.checked = perfil.interes.includes(c.value));
  }
  await refrescar();
}
$('fAcceso').onsubmit = e => {
  e.preventDefault();
  const crear = e.submitter?.value === 'crear';
  hacer(async () => {
    await api[crear ? 'crear' : 'entrar']($('correo').value.trim(), $('clave').value);
    $('clave').value = ''; await abrir();
  });
};
$('fPerfil').onsubmit = e => {
  e.preventDefault();
  hacer(async () => {
    const interes = [...document.querySelectorAll('#interes input:checked')].map(c => c.value);
    if (!interes.length) throw new Error('Elegí al menos una opción en "Interés en:".');
    const d = {nombre: $('nombre').value.trim(), edad: +$('edad').value, genero: $('genero').value, interes,
      edad_min: +$('desde').value, edad_max: +$('hasta').value, situacion: $('situacion').value};
    if (d.nombre.length < 2) throw new Error('El nombre necesita al menos 2 caracteres.');
    if (d.edad_min > d.edad_max) throw new Error('Revisá el rango de edad.');
    if (foto.activa && !foto.datos && !fotoNueva) throw new Error('Subí una foto de perfil: es obligatoria.');
    if (fotoNueva && !$('consFoto').checked) throw new Error('Marcá el consentimiento de la foto.');
    perfil = await api.guardar(d, !perfil);
    if (fotoNueva) {
      await api.guardarFoto(fotoNueva);
      limpiarSelfie(); foto.datos = fotoNueva; fotoNueva = null; $('archivo').value = ''; $('consFoto').checked = false;
    }
    await refrescar(); decir('Perfil guardado.');
  });
};
$('asiMeVen').onclick = () => hacer(async () => {
  $('vistaPropia').hidden = !$('vistaPropia').hidden; await verAsiMeVen();
});
$('archivo').onchange = () => hacer(async () => {
  fotoNueva = null; mostrarMiFoto(foto.datos);
  const f = $('archivo').files[0]; if (!f) return;
  fotoNueva = await reducir(f); mostrarMiFoto(fotoNueva);
  decir('Marcá el consentimiento de la foto y tocá "Guardar perfil".');
});
$('pedirRev').onclick = () => hacer(async () => { limpiarSelfie(); await api.pedirGesto(); await verRevision(); });
$('retirarRev').onclick = () => hacer(async () => { await api.retirarRevision(); await verRevision(); });
$('selfie').onchange = () => hacer(async () => {
  selfie = null; $('vistaSelfie').hidden = true;
  const f = $('selfie').files[0]; if (!f) return;
  selfie = await reducir(f, true); $('vistaSelfie').src = selfie; $('vistaSelfie').hidden = false;
});
$('enviarSelfie').onclick = () => hacer(async () => {
  if (!selfie) throw new Error('Primero sacá o elegí la selfie.');
  if (!$('consRev').checked) throw new Error('Marcá el consentimiento de la selfie.');
  await api.enviarSelfie(selfie); limpiarSelfie(); await verRevision();
});
$('visible').onclick = () => hacer(async () => {
  const activar = !visible();
  if (activar) await api.revisarUbicacion();
  if (activar && api.hayUbicacion()) $('geo').hidden = false;
  if (activar && api.hayUbicacion()) await ubicar();
  perfil = await api.visibilidad(activar); await refrescar();
});
const reubicar = async () => { if (api.hayUbicacion() && visible() && $('consGeo').checked) await ubicar(); await refrescar(); };
$('permitir').onclick = () => hacer(async () => {
  await posicion(); decir('Permiso listo. Marcá el consentimiento y tocá "Estar visible".');
});
$('radio').onchange = () => hacer(reubicar);
// Retirar el consentimiento oculta a la persona y borra su ubicación.
$('consGeo').onchange = () => hacer(async () => {
  if (!$('consGeo').checked && visible()) perfil = await api.visibilidad(false);
  await refrescar();
});
$('actualizar').onclick = () => hacer(reubicar);
$('salir').onclick = () => hacer(async () => {
  if (visible()) try { await api.visibilidad(false); } catch {}
  await api.salir(); chats.olvidar(); location.reload(); });
$('borrar').onclick = () => hacer(async () => {
  if (!confirm('¿Borrar tu cuenta, perfil y solicitudes? No se puede deshacer.')) return;
  await api.borrar(); chats.olvidar(); location.reload();
});
setInterval(() => {
  if (perfil && !document.hidden) hacer(async () => {
    // Solo se reubica sola si el consentimiento sigue marcado en esta pantalla.
    if (api.hayUbicacion() && visible() && $('consGeo').checked && Date.now() - ultimaGeo > 55000) await ubicar();
    await refrescar();
  }, true);
}, 30000);

$('aviso').textContent = api.aviso;
chats.iniciar();
hacer(async () => { await api.iniciar(); if (api.conSesion()) await abrir(); });

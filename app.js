const $ = id => document.getElementById(id);
const GENEROS = ['Hombre','Mujer','Hombre Trans','Mujer Trans','No Binario'];
let perfil = null, cola = Promise.resolve();

for (const g of GENEROS) {
  $('genero').add(new Option(g, g));
  const l = document.createElement('label'), c = document.createElement('input');
  c.type = 'checkbox'; c.value = g; l.append(c, ' ' + g); $('interes').append(l);
}
const decir = t => $('msg').textContent = t || '';
// Ejecuta las acciones de a una y muestra los errores.
function hacer(f, silencioso) {
  cola = cola.then(async () => {
    if (!silencioso) decir('');
    try { await f(); } catch (e) { decir(e.message); }
  });
}
const visible = () => !!perfil?.visible_hasta && new Date(perfil.visible_hasta) > new Date();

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

async function refrescar() {
  $('social').hidden = !perfil;
  $('consentimientos').hidden = !!perfil;
  document.querySelectorAll('.c').forEach(c => c.required = !perfil);
  if (!perfil) return;
  $('visible').textContent = visible() ? 'Ocultarme' : 'Estar visible 60 minutos';
  $('estado').textContent = visible()
    ? 'Visible hasta las ' + new Date(perfil.visible_hasta).toLocaleTimeString('es-AR', {hour:'2-digit', minute:'2-digit'})
    : 'Estás oculto/a. Activá la visibilidad para ver a otras personas.';
  const [gente, sol] = await Promise.all([api.compatibles(), api.solicitudes()]);
  const conSolicitud = new Set(sol.map(s => s.otro));
  $('personas').replaceChildren(...gente.filter(p => !conSolicitud.has(p.id)).map(p =>
    fila(`${p.nombre} · ${p.genero} · ${p.rango_edad} años · ${p.situacion}`,
      boton('Enviar solicitud', async () => { await api.enviar(p.id); await refrescar(); }),
      ...seguridad(p.id, p.nombre))));
  if (!$('personas').children.length) $('personas').textContent = 'No hay personas nuevas para mostrar.';
  $('solicitudes').replaceChildren(...sol.map(s => {
    const base = `${s.nombre} · ${s.genero} · `;
    const acciones = [];
    let texto;
    if (s.estado === 'aceptada') texto = 'Solicitud aceptada (todavía no hay chat)';
    else if (!s.recibida) texto = 'Enviada, sin respuesta';
    else {
      texto = 'Te envió una solicitud';
      for (const [t, v] of [['Aceptar', true], ['Rechazar', false]])
        acciones.push(boton(t, async () => { await api.responder(s.id, v); await refrescar(); }, !v));
    }
    return fila(base + texto, ...acciones, ...seguridad(s.otro, s.nombre));
  }));
  if (!sol.length) $('solicitudes').textContent = 'No tenés solicitudes.';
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
    perfil = await api.guardar(d, !perfil); await refrescar(); decir('Perfil guardado.');
  });
};
$('visible').onclick = () => hacer(async () => { perfil = await api.visibilidad(!visible()); await refrescar(); });
$('actualizar').onclick = () => hacer(refrescar);
$('salir').onclick = () => hacer(async () => { await api.salir(); location.reload(); });
$('borrar').onclick = () => hacer(async () => {
  if (!confirm('¿Borrar tu cuenta, perfil y solicitudes? No se puede deshacer.')) return;
  await api.borrar(); location.reload();
});
setInterval(() => { if (perfil && !document.hidden) hacer(refrescar, true); }, 30000);

$('aviso').textContent = api.aviso;
hacer(async () => { await api.iniciar(); if (api.conSesion()) await abrir(); });

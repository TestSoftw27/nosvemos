// Tiempo real de Supabase por WebSocket (protocolo 1.0.0), sin librerías.
// Por estos canales solo pasan señales vacías ("nuevo", "escribe"), nunca el texto de los mensajes.
const tiempo = (() => {
  let ws = null, url = '', ref = 0, latido = null, reintento = null, espera = 2000;
  let deseados = new Set(), alRecibir = () => {};
  const unidos = new Set(), pedidos = new Map(); // canal -> hora del pedido
  const uniones = new Map(); // topic -> referencia de la unión
  const topico = c => 'realtime:chat:' + c;
  const mandar = (topic, event, payload) => {
    if (ws?.readyState !== 1) return;
    const r = String(++ref);
    if (event === 'phx_join') uniones.set(topic, r);
    ws.send(JSON.stringify({topic, event, payload, ref: r, join_ref: uniones.get(topic) || null}));
  };
  function unir() {
    if (ws?.readyState !== 1) return;
    for (const c of deseados) {
      if (unidos.has(c) || Date.now() - (pedidos.get(c) || 0) < 30000) continue;
      pedidos.set(c, Date.now());
      mandar(topico(c), 'phx_join', {config: {broadcast: {ack: false, self: false}, presence: {key: ''}, private: false}});
    }
  }
  function soltar() { unidos.clear(); pedidos.clear(); uniones.clear(); clearInterval(latido); }
  function conectar() {
    clearTimeout(reintento); reintento = null;
    if (ws || !deseados.size) return;
    let s;
    try { s = new WebSocket(url); } catch { return; }
    ws = s;
    s.onopen = () => {
      espera = 2000; unir();
      latido = setInterval(() => { mandar('phoenix', 'heartbeat', {}); unir(); }, 20000);
    };
    s.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      const c = [...deseados].find(x => topico(x) === m.topic);
      if (!c) return;
      if (m.event === 'phx_reply' && m.payload?.status === 'ok') {
        if (!unidos.has(c)) { unidos.add(c); alRecibir(c, 'nuevo'); } // recupera lo perdido sin conexión
      } else if (m.event === 'phx_error' || m.event === 'phx_close') unidos.delete(c);
      else if (m.event === 'broadcast') alRecibir(c, m.payload?.event);
    };
    s.onclose = () => {
      if (ws !== s) return;
      ws = null; soltar();
      reintento = setTimeout(conectar, espera); espera = Math.min(espera * 2, 60000);
    };
  }
  function cerrar() { const s = ws; ws = null; soltar(); clearTimeout(reintento); s?.close(); }
  return {
    configurar: (direccion, f) => { url = direccion; alRecibir = f; },
    canales: lista => {
      const nuevos = new Set(lista);
      for (const c of deseados) if (!nuevos.has(c)) { mandar(topico(c), 'phx_leave', {}); unidos.delete(c); pedidos.delete(c); }
      deseados = nuevos;
      if (!deseados.size) return cerrar();
      if (!ws && !reintento) conectar(); else unir();
    },
    activo: c => unidos.has(c),
    escribir: c => { if (unidos.has(c)) mandar(topico(c), 'broadcast', {type: 'broadcast', event: 'escribe', payload: {}}); },
    cerrar: () => { deseados = new Set(); cerrar(); }
  };
})();

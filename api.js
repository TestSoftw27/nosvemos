// Etapa 1: simulación en memoria. Nada se envía ni se guarda.
const api = (() => {
  let yo = null, sol = [], bloq = new Set();
  const gente = [
    {id:'a', nombre:'Alex (ficticio)', genero:'Hombre', rango_edad:'25 a 34', situacion:'Tomar un café'},
    {id:'s', nombre:'Sam (ficticia)', genero:'Mujer', rango_edad:'25 a 34', situacion:'Solo charlar'}
  ];
  const ver = () => yo?.visible_hasta ? gente.filter(p => yo.interes.includes(p.genero) && !bloq.has(p.id)) : [];
  return {
    aviso: 'SIMULACIÓN: no ingreses datos reales. Nada se guarda ni se envía.',
    iniciar: async () => {}, conSesion: () => false,
    crear: async () => {}, entrar: async () => {}, salir: async () => {}, borrar: async () => {},
    perfil: async () => yo,
    guardar: async d => (yo = {...yo, ...d}),
    visibilidad: async on => (yo = {...yo, visible_hasta: on ? new Date(Date.now() + 3600000).toISOString() : null}),
    compatibles: async () => ver(),
    solicitudes: async () => sol.filter(s => !bloq.has(s.otro)),
    enviar: async id => { const p = gente.find(x => x.id === id); sol.push({id, otro:id, nombre:p.nombre, genero:p.genero, estado:'pendiente', recibida:false}); },
    responder: async () => {}, bloquear: async id => { bloq.add(id); }, denunciar: async () => {}
  };
})();

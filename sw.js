// Solo sirve para mostrar avisos y volver a la app al tocarlos. No guarda datos ni intercepta pedidos.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({type: 'window', includeUncontrolled: true}).then(v =>
    v.length ? v[0].focus() : clients.openWindow('./index.html')));
});

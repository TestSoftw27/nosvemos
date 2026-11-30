# NosVemos (prototipo)

App de citas por cercanía en la que cada persona decide cuándo y ante quién se muestra.

## Probar la demo
Abrí `demo.html` en un navegador (demo con ubicación simulada).
`index.html` es la app de prueba con registro y solicitudes (ver `supabase/GUIA.md`). Usa personas ficticias y no recolecta datos.

## Incluye
- Visibilidad apagada por defecto y con vencimiento (30 o 60 minutos).
- Filtros recíprocos de edad y distancia (300 m a 2 km), mostrada en rangos.
- Lugar público como filtro **opcional**.
- "Mi género" e "Interés en:" con coincidencia en ambos sentidos.
- Carga local de fotos y elección de la foto visible.
- Vista "así te ven", solicitud de contacto y bloqueo.

## La demo no incluye
Registro real, validación de identidad y edad, servidor, base de datos, geolocalización,
chat ni denuncias. La demo no es para usuarios reales. La app de prueba usa ubicación aproximada (tras ejecutar `supabase/ubicacion.sql`), incluye chat de texto (`supabase/chat.sql`) con lista, no leídos y tiempo real (`supabase/chat2.sql`), usa una foto obligatoria (`supabase/fotos.sql`), revisión opcional con selfie (`supabase/verificacion.sql`),
no verifica identidad ni edad.

## Antes de una versión real
- Verificación de identidad y mayoría de edad.
- Consentimiento expreso; derechos de acceso, rectificación y supresión (Ley 25.326, Argentina).
- Cálculo de distancia en el servidor, protección contra triangulación y sin historial de ubicaciones.
- Denuncias con revisión humana.
- Revisión legal (datos sensibles y no discriminación) y de las políticas de las tiendas.
- Verificar marca y dominio del nombre.

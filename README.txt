Entre Nubes v0.28

App publicada: https://francoromo.github.io/entre-nubes/
El ingreso requiere una cuenta de Supabase Auth con perfil activo en usuarios. Al abrir la app se comprueba la sesión guardada y se entra directamente si sigue vigente.

Instalación desde el navegador

- iPhone: abrir la app en Safari, tocar Compartir, elegir Agregar a pantalla de inicio, activar Abrir como app web si aparece y tocar Agregar.
- Android: abrir la app en Chrome, tocar ⋮, elegir Instalar app o Agregar a la pantalla de inicio y confirmar.

Reservas y cobros

- En Configuración → Recordatorios de alquiler, activá las notificaciones en este dispositivo y elegí 24 horas antes o una hora fija del día anterior, hora de Córdoba. En iPhone, abrí la app desde su ícono en la pantalla de inicio.

- En Nueva reserva, marcá Bloquear período y elegí cuándo empieza y termina. El bloqueo impide confirmar reservas que se solapen con ese horario. Podés editarlo o quitarlo desde el día marcado en el calendario.

- El listado abre en Mes visible y sigue al calendario. Elegí Todos para consultar la agenda completa y Hoy para volver al calendario del mes actual. Tocá un día para revisar sus eventos y usá Editar para modificar una reserva.
- El botón WhatsApp en el listado abre el chat del cliente. Ingresá el teléfono con código de área o en formato internacional.
- En Estadísticas, el gráfico distingue los cobros por mes de pago y los saldos de reservas confirmadas por mes del evento.
- Tocá un servicio del catálogo para editar su nombre, precio normal, precio en combo, horas incluidas, tarifa por hora extra, stock o disponibilidad. El precio en combo es opcional y se aplica cuando la reserva incluye dos servicios distintos. Las reservas guardadas conservan su cotización al cambiar únicamente la fecha, el traslado u otros datos.
- En la ficha del servicio, activá Personalizable y fijá su costo por unidad. Al reservar, elegí cuántas unidades se personalizan. El costo se muestra separado del descuento por combo y la reserva conserva el importe acordado.
- El ícono ✦ junto al servicio activa la personalización en el formulario y señala los servicios ya personalizados en la agenda.
- En Configuración, ajustá el precio, el stock y los minutos entre eventos. La base rechaza cambios que excedan la capacidad de reservas confirmadas.
- En Configuración, Bloquear reservas superpuestas permite activar o desactivar el bloqueo por ocupación simultánea. Con el bloqueo desactivado se siguen validando el horario y el stock de cada reserva.
- En Configuración > Localidades, agregá destinos, actualizá el costo de traslado o quitá destinos del catálogo. Volver a agregar una localidad quitada la reactiva. Al elegir una localidad en una reserva, se propone su tarifa vigente. La tarifa de una reserva existente se conserva al abrirla.
- En una reserva nueva, abrí Agregar seña inicial para registrar el monto, la fecha y el medio de pago. Al guardar con seña, la reserva queda confirmada. En reservas existentes, Ver y registrar cobros muestra el historial, el importe recibido y el saldo.
- Para corregir un cobro guardado, tocá Editar junto al cobro, cambiá la fecha o el importe y guardá. El saldo se recalcula automáticamente.
- Para eliminar un cobro duplicado, tocá Borrar junto a ese cobro y confirmá. Se actualizan el total cobrado y el saldo de la reserva.
- Registrar un cobro confirma una consulta como reserva. Si falta el horario o se agotó la disponibilidad, la consulta permanece abierta y el cobro no se registra.
- Las reservas confirmadas muestran Pendiente sin cobros, Señado con un cobro parcial o Pagado con el saldo cubierto. A partir del día siguiente a la fecha del evento pasan a En deuda si queda saldo o a Completado si está cubierto. Se usa la fecha de Córdoba, Argentina.
- Cancelar conserva el registro. Borrar lo elimina definitivamente junto con sus servicios y cobros asociados.
- La app requiere conexión para iniciar sesión, sincronizar y guardar los cambios.

Entorno de pruebas

Servir por HTTPS o localhost. Para probar, usar una copia de app.js con la URL y la clave publicable de entre-nubes-test. El esquema base debe existir antes de aplicar las migraciones de disponibilidad, stock, margen y precios en combo.

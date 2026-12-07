Entre Nubes v0.7

App publicada: https://francoromo.github.io/entre-nubes/
El ingreso requiere una cuenta de Supabase Auth con perfil activo en usuarios.

Instalación desde el navegador

- iPhone: abrir la app en Safari, tocar Compartir, elegir Agregar a pantalla de inicio, activar Abrir como app web si aparece y tocar Agregar.
- Android: abrir la app en Chrome, tocar ⋮, elegir Instalar app o Agregar a la pantalla de inicio y confirmar.

Reservas y cobros

- Cargá o editá las reservas desde la agenda o el listado. Se puede elegir la cantidad de cada servicio.
- En Configuración, ajustá el precio, el stock y los minutos entre eventos. La base rechaza cambios que excedan la capacidad de reservas confirmadas.
- Guardá la reserva antes de registrar un cobro. Al volver a abrirla, Ver y registrar cobros muestra el historial, el importe recibido y el saldo.
- Las reservas confirmadas muestran Pendiente sin cobros, Señado con un cobro parcial o Pagado con el saldo cubierto. A partir del día siguiente a la fecha del evento pasan a En deuda si queda saldo o a Completado si está cubierto. Se usa la fecha de Córdoba, Argentina.
- Cancelar conserva el registro. Borrar lo elimina definitivamente junto con sus servicios y cobros asociados.
- La app requiere conexión para iniciar sesión, sincronizar y guardar los cambios.

Entorno de pruebas

Servir por HTTPS o localhost. Para probar, usar una copia de app.js con la URL y la clave publicable de entre-nubes-test. El esquema base debe existir antes de aplicar las migraciones de disponibilidad, stock y margen. Los combos quedan pendientes.

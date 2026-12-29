/* Entre Nubes PWA - prototipo de agenda mensual. Datos locales de prueba. */
const supabaseConfig={url:"https://vzgj arrojogvdmcivxzx.supabase.co".replace(" ",""),key:"sb_publishable_LdlKF3QE3NHWjHvWECishA_ELYlFe99"};
const db=window.supabase?.createClient(supabaseConfig.url,supabaseConfig.key);
const hasCloud=!!db;
let services=[],bookings=[],payments=[],localities=[],editingId=null,authorized=false;
let blockedPeriods = [];
const marginKey = "minutos_entre_eventos";
const overlapKey = "bloquear_superposiciones";
let marginMinutes = 60;
let blockOverlaps = true;
let refreshTask;
let calendarDate=new Date();calendarDate.setDate(1);
let showAllBookings = false;
function load(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}
function save(){}
const $=id=>document.getElementById(id);
const currency = new Intl.NumberFormat("es-AR", {
 style: "currency", currency: "ARS", minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const money = value => currency.format(Number(value) || 0);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const dateLabel=s=>s?new Date(s+"T12:00:00").toLocaleDateString("es-AR",{day:"2-digit",month:"2-digit",year:"numeric"}):"";
const dayTitle = date => new Date(date + "T12:00:00").toLocaleDateString("es-AR", {
 weekday: "long", day: "numeric", month: "long", year: "numeric",
});
function nextDate(date) {
 const next = new Date(date + "T12:00:00");
 next.setDate(next.getDate() + 1);
 return iso(next);
}
function periodsOnDay(date) {
 const start = date + "T00:00:00";
 const end = nextDate(date) + "T00:00:00";
 return blockedPeriods.filter(period => period.inicio < end && period.fin > start);
}
function periodDateLabel(value) {
 return dateLabel(value.slice(0, 10)) + " " + value.slice(11, 16);
}
const businessDate = new Intl.DateTimeFormat("es-AR", {
 timeZone: "America/Argentina/Cordoba", year: "numeric", month: "2-digit", day: "2-digit",
});
function todayAtBusiness() {
 const parts = Object.fromEntries(businessDate.formatToParts(new Date()).map(({type, value}) => [type, value]));
 return [parts.year, parts.month, parts.day].join("-");
}
$("todayLabel").textContent=new Date().toLocaleDateString("es-AR",{weekday:"long",day:"numeric",month:"long"}).toUpperCase();
$("connectionStatus").innerHTML=`<span class="dot"></span><span>${hasCloud?"Sin conectar":"Modo de prueba · datos en este dispositivo"}</span>`;
function switchSection(section){
 document.querySelectorAll(".tab").forEach(t=>t.classList.toggle("active",t.dataset.section===section));
 ["reservas","configuracion","estadisticas"].forEach(x=>$(x+"Section").classList.toggle("hidden",x!==section));
 const m={reservas:["Reservas","Agenda mensual y detalle de alquileres."],configuracion:["Configuración","Administrá los servicios y precios."],estadisticas:["Estadísticas","Conocé cómo evoluciona Entre Nubes."]}[section];
 $("pageTitle").textContent=m[0];$("pageSubtitle").textContent=m[1];$("newBookingBtn").classList.toggle("hidden",section!=="reservas");
 if(section==="estadisticas")renderStats();
 if(section==="configuracion")loadReminderSettings();
}
document.querySelectorAll(".tab").forEach(t=>t.onclick=()=>switchSection(t.dataset.section));
$("newBookingBtn").onclick=()=>openBooking();
$("prevMonth").onclick=()=>{calendarDate.setMonth(calendarDate.getMonth()-1);renderAgenda()};
$("nextMonth").onclick=()=>{calendarDate.setMonth(calendarDate.getMonth()+1);renderAgenda()};
$("todayMonth").onclick=()=>{calendarDate=new Date();calendarDate.setDate(1);setBookingScope(false);renderAgenda()};
$("closeDialog").onclick=$("cancelDialog").onclick=()=> {
 if (!savingBooking) $("bookingDialog").close();
};
$("bookingDialog").addEventListener("cancel", event => {
 if (savingBooking) event.preventDefault();
});
const dayDialog = $("calendarDayDialog");
dayDialog.addEventListener("close", () => {
 if (authorized && !dayDialog.open) $("calendarGrid").querySelector(`[data-date="${dayDialog.dataset.date}"]`)?.focus();
});
$("calendarGrid").onclick = event => {
 const day = event.target.closest("[data-date]");
 if (!day) return;
 dayDialog.dataset.date = day.dataset.date;
 renderCalendarDay();
 dayDialog.showModal();
 dayDialog.scrollTop = 0;
};
$("calendarDayEvents").onclick = event => {
 const edit = event.target.closest("[data-day-edit]");
 if (edit) openBooking(edit.dataset.dayEdit);
 const editPeriod = event.target.closest("[data-period-edit]");
 if (editPeriod) {
   const period = blockedPeriods.find(item => item.id === editPeriod.dataset.periodEdit);
   if (period) openBooking(null, period);
 }
};
function renderAgenda() {
 renderCalendar();
 renderTable();
 if (dayDialog.open) renderCalendarDay();
}
function render(){save();renderAgenda();renderServices();renderLocalities();renderStats()}
function chronological(a,b){return a.date.localeCompare(b.date)||(a.time||"99:99").localeCompare(b.time||"99:99")||a.id.localeCompare(b.id)}
function renderCalendar(){
 const y=calendarDate.getFullYear(),m=calendarDate.getMonth(),first=new Date(y,m,1),offset=(first.getDay()+6)%7;
 const days=new Date(y,m+1,0).getDate(),prevDays=new Date(y,m,0).getDate();
 $("calendarMonthTitle").textContent=calendarDate.toLocaleDateString("es-AR",{month:"long",year:"numeric"});
 const cells=[];
 const cellCount = Math.ceil((offset + days) / 7) * 7;
 for(let i=0;i<cellCount;i++){
  let d,monthOffset=0;
  if(i<offset){d=prevDays-offset+i+1;monthOffset=-1}
  else if(i>=offset+days){d=i-offset-days+1;monthOffset=1}
  else d=i-offset+1;
  const dt=new Date(y,m+monthOffset,d),key=iso(dt),dayBookings=bookings.filter(b=>b.date===key);
  const events=dayBookings.filter(b=>b.status==="Reserva").sort(chronological);
  const isToday=key===iso(new Date()),isCurrent=monthOffset===0;
  const eventHTML=events.slice(0,3).map(b=>`<span class="calendar-event"><b>${modelMarkup(b)}</b><span>${esc(b.time)} · ${esc(b.client)}</span></span>`).join("");
  const blocked = periodsOnDay(key).length > 0;
  const blockLabel = blocked ? '<span class="calendar-block">Bloqueado</span>' : "";
  const count = dayBookings.length === 1 ? "1 evento" : dayBookings.length + " eventos";
  cells.push(`<button type="button" class="calendar-day ${isCurrent?"":"outside"} ${events.length?"occupied":""} ${isToday?"today":""} ${blocked?"blocked":""}" data-date="${key}" aria-label="${esc(dayTitle(key))}, ${count}${blocked?", con período bloqueado":""}" aria-haspopup="dialog"${isToday?' aria-current="date"':""}><span class="day-number">${d}</span><span class="day-events">${blockLabel}${eventHTML}${events.length>3?`<small>+${events.length-3} más</small>`:""}</span></button>`);
 }
 $("calendarGrid").innerHTML=cells.join("");
}
function serviceName(id) { return services.find(service => service.id === id)?.name || id; }
function modelMarkup(booking) {
 const personalized = new Set(booking.lines.filter(line => line.cantidad_personalizada > 0).map(line => line.servicio_id));
 return booking.items.map(id => `<span class="booking-service"><span class="booking-service-name">${esc(serviceName(id))}</span>${personalized.has(id)
   ? ' <span class="customization-badge" role="img" aria-label="Personalizado" title="Personalizado">✦</span>'
   : ""}</span>`).join(" + ") || "Sin modelo";
}
function paymentStatus(booking, today) {
 if (booking.status !== "Reserva") return "";
 const paid = Math.round(booking.paid * 100);
 const total = Math.round(booking.total * 100);
 const balance = total - paid;
 if (booking.date < today) return balance > 0 ? "En deuda" : "Completado";
 if (balance <= 0) return "Pagado";
 return paid > 0 ? "Señado" : "Pendiente";
}
function bookingStatusMarkup(booking, today) {
 const payment = paymentStatus(booking, today);
 return `<div class="booking-statuses"><span class="status ${esc(booking.status)}">${esc(booking.status)}</span>${payment ? `<span class="status payment-status" data-payment-status="${payment}">${payment}</span>` : ""}</div>`;
}
function renderCalendarDay() {
 const date = dayDialog.dataset.date;
 const events = bookings.filter(booking => booking.date === date).sort(chronological);
 const blocks = periodsOnDay(date).map(period => `<article class="day-booking day-block">
   <h3>Período bloqueado</h3>
   <p>${esc(periodDateLabel(period.inicio))} a ${esc(periodDateLabel(period.fin))}</p>
   ${period.descripcion ? `<p class="day-booking-notes">${esc(period.descripcion)}</p>` : ""}
   <div class="day-booking-footer">
     <button type="button" class="tiny-button" data-period-edit="${esc(period.id)}">Editar bloqueo</button>
   </div>
 </article>`).join("");
 const today = todayAtBusiness();
 $("calendarDayTitle").textContent = dayTitle(date);
 const eventCards = events.map(booking => {
   const address = [booking.venue, booking.location].filter(Boolean).map(esc).join(" · ");
   const duration = booking.duration || 3;
   return `<article class="day-booking">
     <div class="day-booking-heading">
       <div><p class="day-booking-time">${esc(booking.time || "Sin horario")} · ${duration} ${duration === 1 ? "hora" : "horas"}</p>
       <h3>${esc(booking.client)}</h3></div>
       ${bookingStatusMarkup(booking, today)}
     </div>
     <p class="day-booking-services">${modelMarkup(booking)}</p>
     ${address ? `<p>${address}</p>` : ""}
     ${booking.phone ? `<p>Tel. ${esc(booking.phone)}</p>` : ""}
     ${booking.notes ? `<p class="day-booking-notes">${esc(booking.notes)}</p>` : ""}
     <div class="day-booking-footer">
       <div><span>Total <strong>${money(booking.total)}</strong></span><span>Saldo <strong>${money(Math.max(0, booking.total - booking.paid))}</strong></span></div>
       <button type="button" class="tiny-button" data-day-edit="${esc(booking.id)}" aria-label="Editar reserva de ${esc(booking.client)}">Editar</button>
     </div>
   </article>`;
 }).join("");
 $("calendarDayEvents").innerHTML = (blocks + eventCards) || '<p class="empty">No hay eventos para este día.</p>';
}
function whatsappNumber(phone) {
 const value = String(phone ?? "").trim();
 if (!/^\+?[\d\s().-]+$/.test(value)) return "";
 const digits = value.replace(/\D/g, "");
 if (value.startsWith("+") || digits.startsWith("00")) {
   const international = digits.replace(/^00/, "");
   return /^[1-9]\d{7,14}$/.test(international) ? international : "";
 }
 if (/^54(?:9\d{10}|\d{10})$/.test(digits)) return digits;
 const national = digits.replace(/^0/, "").replace(/^(\d{2,4})15(\d+)$/, (number, area, line) =>
   area.length + line.length === 10 ? area + line : number);
 return /^[1-9]\d{9}$/.test(national) ? "549" + national : "";
}
function renderTable(){
 const filter = $("statusFilter").value;
 const today = todayAtBusiness();
 const month = iso(calendarDate).slice(0, 7);
 const rows = bookings.filter(booking => (showAllBookings || booking.date.startsWith(month + "-"))
   && (filter === "todos" || booking.status === filter)).sort(chronological);
 $("bookingListTitle").textContent = showAllBookings ? "Todas las reservas" : "Reservas del mes";
 const emptyMessage = "No hay registros" + (filter === "todos" ? "" : " con este estado")
   + (showAllBookings ? "" : " en este mes") + ".";
 $("bookingCount").textContent = rows.length === 1 ? "1 registro" : rows.length + " registros";
 $("bookingTableBody").innerHTML = rows.length ? rows.map(b => {
   const phone = whatsappNumber(b.phone);
   return `<tr data-booking="${esc(b.id)}">
     <td class="model-cell">${modelMarkup(b)}</td><td>${dateLabel(b.date)}</td>
     <td><button type="button" class="client-edit" data-edit="${esc(b.id)}">${esc(b.client)} ✎</button><small>${esc(b.birthdayName || "")}${b.age ? " · " + b.age + " años" : ""}</small></td>
     <td>${esc(b.phone)}</td><td>${b.duration || 3}</td><td>${esc(b.time)}</td><td>${esc(b.location)}</td><td>${esc(b.venue)}</td>
     <td>${money(b.paid)}</td><td><b>${money(b.total)}</b></td><td>${money(b.discount)}</td>
     <td><b>${money(Math.max(0,b.total-b.paid))}</b></td>
     <td>${bookingStatusMarkup(b, today)}</td>
     <td class="notes-cell">${esc(b.notes)}</td>
     <td><div class="row-actions">
       ${phone ? `<a class="tiny-button whatsapp-link" href="https://wa.me/${phone}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp de ${esc(b.client)}">WhatsApp</a>` : ""}
       <button type="button" class="tiny-button" data-edit="${esc(b.id)}">Editar</button>
       ${b.status !== "Cancelada" ? `<button type="button" class="tiny-button" data-cancel="${esc(b.id)}">Cancelar</button>` : ""}
       <button type="button" class="tiny-button delete-booking" data-delete="${esc(b.id)}">Borrar</button>
     </div></td>
   </tr>`;
 }).join("") : `<tr><td colspan="15" class="empty">${emptyMessage}</td></tr>`;
 document.querySelectorAll("[data-booking]").forEach(x=>x.onclick=e=>{if(!e.target.closest("button, a"))openBooking(x.dataset.booking)});
 document.querySelectorAll("[data-edit]").forEach(x=>x.onclick=()=>openBooking(x.dataset.edit));
 document.querySelectorAll("[data-cancel]").forEach(button => button.onclick = () => {
   if (confirm("¿Cancelar este registro?")) {
     mutate(async () => check(await db.from("reservas").update({estado: "Cancelada"}).eq("id", button.dataset.cancel).select("id").single()));
   }
 });
 document.querySelectorAll("[data-delete]").forEach(button => button.onclick = () => {
   const booking = bookings.find(item => item.id === button.dataset.delete);
   if (!booking || !confirm("¿Borrar definitivamente el registro de " + booking.client + "? También se borrarán sus servicios y cobros asociados.")) return;
   mutate(async () => check(await db.from("reservas").delete().eq("id", booking.id).select("id").single()));
 });
}
$("statusFilter").onchange = renderTable;
function setBookingScope(all) {
 showAllBookings = all;
 $("bookingScope").querySelectorAll("[data-booking-scope]").forEach(option => {
   option.setAttribute("aria-pressed", String((option.dataset.bookingScope === "all") === all));
 });
}
$("bookingScope").onclick = event => {
 const button = event.target.closest("[data-booking-scope]");
 if (!button) return;
 setBookingScope(button.dataset.bookingScope === "all");
 renderTable();
};
function renderServices(){
 const list = $("serviceList");
 const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.service : null;
 list.innerHTML = services.map(service => `
   <button type="button" class="service-row service-card" data-service="${esc(service.id)}" aria-label="Editar servicio ${esc(service.name)}">
     <span class="service-name">
       <strong>${esc(service.name)}</strong>
       <small>${service.hours} h incluidas · ${money(service.extra)} por hora extra</small>
       <small>Stock ${service.stock} · ${service.active ? "Activo" : "Inactivo"}</small>
     </span>
     <span class="service-cost">
       <strong>${money(service.price)}</strong>
       ${service.comboPrice == null ? "" : `<small>${money(service.comboPrice)} en combo</small>`}
     </span>
     <span class="service-chevron" aria-hidden="true">›</span>
   </button>`).join("") || '<p class="empty">Todavía no hay servicios.</p>';
 if (focusedId) focusService(focusedId);
}

function focusService(id) {
 const button = id ? $("serviceList").querySelector('[data-service="' + CSS.escape(id) + '"]') : $("addService");
 button?.focus({preventScroll: true});
}

const marginInput = $("marginForm").elements.minutes;
const overlapToggle = $("overlapToggle");
function configFeedback(id, message, error = false) {
 const status = $(id);
 status.textContent = message;
 status.classList.toggle("form-error", error);
}

const serviceDialog = $("serviceDialog");
const serviceForm = $("serviceForm");
const saveService = $("saveService");
let editingService;

function syncServiceCustomization() {
 const fields = serviceForm.elements;
 fields.customPrice.disabled = !fields.customizable.checked;
}
serviceForm.elements.customizable.onchange = syncServiceCustomization;

function openService(service) {
 editingService = service;
 serviceForm.reset();
 if (service) {
   const fields = serviceForm.elements;
   fields.name.value = service.name;
   fields.price.value = service.price;
   fields.comboPrice.value = service.comboPrice ?? "";
   fields.hours.value = service.hours;
   fields.extra.value = service.extra;
   fields.stock.value = service.stock;
   fields.active.checked = service.active;
   fields.customizable.checked = service.customizable;
   fields.customPrice.value = service.customPrice;
 }
 syncServiceCustomization();
 $("serviceTitle").textContent = service ? "Editar servicio" : "Agregar servicio";
 configFeedback("serviceFeedback", "");
 serviceDialog.showModal();
}

$("addService").onclick = () => openService();
$("serviceList").onclick = event => {
 const button = event.target.closest("[data-service]");
 const service = services.find(item => item.id === button?.dataset.service);
 if (service) openService(service);
};

function closeService() {
 if (!saveService.disabled) serviceDialog.close();
}
$("closeService").onclick = $("cancelService").onclick = closeService;
serviceDialog.addEventListener("cancel", event => {
 if (saveService.disabled) event.preventDefault();
});
serviceDialog.addEventListener("close", () => {
 if (authorized) focusService(editingService?.id);
});

serviceForm.onsubmit = async event => {
 event.preventDefault();
 const fields = serviceForm.elements;
 const values = {
   nombre: fields.name.value.trim(),
   precio_base: fields.price.valueAsNumber,
   precio_combo: fields.comboPrice.value === "" ? null : fields.comboPrice.valueAsNumber,
   horas_incluidas: fields.hours.valueAsNumber,
   precio_hora_extra: fields.extra.valueAsNumber,
   cantidad_disponible: fields.stock.valueAsNumber,
   activo: fields.active.checked,
   personalizable: fields.customizable.checked,
   precio_personalizacion: fields.customizable.checked ? fields.customPrice.valueAsNumber : editingService?.customPrice ?? 0,
 };
 if (!values.nombre) {
   configFeedback("serviceFeedback", "Ingresá el nombre del servicio.", true);
   fields.name.focus();
   return;
 }
 const current = editingService;
 const before = current && {
   nombre: current.name, precio_base: current.price, precio_combo: current.comboPrice,
   horas_incluidas: current.hours, precio_hora_extra: current.extra,
   cantidad_disponible: current.stock, activo: current.active,
   personalizable: current.customizable, precio_personalizacion: current.customPrice,
 };
 const changes = before
   ? Object.fromEntries(Object.entries(values).filter(([field, value]) => value !== before[field]))
   : values;
 if (!Object.keys(changes).length) {
   serviceDialog.close();
   return;
 }
 configFeedback("serviceFeedback", "");
 saveService.disabled = true;
 try {
   const saved = await mutate(async () => {
     if (!current) {
       check(await db.from("servicios").insert(values));
       return;
     }
     let request = db.from("servicios").update(changes).eq("id", current.id);
     for (const field of Object.keys(changes)) {
       request = before[field] === null ? request.is(field, null) : request.eq(field, before[field]);
     }
     if (!check(await request.select("id").maybeSingle())) {
       throw new Error("El servicio cambió mientras lo editabas. Volvé a abrir su ficha.");
     }
   }, message => configFeedback("serviceFeedback", message, true));
   if (saved) {
     serviceDialog.close();
     configFeedback("configFeedback", current ? "Cambios guardados." : "Servicio agregado.");
   }
 } finally {
   saveService.disabled = false;
 }
};

marginInput.oninput = () => { marginInput.dataset.dirty = "true"; };
$("marginForm").onsubmit = async event => {
 event.preventDefault();
 const minutes = marginInput.valueAsNumber;
 const saved = await mutate(async () => {
   check(await db.from("configuracion").upsert({clave: marginKey, valor: minutes}, {onConflict: "clave"})
     .select("valor").single());
   marginMinutes = minutes;
 }, message => configFeedback("marginFeedback", message, true));
 delete marginInput.dataset.dirty;
 marginInput.value = marginMinutes;
 if (saved) configFeedback("marginFeedback", "Margen guardado.");
};

overlapToggle.onchange = async () => {
 const enabled = overlapToggle.checked;
 overlapToggle.disabled = true;
 try {
   const saved = await mutate(async () => {
     check(await db.from("configuracion").upsert(
       {clave: overlapKey, valor: enabled}, {onConflict: "clave"}
     ).select("valor").single());
     blockOverlaps = enabled;
   }, message => configFeedback("overlapFeedback", message, true));
   if (saved) configFeedback("overlapFeedback", enabled ? "Bloqueo activado." : "Bloqueo desactivado.");
 } finally {
   overlapToggle.checked = blockOverlaps;
   overlapToggle.disabled = false;
 }
};

function renderLocalities() {
 const list = $("localityList");
 if (authorized && list.contains(document.activeElement) && document.activeElement.matches("input")) return;
 list.innerHTML = localities.filter(place => place.activo).map(place => `
   <form class="locality-row" data-locality="${esc(place.id)}">
     <strong>${esc(place.nombre)}</strong>
     <label>Traslado (ARS)<input type="number" name="cost" inputmode="decimal" min="0" max="9999999999.99" step="0.01" value="${place.costo_traslado}" required aria-label="Traslado a ${esc(place.nombre)}"></label>
     <button class="secondary-button" type="submit">Guardar</button>
     <button class="tiny-button" type="button" data-remove-locality>Quitar</button>
   </form>`).join("") || '<p class="empty">Todavía no hay localidades activas.</p>';
}

const localityError = message => configFeedback("localityFeedback", message, true);
async function updateLocality(id, fields, message) {
 const saved = await mutate(async () => {
   check(await db.from("localidades").update(fields).eq("id", id).select("id").single());
 }, localityError);
 if (saved) configFeedback("localityFeedback", message);
}

$("localityList").onsubmit = event => {
 event.preventDefault();
 const form = event.target;
 updateLocality(form.dataset.locality, {costo_traslado: form.elements.cost.valueAsNumber}, "Traslado actualizado.");
};

$("localityList").onclick = event => {
 const button = event.target.closest("[data-remove-locality]");
 if (!button) return;
 updateLocality(button.closest("[data-locality]").dataset.locality, {activo: false}, "Localidad quitada del catálogo.");
};

$("localityForm").onsubmit = async event => {
 event.preventDefault();
 const form = event.target;
 const nombre = form.elements.localityName.value.trim();
 const costo_traslado = form.elements.localityCost.valueAsNumber;
 if (!nombre) {
   localityError("Ingresá el nombre de la localidad.");
   return;
 }
 const current = localities.find(place => place.nombre.localeCompare(nombre, "es-AR", {sensitivity: "base"}) === 0);
 if (current?.activo) {
   localityError("Esa localidad ya está en el catálogo.");
   return;
 }
 const saved = await mutate(async () => {
   const result = current
     ? await db.from("localidades").update({costo_traslado, activo: true}).eq("id", current.id).select("id").single()
     : await db.from("localidades").insert({nombre, costo_traslado});
   check(result);
 }, localityError);
 if (saved) {
   form.reset();
   configFeedback("localityFeedback", "Localidad agregada.");
 }
};

const bookingLocality = $("bookingLocality");
const manualLocality = "otra";
function loadBookingLocalities(location) {
 const offered = localities.filter(place => place.activo);
 bookingLocality.replaceChildren(
   new Option("Elegí localidad", ""),
   ...offered.map(place => new Option(place.nombre, place.id)),
   new Option("Otra localidad", manualLocality)
 );
 const savedPlace = offered.find(place => place.nombre === location);
 bookingLocality.value = savedPlace?.id ?? (location ? manualLocality : "");
 $("otherLocality").classList.toggle("hidden", bookingLocality.value !== manualLocality);
}

bookingLocality.onchange = () => {
 const fields = $("bookingForm").elements;
 const place = localities.find(item => item.id === bookingLocality.value);
 $("otherLocality").classList.toggle("hidden", bookingLocality.value !== manualLocality);
 fields.location.value = place?.nombre ?? "";
 fields.transport.value = place?.costo_traslado ?? 0;
 updateQuote();
};
function renderChoices(lines = []) {
 const selected = new Map(lines.map(line => [line.servicio_id, line]));
 $("serviceChoices").innerHTML = services.filter(service => service.active || selected.has(service.id)).map(service => {
   const previous = selected.get(service.id);
   const quantity = previous?.cantidad;
   const customized = previous?.cantidad_personalizada ?? 0;
   const fee = customized ? previous.precio_personalizacion : service.customPrice;
   const canCustomize = service.customizable || customized;
   return `<div class="choice">
     <div class="choice-controls">
       <label><input type="checkbox" name="items" value="${esc(service.id)}" ${quantity ? "checked" : ""}>${esc(service.name)} · ${money(service.price)}</label>
       ${canCustomize ? `
         <label class="customization-icon-toggle hidden" id="customization-${esc(service.id)}" data-limit="${service.customizable ? "" : customized}" title="Personalizar · ${money(fee)} por unidad">
           <input type="checkbox" id="customize-${esc(service.id)}" aria-label="Personalizar ${esc(service.name)}" ${customized ? "checked" : ""}>
           <span class="customization-glyph" aria-hidden="true">✦</span>
         </label>` : ""}
     </div>
     <input aria-label="Unidades de ${esc(service.name)}" id="quantity-${esc(service.id)}" class="choice-quantity" type="number" inputmode="numeric" min="1" max="2147483647" step="1" required value="${quantity ?? 1}" ${quantity ? "" : "disabled"}>
     ${canCustomize ? `<input class="choice-quantity hidden" type="number" inputmode="numeric" id="custom-quantity-${esc(service.id)}" aria-label="Unidades a personalizar de ${esc(service.name)}" min="1" step="1" value="${customized || 1}" required disabled>` : ""}
   </div>`;
 }).join("");
 $("serviceChoices").querySelectorAll('[name="items"]').forEach(syncCustomizationChoice);
}
function quantityInput(id) { return $("quantity-" + id); }
function customQuantityInput(id) { return $("custom-quantity-" + id); }
function syncCustomizationChoice(checkbox) {
 const id = checkbox.value;
 const label = $("customization-" + id);
 if (!label) return;
 const toggle = $("customize-" + id);
 const input = customQuantityInput(id);
 const units = quantityInput(id).valueAsNumber || 1;
 const limit = label.dataset.limit === "" ? units : Math.min(units, Number(label.dataset.limit));
 const showQuantity = checkbox.checked && toggle.checked && limit > 1;
 label.classList.toggle("hidden", !checkbox.checked);
 toggle.disabled = !checkbox.checked;
 input.max = limit;
 if (input.valueAsNumber > limit) input.value = limit;
 if (limit === 1) input.value = 1;
 input.disabled = !showQuantity;
 input.classList.toggle("hidden", !showQuantity);
}
$("serviceChoices").addEventListener("input", event => {
 const checkbox = event.target.closest(".choice").querySelector('[name="items"]');
 quantityInput(checkbox.value).disabled = !checkbox.checked;
 syncCustomizationChoice(checkbox);
 updateQuote();
});
function chosen(){return [...document.querySelectorAll('[name="items"]:checked')].map(i=>i.value)}
function calc(items,hours,discount){let t=0;items.forEach(id=>{let s=services.find(x=>x.id===id);if(s)t+=s.price+Math.max(0,hours-s.hours)*s.extra});return Math.max(0,t-(+discount||0))}
const initialPaymentDetails = $("initialPaymentDetails");
let initialPaymentId;
let statusBeforeInitialPayment;
let savingBooking = false;
let editingPeriod;
let periodAttempt;

function setPeriodMode(enabled) {
 ++quoteSeq;
 const fields = $("bookingForm").elements;
 $("periodFields").disabled = !enabled;
 $("periodFields").classList.toggle("hidden", !enabled);
 $("reservationFields").disabled = enabled;
 $("reservationFields").classList.toggle("hidden", enabled);
 $("bookingModalTitle").textContent = enabled
   ? (editingPeriod ? "Editar bloqueo" : "Bloquear período")
   : (editingId ? "Editar registro" : "Nueva reserva");
 $("saveBooking").textContent = enabled ? "Guardar bloqueo" : "Guardar registro";
 $("deletePeriod").classList.toggle("hidden", !editingPeriod);
 $("periodFeedback").textContent = "";
 if (enabled) {
   if (!fields.periodStartDate.value) {
     const date = fields.date.value || todayAtBusiness();
     fields.periodStartDate.value = date;
     fields.periodStartTime.value = "00:00";
     fields.periodEndDate.value = nextDate(date);
     fields.periodEndTime.value = "00:00";
   }
   $("saveBooking").disabled = savingBooking;
 } else updateQuote();
}

function syncInitialPayment(fields) {
 const hasDeposit = !editingId && Number(fields.initialAmount.value) > 0;
 fields.initialPaymentDate.required = hasDeposit;
 if (hasDeposit && !fields.status.disabled) {
   statusBeforeInitialPayment = fields.status.value;
   fields.status.value = "Reserva";
 }
 if (!hasDeposit && fields.status.disabled) fields.status.value = statusBeforeInitialPayment;
 fields.status.disabled = hasDeposit;
}
function openBooking(id, period = null){
 if($("bookingDialog").open)return;
 editingId=id||null;const b=bookings.find(x=>x.id===id),f=$("bookingForm");f.reset();$("bookingModalTitle").textContent=b?"Editar registro":"Nueva reserva";
 for(const k of ["id","client","phone","birthdayName","age","date","time","duration","status","location","venue","discount","transport","paid","notes"])f.elements[k].value=b?.[k]??({time:"16:00",duration:3,status:"Reserva",discount:0,transport:0,paid:0}[k]??"");
 loadBookingLocalities(b?.location);
 initialPaymentId = undefined;
 editingPeriod = period;
 periodAttempt = undefined;
 $("periodModeLabel").classList.toggle("hidden", Boolean(id || period));
 $("periodMode").checked = Boolean(period);
 if (period) {
   f.elements.periodStartDate.value = period.inicio.slice(0, 10);
   f.elements.periodStartTime.value = period.inicio.slice(11, 16);
   f.elements.periodEndDate.value = period.fin.slice(0, 10);
   f.elements.periodEndTime.value = period.fin.slice(11, 16);
   f.elements.periodDescription.value = period.descripcion;
 }
 initialPaymentDetails.open = false;
 initialPaymentDetails.classList.toggle("hidden", Boolean(editingId));
 f.elements.status.disabled = false;
 f.elements.initialPaymentDate.value = todayAtBusiness();
 syncInitialPayment(f.elements);
 $("bookingDetails").open = false;
 $("openPayments").classList.toggle("hidden", !b);
 activeQuote = undefined;
 renderChoices(b?.lines);setPeriodMode(Boolean(period));$("bookingDialog").showModal();
 $("bookingDialog").querySelector(".booking-main").scrollTop = 0;
}
$("bookingForm").addEventListener("invalid", event => {
 if ($("bookingDetails").contains(event.target)) $("bookingDetails").open = true;
 if (initialPaymentDetails.contains(event.target)) initialPaymentDetails.open = true;
}, true);
$("periodMode").onchange = event => setPeriodMode(event.target.checked);

async function writeBlockedPeriod(operation) {
 if (savingBooking) return;
 savingBooking = true;
 $("saveBooking").disabled = true;
 $("deletePeriod").disabled = true;
 $("periodFeedback").textContent = "";
 try {
   const saved = await mutate(operation, message => { $("periodFeedback").textContent = message; });
   if (saved) $("bookingDialog").close();
 } finally {
   savingBooking = false;
   $("saveBooking").disabled = false;
   $("deletePeriod").disabled = false;
 }
}

async function saveBlockedPeriod(fields) {
 const inicio = fields.periodStartDate.value + "T" + fields.periodStartTime.value;
 const fin = fields.periodEndDate.value + "T" + fields.periodEndTime.value;
 if (fin <= inicio) {
   $("periodFeedback").textContent = "La fecha y hora de fin deben ser posteriores al inicio.";
   return;
 }
 const values = {inicio, fin, descripcion: fields.periodDescription.value.trim()};
 await writeBlockedPeriod(async () => {
   const table = db.from("periodos_bloqueados");
   if (editingPeriod) {
     check(await table.update(values).eq("id", editingPeriod.id).select("id").single());
   } else {
     periodAttempt ??= crypto.randomUUID();
     check(await table.upsert({id: periodAttempt, ...values}, {onConflict: "id", ignoreDuplicates: true}));
   }
   calendarDate = new Date(inicio.slice(0, 10) + "T12:00:00");
   calendarDate.setDate(1);
 });
}

$("deletePeriod").onclick = () => {
 if (!editingPeriod || !confirm("¿Quitar este bloqueo y volver a habilitar ese horario?")) return;
 const id = editingPeriod.id;
 writeBlockedPeriod(async () => {
   check(await db.from("periodos_bloqueados").delete().eq("id", id).select("id").single());
 });
};

const paymentDialog = $("paymentDialog");
const paymentForm = $("paymentForm");
const paymentColumns = "id,reserva_id,monto,fecha_pago,metodo,observaciones";
let paymentAttempt;
let editingPayment;

function renderPaymentSummary(booking) {
 const rows = payments.filter(payment => payment.reserva_id === booking.id)
   .sort((a,b) => b.fecha_pago.localeCompare(a.fecha_pago) || b.id.localeCompare(a.id));
 booking.paid = rows.reduce((sum, payment) => sum + Number(payment.monto), 0);
 $("paymentClient").textContent = booking.client;
 $("paymentNotice").classList.toggle("hidden", Boolean(editingPayment) || booking.status !== "Consulta");
 $("paymentReceived").textContent = money(booking.paid);
 $("paymentBalance").textContent = money(Math.max(0, booking.total - booking.paid));
 $("bookingForm").elements.paid.value = booking.paid;
 $("paymentList").innerHTML = rows.map(payment => `<li class="payment-entry">
   <div><strong>${money(payment.monto)}</strong> · ${dateLabel(payment.fecha_pago)} · ${esc(payment.metodo)}${payment.observaciones ? " · " + esc(payment.observaciones) : ""}</div>
   <div class="payment-entry-actions">
     <button type="button" class="tiny-button" data-edit-payment="${esc(payment.id)}" aria-label="Editar cobro de ${money(payment.monto)} del ${dateLabel(payment.fecha_pago)}">Editar</button>
     <button type="button" class="tiny-button" data-delete-payment="${esc(payment.id)}" aria-label="Borrar cobro de ${money(payment.monto)} del ${dateLabel(payment.fecha_pago)}">Borrar</button>
   </div>
 </li>`).join("")
   || "<li>Todavía no hay cobros registrados.</li>";
}

function setPaymentMode(payment = undefined) {
 editingPayment = payment;
 paymentAttempt = undefined;
 paymentForm.reset();
 paymentForm.elements.amount.value = payment?.monto ?? "";
 paymentForm.elements.paymentDate.value = payment?.fecha_pago ?? iso(new Date());
 $("savePayment").textContent = payment ? "Guardar cambios" : "Registrar cobro";
 $("paymentMethodField").classList.toggle("hidden", Boolean(payment));
 $("paymentMemoField").classList.toggle("hidden", Boolean(payment));
 $("cancelPaymentEdit").classList.toggle("hidden", !payment);
 const booking = bookings.find(item => item.id === editingId);
 $("paymentNotice").classList.toggle("hidden", Boolean(payment) || booking?.status !== "Consulta");
 configFeedback("paymentFeedback", "");
}

async function refreshPaymentHistory(bookingId) {
 await refresh().catch(() => {});
 const booking = bookings.find(item => item.id === bookingId);
 if (paymentDialog.open && editingId === bookingId && booking) renderPaymentSummary(booking);
}

async function deletePayment(payment) {
 if (!confirm("¿Borrar el cobro de " + money(payment.monto) + " del " + dateLabel(payment.fecha_pago) + "?")) return;
 const submit = $("savePayment");
 submit.disabled = true;
 try {
   const removed = await mutate(async () => {
     const result = check(await db.from("pagos").delete()
       .eq("id", payment.id).eq("reserva_id", payment.reserva_id)
       .eq("monto", payment.monto).eq("fecha_pago", payment.fecha_pago)
       .select("id").maybeSingle());
     if (!result) {
       await refreshPaymentHistory(payment.reserva_id);
       throw new Error("El cobro cambió o ya fue borrado. Revisá el historial.");
     }
     payments = payments.filter(item => item.id !== payment.id);
   }, message => configFeedback("paymentFeedback", message, true));
   if (!removed || !paymentDialog.open || editingId !== payment.reserva_id) return;
   if (editingPayment?.id === payment.id) setPaymentMode();
   const booking = bookings.find(item => item.id === editingId);
   if (booking) renderPaymentSummary(booking);
   configFeedback("paymentFeedback", "Cobro borrado.");
 } finally {
   submit.disabled = false;
 }
}

$("paymentList").onclick = event => {
 const button = event.target.closest("[data-edit-payment], [data-delete-payment]");
 if (!button || $("savePayment").disabled) return;
 const id = button.dataset.deletePayment ?? button.dataset.editPayment;
 const payment = payments.find(item => item.id === id && item.reserva_id === editingId);
 if (!payment) return;
 if (button.dataset.deletePayment) { deletePayment(payment); return; }
 setPaymentMode(payment);
 paymentForm.elements.amount.focus();
};
$("cancelPaymentEdit").onclick = () => {
 if (!$("savePayment").disabled) setPaymentMode();
};

$("openPayments").onclick = () => {
 const booking = bookings.find(item => item.id === editingId);
 if (!booking) return;
 setPaymentMode();
 renderPaymentSummary(booking);
 paymentDialog.showModal();
};
$("closePayments").onclick = () => paymentDialog.close();
paymentDialog.addEventListener("close", () => {
 if ($("bookingDialog").open) updateQuote();
});

paymentForm.onsubmit = async event => {
 event.preventDefault();
 const previous = editingPayment;
 const bookingId = editingId;
 const startedAsConsultation = !previous && bookings.find(booking => booking.id === bookingId)?.status === "Consulta";
 const fields = new FormData(paymentForm);
 const changes = {
   monto: Number(fields.get("amount")),
   fecha_pago: fields.get("paymentDate"),
 };
 $("savePayment").disabled = true;
 try {
   const committed = await mutate(async () => {
     let saved;
     if (previous) {
       saved = check(await db.from("pagos").update(changes)
         .eq("id", previous.id).eq("reserva_id", bookingId)
         .eq("monto", previous.monto).eq("fecha_pago", previous.fecha_pago)
         .select(paymentColumns).maybeSingle());
       if (!saved) {
         await refreshPaymentHistory(bookingId);
         throw new Error("El cobro cambió mientras lo editabas. Volvé a abrirlo.");
       }
     } else {
       const values = {
         ...changes, reserva_id: bookingId, metodo: fields.get("method"),
         observaciones: fields.get("memo").trim() || null,
       };
       const signature = JSON.stringify(values);
       if (paymentAttempt?.signature !== signature) paymentAttempt = {id: crypto.randomUUID(), signature};
       const id = paymentAttempt.id;
       saved = check(await db.from("pagos").upsert({id, ...values}, {onConflict: "id", ignoreDuplicates: true})
         .select(paymentColumns).maybeSingle())
         ?? check(await db.from("pagos").select(paymentColumns).eq("id", id).single());
     }
     payments = payments.filter(payment => payment.id !== saved.id);
     payments.push(saved);
   }, message => configFeedback("paymentFeedback", message, true));
   if (!committed || editingId !== bookingId) return;
   const booking = bookings.find(item => item.id === bookingId);
   const confirmed = startedAsConsultation && booking?.status === "Reserva";
   if (confirmed && $("bookingDialog").open) $("bookingForm").elements.status.value = "Reserva";
   if (paymentDialog.open && booking) {
     setPaymentMode();
     renderPaymentSummary(booking);
     const message = previous ? "Cobro actualizado."
       : confirmed ? "Cobro registrado. Consulta confirmada como reserva." : "Cobro registrado.";
     configFeedback("paymentFeedback", message);
   }
 } finally {
   $("savePayment").disabled = false;
 }
};
let quoteSeq = 0;
let activeQuote;
let displayedQuote;

function bookingLines(items, hours) {
 const old = bookings.find(booking => booking.id === editingId);
 return items.map(id => {
   const service = services.find(item => item.id === id);
   const previous = old?.lines.find(line => line.servicio_id === id);
   const price = previous && old.duration === hours
     ? Number(previous.precio_unitario)
     : service.price + Math.max(0, hours - service.hours) * service.extra;
   const customized = $("customize-" + id)?.checked ? customQuantityInput(id).valueAsNumber : 0;
   return {servicio_id: id, cantidad: quantityInput(id).valueAsNumber, precio_unitario: price, cantidad_personalizada: customized};
 });
}

function renderQuote(fields, quote) {
 const total = Math.max(0, Number(quote.subtotal) + Number(fields.transport.value) - Number(fields.discount.value));
 const paid = editingId ? Number(fields.paid.value) : Number(fields.initialAmount.value);
 const savings = Number(quote.descuento_combo);
 $("quoteTotal").textContent = money(total);
 $("quoteBalance").textContent = money(Math.max(0, total - paid));
 $("quotePaid").textContent = money(paid);
 $("quotePaidLabel").textContent = editingId ? "Cobrado" : "Seña inicial";
 $("quotePaidRow").classList.toggle("hidden", paid <= 0);
 $("quoteCombo").textContent = "−" + money(savings);
 $("quoteComboRow").classList.toggle("hidden", savings <= 0);
 $("quoteCustomization").textContent = money(quote.personalizacion);
 $("quoteCustomizationRow").classList.toggle("hidden", !Object.keys(quote.servicios_personalizados ?? {}).length);
}

function updateQuote() {
 if ($("periodMode").checked) return;
 const fields = $("bookingForm").elements;
 const items = chosen();
 const hours = fields.duration.valueAsNumber;
 const seq = ++quoteSeq;
 const availability = $("availabilityMessage");
 const priceStatus = $("quoteStatus");
 const saveButton = $("saveBooking");
 displayedQuote = undefined;
 priceStatus.textContent = "";
 $("retryQuote").classList.add("hidden");
 availability.textContent = "Seleccioná fecha, horario y servicios.";
 saveButton.disabled = savingBooking;
 if (!items.length || !fields.duration.validity.valid || items.some(id => !quantityInput(id).validity.valid || customQuantityInput(id)?.validity.valid === false)) {
   renderQuote(fields, {subtotal: 0, descuento_combo: 0});
   if (items.length) availability.textContent = "Revisá las horas y las cantidades.";
   return;
 }

 const lines = bookingLines(items, hours);
 const params = {p_servicios: lines, p_duracion: hours, p_reserva_id: editingId};
 const key = JSON.stringify(params);
 if (activeQuote?.key !== key) {
   activeQuote = {key, result: db.rpc("cotizar_combos", params).then(check)};
 }
 $("quoteComboRow").classList.add("hidden");
 $("quoteCustomizationRow").classList.add("hidden");
 $("quoteTotal").textContent = "Calculando…";
 $("quoteBalance").textContent = "—";
 saveButton.disabled = true;
 activeQuote.result.then(quote => {
   if (seq !== quoteSeq) return;
   displayedQuote = quote;
   renderQuote(fields, quote);
   saveButton.disabled = savingBooking;
 }).catch(() => {
   if (seq !== quoteSeq) return;
   activeQuote = undefined;
   $("quoteTotal").textContent = "—";
   priceStatus.textContent = "No se pudo calcular el precio. Volvé a intentar.";
   $("retryQuote").classList.remove("hidden");
 });

 const date = fields.date.value;
 const time = fields.time.value;
 if (!date || !time) return;
 const start = Date.parse(date + "T" + time + "Z");
 const end = start + hours * 3600000;
 if (blockedPeriods.some(period => Date.parse(period.inicio + "Z") < end
     && Date.parse(period.fin + "Z") > start)) {
   availability.textContent = "El horario coincide con un período bloqueado. La reserva no podrá confirmarse.";
   return;
 }
 availability.textContent = "Consultando disponibilidad…";
 Promise.all(lines.map(line => db.rpc("disponibilidad", {
   p_servicio_id: line.servicio_id, p_fecha: date, p_hora: time,
   p_duracion: hours, p_reserva_id: editingId,
 }))).then(results => {
   if (seq !== quoteSeq) return;
   if (results.some(result => result.error)) {
     availability.textContent = "No se pudo comprobar disponibilidad";
     return;
   }
   const exceedsStock = lines.some(line => {
     const service = services.find(item => item.id === line.servicio_id);
     return !service?.active || line.cantidad > service.stock;
   });
   if (exceedsStock) {
     availability.textContent = "Hay servicios sin stock suficiente para esta reserva.";
   } else if (results.some((result, index) => result.data < lines[index].cantidad)) {
     availability.textContent = blockOverlaps ? "Hay servicios sin disponibilidad"
       : "Hay superposición. El bloqueo está desactivado.";
   } else {
     availability.textContent = "Servicios disponibles según la consulta";
   }
 });
}
$("retryQuote").onclick = updateQuote;
function timeOverlap(t1,d1,t2,d2){const min=t=>{let [h,m]=t.split(":").map(Number);return h*60+m};let a=min(t1),b=min(t2);return a<b+d2*60&&b<a+d1*60}
["duration","discount","transport","paid","date","time"].forEach(n=>$("bookingForm").elements[n].addEventListener("input",updateQuote));
$("bookingForm").elements.initialAmount.addEventListener("input", event => {
 syncInitialPayment(event.target.form.elements);
 if (displayedQuote) renderQuote(event.target.form.elements, displayedQuote);
});
$("bookingForm").onsubmit=async e=>{
 if (savingBooking) { e.preventDefault(); return; }
 if ($("periodMode").checked) {
   e.preventDefault();
   await saveBlockedPeriod(e.target.elements);
   return;
 }
 e.preventDefault();const f=e.target.elements,items=chosen();if(!items.length)return alert("Seleccioná servicios");
 if (!displayedQuote) return alert("Esperá a que se calcule el precio.");
 const data={cliente:f.client.value,telefono:f.phone.value,cumpleanero:f.birthdayName.value,edad:f.age.value,fecha:f.date.value,hora_inicio:f.time.value,duracion:+f.duration.value,estado:f.status.value,localidad:f.location.value,direccion:f.venue.value,descuento:+f.discount.value,traslado:+f.transport.value,observaciones:f.notes.value};
 data.aplicar_combos = true;
 data.subtotal_cotizado = displayedQuote.subtotal;
 const lines = bookingLines(items, data.duracion);
 const id = editingId;
 const amount = id ? 0 : Number(f.initialAmount.value);
 const depositDate = f.initialPaymentDate.value;
 const depositMethod = f.initialMethod.value;
 savingBooking = true;
 $("saveBooking").disabled = true;
 try {
   await mutate(async () => {
     const params = {p_datos: data, p_servicios: lines};
     if (amount > 0) {
       initialPaymentId ??= crypto.randomUUID();
       check(await db.rpc("guardar_reserva_con_sena", {
         ...params, p_pago_id: initialPaymentId, p_monto: amount,
         p_fecha_pago: depositDate, p_metodo: depositMethod,
       }));
     } else {
       check(await db.rpc("guardar_reserva", {...params, p_id: id}));
     }
     $("bookingDialog").close();
     calendarDate = new Date(data.fecha + "T12:00:00");
     calendarDate.setDate(1);
     renderAgenda();
   }, message => {
     activeQuote = undefined;
     updateQuote();
     alert(message);
   });
 } finally {
   savingBooking = false;
   $("saveBooking").disabled = !displayedQuote;
 }
};
function renderMonthlyChart(confirmed) {
 const [year, month] = todayAtBusiness().split("-").map(Number);
 const months = new Map();
 const monthEntry = key => {
   if (!months.has(key)) months.set(key, {received: 0, pending: 0});
   return months.get(key);
 };
 for (let offset = 5; offset >= 0; offset--) {
   monthEntry(iso(new Date(year, month - 1 - offset, 1)).slice(0, 7));
 }
 let pendingTotal = 0;
 for (const booking of confirmed) {
   const balance = Math.max(0, Math.round(booking.total * 100) - Math.round(booking.paid * 100));
   if (balance > 0) {
     monthEntry(booking.date.slice(0, 7)).pending += balance;
     pendingTotal += balance;
   }
 }
 for (const payment of payments) {
   const entry = months.get(payment.fecha_pago?.slice(0, 7));
   if (entry) entry.received += Math.round(Number(payment.monto) * 100);
 }
 const max = Math.max(1, ...[...months.values()].map(({received, pending}) => received + pending));
 $("chartBalance").textContent = money(pendingTotal / 100);
 $("monthlyChart").innerHTML = [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, {received, pending}]) => {
   const label = new Date(key + "-01T12:00:00").toLocaleDateString("es-AR", {month: "short", year: "2-digit"});
   const total = received + pending;
   return `<li class="chart-month" data-month="${key}">
     <strong class="chart-month-label">${esc(label)}</strong>
     <div class="chart-column">
       <div class="chart-stack" style="height:${total / max * 100}%">
         <dl class="chart-amounts"${total === 0 ? " data-empty" : ""}>
           <div${received === 0 ? " data-zero" : ""}><dt>Cobrado</dt><dd class="chart-received-value">${money(received / 100)}</dd></div>
           <div${pending === 0 ? " data-zero" : ""}><dt>Pendiente</dt><dd class="chart-pending-value">${money(pending / 100)}</dd></div>
         </dl>
         <div class="chart-segments" aria-hidden="true">
           <div class="chart-pending" style="flex-grow:${pending}"></div>
           <div class="chart-received" style="flex-grow:${received}"></div>
         </div>
       </div>
     </div>
   </li>`;
 }).join("");
}
function renderStats(){
 const confirmed=bookings.filter(b=>b.status==="Reserva"),received=bookings.reduce((s,b)=>s+(b.paid||0),0),value=confirmed.reduce((s,b)=>s+b.total,0),conversion=bookings.length?Math.round(confirmed.length/bookings.length*100):0;
 $("statsCards").innerHTML=[["Reservas confirmadas",confirmed.length],["Valor de reservas",money(value)],["Pagos recibidos",money(received)],["Conversión",conversion+"%"]].map(x=>`<div class="metric"><div class="metric-label">${x[0]}</div><div class="metric-value">${x[1]}</div></div>`).join("");
 renderMonthlyChart(confirmed);
 let c={};bookings.forEach(b=>(b.items||[]).forEach(id=>c[id]=(c[id]||0)+1));let sorted=Object.entries(c).sort((a,b)=>b[1]-a[1]);
 $("popularServices").innerHTML=sorted.length?sorted.map(([id,n])=>`<div class="popular-row"><span>${esc(services.find(s=>s.id===id)?.name||id)}</span><span>${n}</span></div>`).join(""):`<div class="empty">Todavía no hay servicios registrados.</div>`;
}
function check(r){if(r.error)throw new Error(r.error.message);return r.data}
const reminderForm = $("reminderForm");
const reminderFields = reminderForm.elements;

function updateReminderTime() {
 const fixed = reminderFields.mode.value === "dia_anterior";
 $("reminderTimeField").classList.toggle("hidden", !fixed);
 reminderFields.time.disabled = !fixed;
}
reminderFields.mode.onchange = updateReminderTime;

function supportsReminders() {
 return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}
async function reminderRegistration() {
 const registration = await navigator.serviceWorker.getRegistration();
 if (!registration?.active) throw new Error("La app todavía está iniciando. Volvé a intentar.");
 return registration;
}
async function loadReminderSettings() {
 if (!authorized || $("saveReminders").disabled) return;
 const version = sessionVersion;
 $("saveReminders").disabled = true;
 try {
   reminderForm.reset();
   updateReminderTime();
   if (!supportsReminders()) {
     configFeedback("reminderFeedback", "En iPhone, abrí Entre Nubes desde su ícono en la pantalla de inicio. Si ya la instalaste, verificá que tu navegador permita notificaciones.", true);
     return;
   }
   const registration = await reminderRegistration();
   const subscription = await registration.pushManager.getSubscription();
   if (!subscription || version !== sessionVersion) return;
   const settings = check(await db.from("dispositivos_recordatorios").select("modo,hora")
     .eq("endpoint", subscription.endpoint).maybeSingle());
   if (settings && version === sessionVersion) {
     reminderFields.enabled.checked = Notification.permission === "granted";
     reminderFields.mode.value = settings.modo;
     reminderFields.time.value = settings.hora.slice(0, 5);
     updateReminderTime();
   }
 } catch (error) {
   configFeedback("reminderFeedback", error.message, true);
 } finally {
   $("saveReminders").disabled = !supportsReminders();
 }
}

function decodePushKey(key) {
 const base64 = key.replace(/-/g, "+").replace(/_/g, "/");
 return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")),
   character => character.charCodeAt(0));
}

reminderForm.onsubmit = async event => {
 event.preventDefault();
 if (!authorized || !supportsReminders() || $("saveReminders").disabled) return;
 const version = sessionVersion;
 const enabled = reminderFields.enabled.checked;
 const mode = reminderFields.mode.value;
 const time = reminderFields.time.value;
 $("saveReminders").disabled = true;
 configFeedback("reminderFeedback", "");
 try {
   // En iOS el pedido de permiso tiene que salir del toque en Guardar.
   if (enabled && (await Notification.requestPermission()) !== "granted") {
     throw new Error("Permití las notificaciones en los ajustes del dispositivo para poder activarlas.");
   }
   const registration = await reminderRegistration();
   let subscription = await registration.pushManager.getSubscription();
   if (version !== sessionVersion) return;
   if (!enabled) {
     if (subscription) {
       check(await db.from("dispositivos_recordatorios").delete().eq("endpoint", subscription.endpoint));
       await subscription.unsubscribe().catch(() => {});
     }
   } else {
     const key = check(await db.from("clave_publica_recordatorios").select("clave").maybeSingle());
     if (!key) throw new Error("El servicio de recordatorios se está preparando. Volvé a intentar.");
     subscription ??= await registration.pushManager.subscribe({
       userVisibleOnly: true,
       applicationServerKey: decodePushKey(key.clave),
     });
     if (version !== sessionVersion) {
       await subscription.unsubscribe();
       return;
     }
     const {session} = check(await db.auth.getSession());
     if (!session || version !== sessionVersion) return;
     check(await db.from("dispositivos_recordatorios").upsert({
       usuario_id: session.user.id, endpoint: subscription.endpoint, suscripcion: subscription.toJSON(),
       modo: mode, hora: mode === "dia_anterior" ? time : "00:00",
     }, {onConflict: "usuario_id,endpoint"}));
   }
   configFeedback("reminderFeedback", enabled
     ? "Recordatorios activados en este dispositivo." : "Recordatorios desactivados en este dispositivo.");
 } catch (error) {
   if (version === sessionVersion) configFeedback("reminderFeedback", error.message, true);
 } finally {
   $("saveReminders").disabled = false;
 }
};

async function detachReminders() {
 if (!supportsReminders()) return;
 try {
   const registration = await navigator.serviceWorker.getRegistration();
   const subscription = await registration?.pushManager.getSubscription();
   if (!subscription) return;
   await subscription.unsubscribe();
   await db.from("dispositivos_recordatorios").delete().eq("endpoint", subscription.endpoint);
 } catch {
   // El cierre de sesión sigue disponible si el servicio de notificaciones falla.
 }
}
let sessionVersion = 0;
function refresh() {
 if (!authorized) return Promise.resolve();
 if (refreshTask) return refreshTask;
 const version = sessionVersion;
 refreshTask = (async () => {
   const [serviceResult, bookingResult, paymentResult, configResult, localityResult, periodResult] = await Promise.all([
     db.from("servicios").select("*"),
     db.from("reservas").select("*,reserva_servicios(*)"),
     db.from("pagos").select("*"),
     db.from("configuracion").select("clave,valor").in("clave", [marginKey, overlapKey]),
     db.from("localidades").select("id,nombre,costo_traslado,activo").order("nombre"),
     db.from("periodos_bloqueados").select("id,inicio,fin,descripcion").order("inicio"),
   ]);
   const serviceRows = check(serviceResult);
   const bookingRows = check(bookingResult);
   const paymentRows = check(paymentResult);
   const config = check(configResult);
   const localityRows = check(localityResult);
   const periodRows = check(periodResult);
   if (!authorized || version !== sessionVersion) return;
   services = serviceRows.map(s => ({
     id: s.id, name: s.nombre, price: +s.precio_base, hours: +s.horas_incluidas,
     extra: +s.precio_hora_extra, comboPrice: s.precio_combo == null ? null : Number(s.precio_combo), active: s.activo, stock: s.cantidad_disponible,
     customizable: s.personalizable, customPrice: Number(s.precio_personalizacion ?? 0),
   }));
   payments = paymentRows;
   localities = localityRows;
   blockedPeriods = periodRows;
   const totals = new Map();
   payments.forEach(payment => totals.set(payment.reserva_id, (totals.get(payment.reserva_id) ?? 0) + Number(payment.monto)));
   bookings = bookingRows.map(r => ({
     id: r.id, client: r.cliente, phone: r.telefono, birthdayName: r.cumpleanero,
     age: r.edad, date: r.fecha, time: r.hora_inicio?.slice(0, 5) || "",
     duration: +r.duracion, status: r.estado, location: r.localidad,
     venue: r.direccion, discount: +r.descuento, transport: +r.traslado,
     total: +r.total, notes: r.observaciones, items: r.reserva_servicios.map(x => x.servicio_id),
     lines: r.reserva_servicios, paid: totals.get(r.id) ?? 0,
   }));
   marginMinutes = Number(config.find(item => item.clave === marginKey)?.valor ?? 60);
   blockOverlaps = config.find(item => item.clave === overlapKey)?.valor !== false;
   overlapToggle.checked = blockOverlaps;
   if (!marginInput.dataset.dirty) marginInput.value = marginMinutes;
   render();
   $("connectionStatus").textContent = "Conectado a la nube";
 })().finally(() => { refreshTask = undefined; });
 return refreshTask;
}

let writing = false;
async function mutate(fn, onError = message => alert(message)) {
 if (!authorized || writing) {
   onError("Esperá a que termine la operación anterior e intentá de nuevo.");
   return false;
 }
 writing = true;
 try {
   await refreshTask?.catch(() => {});
   if (!authorized) return false;
   await fn();
   await refresh().catch(() => { $("connectionStatus").textContent = "Sin sincronizar"; });
   return true;
 } catch (error) {
   onError(error.message);
   return false;
 } finally {
   writing = false;
 }
}
function showAccessScreen(screen) {
 for (const id of ["loadingPanel", "loginPanel", "appShell"]) {
   $(id).classList.toggle("hidden", id !== screen);
 }
}

async function enter(session) {
 authorized = false;
 if (!session) return false;
 const profile = check(await db.from("usuarios").select("nombre,activo").eq("id", session.user.id).maybeSingle());
 if (!profile?.activo) {
   await db.auth.signOut().catch(() => {});
   throw new Error("Cuenta no autorizada");
 }
 authorized = true;
 try {
   await refresh();
   return true;
 } catch (error) {
   authorized = false;
   throw error;
 }
}

async function restoreSession() {
 showAccessScreen("loadingPanel");
 $("loginError").textContent = "";
 $("retrySession").classList.add("hidden");
 let entered = false;
 try {
   if (!db) throw new Error("Necesitás conexión para iniciar sesión y guardar reservas.");
   const {session} = check(await db.auth.getSession());
   entered = await enter(session);
 } catch (error) {
   $("loginError").textContent = error.message || "No se pudo verificar la sesión.";
   if (db) $("retrySession").classList.remove("hidden");
 } finally {
   showAccessScreen(entered ? "appShell" : "loginPanel");
 }
}

$("retrySession").onclick = restoreSession;
$("loginForm").onsubmit = async event => {
 event.preventDefault();
 if (!db || $("loginSubmit").disabled) return;
 $("loginSubmit").disabled = true;
 $("loginError").textContent = "";
 $("retrySession").classList.add("hidden");
 let session;
 try {
   const fields = new FormData(event.target);
   ({session} = check(await db.auth.signInWithPassword({
     email: fields.get("email"),
     password: fields.get("password"),
   })));
   event.target.reset();
   if (await enter(session)) showAccessScreen("appShell");
 } catch (error) {
   $("loginError").textContent = error.message;
   if (session) $("retrySession").classList.remove("hidden");
 } finally {
   $("loginSubmit").disabled = false;
 }
};
$("logout").onclick=async()=>{authorized=false;sessionVersion++;services=[];bookings=[];payments=[];localities=[];blockedPeriods=[];calendarDate=new Date();calendarDate.setDate(1);setBookingScope(false);marginInput.value="";delete marginInput.dataset.dirty;serviceDialog.close();paymentDialog.close();$("bookingDialog").close();dayDialog.close();render();showAccessScreen("loginPanel");$("loginError").textContent="";$("retrySession").classList.add("hidden");$("loginSubmit").disabled=true;try{await detachReminders();await db.auth.signOut()}finally{$("loginSubmit").disabled=false}};
function sync() {
 if (!writing) refresh().catch(() => { $("connectionStatus").textContent = "Sin sincronizar"; });
}
if(db){
 setInterval(sync,15000);
 window.addEventListener("focus",sync);
 window.addEventListener("online",sync);
 window.addEventListener("offline",()=>{ $("connectionStatus").textContent = "Sin conexión"; });
}
restoreSession();
if("serviceWorker"in navigator)addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));

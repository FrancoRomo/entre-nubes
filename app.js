/* Entre Nubes PWA - prototipo de agenda mensual. Datos locales de prueba. */
const supabaseConfig={url:"https://vzgj arrojogvdmcivxzx.supabase.co".replace(" ",""),key:"sb_publishable_LdlKF3QE3NHWjHvWECishA_ELYlFe99"};
const db=window.supabase?.createClient(supabaseConfig.url,supabaseConfig.key);
const hasCloud=!!db;
let services=[],bookings=[],payments=[],editingId=null,authorized=false,refreshing=false;
let calendarDate=new Date();calendarDate.setDate(1);
function load(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}
function save(){}
const $=id=>document.getElementById(id),money=n=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0}).format(Number(n)||0);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const dateLabel=s=>s?new Date(s+"T12:00:00").toLocaleDateString("es-AR",{day:"2-digit",month:"2-digit",year:"numeric"}):"";
$("todayLabel").textContent=new Date().toLocaleDateString("es-AR",{weekday:"long",day:"numeric",month:"long"}).toUpperCase();
$("connectionStatus").innerHTML=`<span class="dot"></span><span>${hasCloud?"Sin conectar":"Modo de prueba · datos en este dispositivo"}</span>`;
function switchSection(section){
 document.querySelectorAll(".tab").forEach(t=>t.classList.toggle("active",t.dataset.section===section));
 ["reservas","configuracion","estadisticas"].forEach(x=>$(x+"Section").classList.toggle("hidden",x!==section));
 const m={reservas:["Reservas","Agenda mensual y detalle de alquileres."],configuracion:["Configuración","Administrá los servicios y precios."],estadisticas:["Estadísticas","Conocé cómo evoluciona Entre Nubes."]}[section];
 $("pageTitle").textContent=m[0];$("pageSubtitle").textContent=m[1];$("newBookingBtn").classList.toggle("hidden",section!=="reservas");
 if(section==="estadisticas")renderStats();
}
document.querySelectorAll(".tab").forEach(t=>t.onclick=()=>switchSection(t.dataset.section));
$("newBookingBtn").onclick=()=>openBooking();
$("prevMonth").onclick=()=>{calendarDate.setMonth(calendarDate.getMonth()-1);renderCalendar()};
$("nextMonth").onclick=()=>{calendarDate.setMonth(calendarDate.getMonth()+1);renderCalendar()};
$("todayMonth").onclick=()=>{calendarDate=new Date();calendarDate.setDate(1);renderCalendar()};
$("closeDialog").onclick=$("cancelDialog").onclick=()=> $("bookingDialog").close();
function render(){save();renderCalendar();renderTable();renderServices();renderStats()}
function chronological(a,b){return a.date.localeCompare(b.date)||(a.time||"99:99").localeCompare(b.time||"99:99")||a.id.localeCompare(b.id)}
function renderCalendar(){
 const y=calendarDate.getFullYear(),m=calendarDate.getMonth(),first=new Date(y,m,1),offset=(first.getDay()+6)%7;
 const days=new Date(y,m+1,0).getDate(),prevDays=new Date(y,m,0).getDate();
 $("calendarMonthTitle").textContent=calendarDate.toLocaleDateString("es-AR",{month:"long",year:"numeric"});
 const cells=[];
 for(let i=0;i<42;i++){
  let d,monthOffset=0;
  if(i<offset){d=prevDays-offset+i+1;monthOffset=-1}
  else if(i>=offset+days){d=i-offset-days+1;monthOffset=1}
  else d=i-offset+1;
  const dt=new Date(y,m+monthOffset,d),key=iso(dt),events=bookings.filter(b=>b.date===key&&b.status==="Reserva").sort(chronological);
  const isToday=key===iso(new Date()),isCurrent=monthOffset===0;
  const eventHTML=events.slice(0,3).map(b=>`<button type="button" class="calendar-event" data-calendar-edit="${esc(b.id)}" title="${esc(b.client)} · ${esc(modelName(b.items))}"><b>${esc(modelName(b.items))}</b><span>${esc(b.time)} · ${esc(b.client)}</span></button>`).join("");
  cells.push(`<div class="calendar-day ${isCurrent?"":"outside"} ${events.length?"occupied":""} ${isToday?"today":""}" data-date="${key}"><span class="day-number">${d}</span><div class="day-events">${eventHTML}${events.length>3?`<small>+${events.length-3} más</small>`:""}</div></div>`);
 }
 $("calendarGrid").innerHTML=cells.join("");
 document.querySelectorAll("[data-calendar-edit]").forEach(x=>x.onclick=()=>openBooking(x.dataset.calendarEdit));
}
function modelName(ids=[]){return (ids||[]).map(id=>services.find(s=>s.id===id)?.name||id).join(" + ")||"Sin modelo"}
function renderTable(){
 const q=$("searchInput").value.toLowerCase(),filter=$("statusFilter").value;
 const rows=bookings.filter(b=>(filter==="todos"||b.status===filter)&&[b.client,b.birthdayName,b.phone,b.location,b.venue].join(" ").toLowerCase().includes(q)).sort(chronological);
 $("bookingCount").textContent=`${rows.length} registros`;
 $("bookingTableBody").innerHTML=rows.length?rows.map(b=>`<tr data-booking="${esc(b.id)}">
 <td class="model-cell">${esc(modelName(b.items))}</td><td>${dateLabel(b.date)}</td><td><button type="button" class="client-edit" data-edit="${esc(b.id)}">${esc(b.client)} ✎</button><small>${esc(b.birthdayName||"")}${b.age?" · "+b.age+" años":""}</small></td><td>${esc(b.phone)}</td><td>${b.duration||3}</td><td>${esc(b.time)}</td><td>${esc(b.location)}</td><td>${esc(b.venue)}</td><td>${money(b.paid)}</td><td><b>${money(b.total)}</b></td><td>${money(b.discount)}</td><td><b>${money(Math.max(0,b.total-b.paid))}</b></td><td><span class="status ${b.status}">${b.status}</span></td><td class="notes-cell">${esc(b.notes)}</td><td><div class="row-actions"><button class="tiny-button" data-edit="${b.id}">Editar</button><button class="tiny-button" data-delete="${b.id}">×</button></div></td></tr>`).join(""):`<tr><td colspan="15" class="empty">Todavía no hay registros. Tocá “Nueva reserva” para cargar el primero.</td></tr>`;
 document.querySelectorAll("[data-booking]").forEach(x=>x.onclick=e=>{if(!e.target.closest("button"))openBooking(x.dataset.booking)});
 document.querySelectorAll("[data-edit]").forEach(x=>x.onclick=()=>openBooking(x.dataset.edit));
 document.querySelectorAll("[data-delete]").forEach(x=>x.onclick=()=>{if(confirm("¿Cancelar este registro?")){mutate(async()=>check(await db.from("reservas").update({estado:"Cancelada"}).eq("id",x.dataset.delete)))}});
}
$("searchInput").oninput=renderTable;$("statusFilter").onchange=renderTable;
function renderServices(){
 $("serviceList").innerHTML=services.map(s=>`<div class="service-row"><div><strong>${esc(s.name)}</strong><small>${s.hours} horas incluidas · ${money(s.extra)} por hora adicional</small></div><input class="price-edit" type="number" min="0" step="1000" value="${s.price}" data-price="${s.id}" aria-label="Precio de ${esc(s.name)}"><input class="service-toggle" type="checkbox" ${s.active?"checked":""} data-active="${s.id}" aria-label="Activar ${esc(s.name)}"></div>`).join("");
 document.querySelectorAll("[data-price]").forEach(i=>i.onchange=()=>{mutate(async()=>check(await db.from("servicios").update({precio_base:Number(i.value)}).eq("id",i.dataset.price)))});
 document.querySelectorAll("[data-active]").forEach(i=>i.onchange=()=>{mutate(async()=>check(await db.from("servicios").update({activo:i.checked}).eq("id",i.dataset.active)))});
}
$("serviceForm").onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);mutate(async()=>{check(await db.from("servicios").insert({nombre:f.get("name"),precio_base:+f.get("price"),horas_incluidas:+f.get("hours"),precio_hora_extra:+f.get("extra")}));e.target.reset()})};
function renderChoices(selected=[]){$("serviceChoices").innerHTML=services.filter(s=>s.active||selected.includes(s.id)).map(s=>`<label class="choice"><input type="checkbox" name="items" value="${s.id}" ${selected.includes(s.id)?"checked":""}>${esc(s.name)} · ${money(s.price)}</label>`).join("");document.querySelectorAll('[name="items"]').forEach(i=>i.onchange=updateQuote)}
function chosen(){return [...document.querySelectorAll('[name="items"]:checked')].map(i=>i.value)}
function calc(items,hours,discount){let t=0;items.forEach(id=>{let s=services.find(x=>x.id===id);if(s)t+=s.price+Math.max(0,hours-s.hours)*s.extra});return Math.max(0,t-(+discount||0))}
function openBooking(id){
 if($("bookingDialog").open)return;
 editingId=id||null;const b=bookings.find(x=>x.id===id),f=$("bookingForm");f.reset();$("bookingModalTitle").textContent=b?"Editar registro":"Nueva reserva";
 for(const k of ["id","client","phone","birthdayName","age","date","time","duration","status","location","venue","discount","transport","paid","notes"])f.elements[k].value=b?.[k]??({time:"16:00",duration:3,status:"Consulta",discount:0,transport:0,paid:0}[k]??"");
 renderChoices(b?.items||[]);updateQuote();$("bookingDialog").showModal();
}
let quoteSeq=0;
function updateQuote(){
 const f=$("bookingForm"),old=bookings.find(b=>b.id===editingId),hours=+f.elements.duration.value||3,base=chosen().reduce((sum,id)=>{const prev=old?.lines.find(l=>l.servicio_id===id),x=services.find(s=>s.id===id);return sum+(prev&&old.duration===hours?Number(prev.precio_unitario):x.price+Math.max(0,hours-x.hours)*x.extra)*(prev?.cantidad||1)},0),total=Math.max(0,base+(+f.elements.transport.value||0)-(+f.elements.discount.value||0)),paid=+f.elements.paid.value||0;
 $("quoteTotal").textContent=money(total);$("quoteBalance").textContent=money(Math.max(0,total-paid));
 const date=f.elements.date.value,time=f.elements.time.value,dur=+f.elements.duration.value||3;
 const seq=++quoteSeq; $("availabilityMessage").textContent="Consultando disponibilidad…";
 if(!date||!time||!chosen().length){$("availabilityMessage").textContent="Seleccioná fecha, horario y servicios.";return;}
 Promise.all(chosen().map(id=>db.rpc("disponibilidad",{p_servicio_id:id,p_fecha:date,p_hora:time,p_duracion:dur,p_reserva_id:editingId}))).then(results=>{if(seq!==quoteSeq)return;$("availabilityMessage").textContent=results.some(r=>r.error)?"No se pudo comprobar disponibilidad":results.some(r=>r.data<1)?"Hay servicios sin disponibilidad":"Servicios disponibles según la consulta";});
}
function timeOverlap(t1,d1,t2,d2){const min=t=>{let [h,m]=t.split(":").map(Number);return h*60+m};let a=min(t1),b=min(t2);return a<b+d2*60&&b<a+d1*60}
["duration","discount","transport","paid","date","time"].forEach(n=>$("bookingForm").elements[n].addEventListener("input",updateQuote));
$("bookingForm").onsubmit=e=>{
 e.preventDefault();const f=e.target.elements,items=chosen();if(!items.length)return alert("Seleccioná servicios");
 const old=bookings.find(b=>b.id===editingId);
 const data={cliente:f.client.value,telefono:f.phone.value,cumpleanero:f.birthdayName.value,edad:f.age.value,fecha:f.date.value,hora_inicio:f.time.value,duracion:+f.duration.value,estado:f.status.value,localidad:f.location.value,direccion:f.venue.value,descuento:+f.discount.value,traslado:+f.transport.value,observaciones:f.notes.value};
 const lines=items.map(id=>{const x=services.find(s=>s.id===id);const prev=old?.lines.find(l=>l.servicio_id===id);return {servicio_id:id,cantidad:prev?.cantidad||1,precio_unitario:prev&&old.duration===data.duracion?prev.precio_unitario:x.price+Math.max(0,data.duracion-x.hours)*x.extra}});
 mutate(async()=>{check(await db.rpc("guardar_reserva",{p_datos:data,p_servicios:lines,p_id:editingId}));$("bookingDialog").close();calendarDate=new Date(data.fecha+"T12:00:00");calendarDate.setDate(1);renderCalendar()});
};
function renderStats(){
 const confirmed=bookings.filter(b=>b.status==="Reserva"),received=bookings.reduce((s,b)=>s+(b.paid||0),0),value=confirmed.reduce((s,b)=>s+b.total,0),conversion=bookings.length?Math.round(confirmed.length/bookings.length*100):0;
 $("statsCards").innerHTML=[["Reservas confirmadas",confirmed.length],["Valor de reservas",money(value)],["Pagos recibidos",money(received)],["Conversión",conversion+"%"]].map(x=>`<div class="metric"><div class="metric-label">${x[0]}</div><div class="metric-value">${x[1]}</div></div>`).join("");
 const ms=[];for(let i=5;i>=0;i--){let d=new Date();d.setDate(1);d.setMonth(d.getMonth()-i);let k=iso(d).slice(0,7);ms.push({label:d.toLocaleDateString("es-AR",{month:"short"}),v:payments.filter(b=>b.fecha_pago?.startsWith(k)).reduce((a,b)=>a+Number(b.monto),0)})}
 let max=Math.max(1,...ms.map(x=>x.v));$("monthlyChart").innerHTML=ms.map(x=>`<div class="bar-item"><b>${x.v?money(x.v):"—"}</b><div class="bar" style="height:${Math.max(2,x.v/max*100)}%"></div><small>${x.label}</small></div>`).join("");
 let c={};bookings.forEach(b=>(b.items||[]).forEach(id=>c[id]=(c[id]||0)+1));let sorted=Object.entries(c).sort((a,b)=>b[1]-a[1]);
 $("popularServices").innerHTML=sorted.length?sorted.map(([id,n])=>`<div class="popular-row"><span>${esc(services.find(s=>s.id===id)?.name||id)}</span><span>${n}</span></div>`).join(""):`<div class="empty">Todavía no hay servicios registrados.</div>`;
}
function check(r){if(r.error)throw new Error(r.error.message);return r.data}
async function refresh(){if(!authorized||refreshing)return;refreshing=true;try{const [ss,rr,pp]=await Promise.all([db.from("servicios").select("*"),db.from("reservas").select("*,reserva_servicios(*)"),db.from("pagos").select("*")]);const ns=check(ss),nr=check(rr),np=check(pp);if(!authorized)return;services=ns.map(s=>({id:s.id,name:s.nombre,price:+s.precio_base,hours:+s.horas_incluidas,extra:+s.precio_hora_extra,active:s.activo}));payments=np;bookings=nr.map(r=>({id:r.id,client:r.cliente,phone:r.telefono,birthdayName:r.cumpleanero,age:r.edad,date:r.fecha,time:r.hora_inicio?.slice(0,5)||"",duration:+r.duracion,status:r.estado,location:r.localidad,venue:r.direccion,discount:+r.descuento,transport:+r.traslado,total:+r.total,notes:r.observaciones,items:r.reserva_servicios.map(x=>x.servicio_id),lines:r.reserva_servicios,paid:np.filter(x=>x.reserva_id===r.id).reduce((a,x)=>a+Number(x.monto),0)}));render();$("connectionStatus").textContent="Conectado a la nube";}finally{refreshing=false}}
let writing=false;async function mutate(fn){if(!authorized||writing)return;writing=true;try{await fn();await refresh()}catch(e){alert(e.message)}finally{writing=false}}
async function enter(session){authorized=false;if(!session)return;try{const profile=check(await db.from("usuarios").select("nombre,activo").eq("id",session.user.id).maybeSingle());if(!profile?.activo)throw Error("Cuenta no autorizada");authorized=true;await refresh();$("loginPanel").classList.add("hidden");$("appShell").classList.remove("hidden");}catch(e){authorized=false;$("loginError").textContent=e.message;await db.auth.signOut()}}
$("loginForm").onsubmit=async e=>{e.preventDefault();try{const f=new FormData(e.target);const data=check(await db.auth.signInWithPassword({email:f.get("email"),password:f.get("password")}));e.target.reset();await enter(data.session)}catch(e){$("loginError").textContent=e.message}};
$("logout").onclick=async()=>{authorized=false;services=[];bookings=[];payments=[];$("bookingDialog").close();render();$("appShell").classList.add("hidden");$("loginPanel").classList.remove("hidden");await db.auth.signOut()};
if(db){db.auth.getSession().then(r=>enter(r.data.session));setInterval(()=>{if(!writing)refresh().catch(()=>{$("connectionStatus").textContent="Sin sincronizar"})},15000);window.addEventListener("focus",()=>refresh().catch(()=>{}));}else $("loginError").textContent="No se pudo cargar Supabase. Revisá internet.";
if("serviceWorker"in navigator)addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));

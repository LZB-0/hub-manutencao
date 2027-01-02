import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);
let allCalls = [];
let currentProfile = null;
let activeCall = null;

const statusLabels = {
  aguardando_tratativa: "Aguardando tratativa",
  em_tratativa: "Em tratativa",
  encaminhado_oficina: "Encaminhado à oficina",
  em_manutencao: "Em manutenção",
  aguardando_retirada: "Aguardando retirada",
  concluido: "Concluído",
  cancelado: "Cancelado"
};

function initials(value="") {
  return value.trim().split(/\s+/).slice(0,2).map(part => part[0] || "").join("").toUpperCase() || "US";
}
function showMessage(message, isError=true) {
  $("loginMessage").textContent = message;
  $("loginMessage").style.color = isError ? "#bd4545" : "#18815f";
}
function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR").format(new Date(value));
}
function setAuthenticated(profile) {
  currentProfile = profile;
  $("loginView").classList.add("hidden");
  $("appView").classList.remove("hidden");
  const name = profile?.full_name || profile?.email || "Usuário";
  $("userName").textContent = name;
  $("userRole").textContent = profile?.role === "admin" ? "Administrador" : "Colaborador";
  $("userInitials").textContent = initials(name);
  $("topAvatar").textContent = initials(name);
  $("todayLabel").textContent = new Intl.DateTimeFormat("pt-BR", { dateStyle:"full" }).format(new Date());
}
function setLoggedOut() {
  currentProfile = null;
  $("appView").classList.add("hidden");
  $("loginView").classList.remove("hidden");
}
function statusClass(status) {
  if (status === "aguardando_retirada" || status === "concluido") return "ready";
  if (status === "em_tratativa" || status === "encaminhado_oficina" || status === "em_manutencao") return "progress";
  if (status === "aguardando_tratativa") return "wait";
  return "";
}
function renderCalls() {
  const term = $("searchInput").value.trim().toLowerCase();
  const status = $("statusFilter").value;
  const filtered = allCalls.filter(call => {
    const haystack = [call.protocol, call.vehicle_plate, call.requester_full_name, call.requester_email, call.workshop_name].join(" ").toLowerCase();
    return (!term || haystack.includes(term)) && (!status || call.status === status);
  });
  $("recordCount").textContent = filtered.length + (filtered.length === 1 ? " chamado" : " chamados");
  $("callsBody").innerHTML = filtered.map(call => `
    <tr class="call-row" data-call-id="${call.id}" tabindex="0" title="Abrir tratativa">
      <td class="protocol">#${call.protocol}</td>
      <td class="plate">${escapeHtml(call.vehicle_plate || "—")}</td>
      <td>${escapeHtml(call.requester_full_name || "—")}</td>
      <td>${escapeHtml(call.maintenance_type || "—")}</td>
      <td>${escapeHtml(call.workshop_name || "Não definida")}</td>
      <td><span class="status-tag ${statusClass(call.status)}">${statusLabels[call.status] || call.status}</span></td>
      <td>${formatDate(call.created_at)}</td>
    </tr>`).join("");
  $("emptyState").classList.toggle("hidden", filtered.length !== 0);
  $("callsBody").classList.toggle("hidden", filtered.length === 0);
  document.querySelectorAll(".call-row").forEach(row => row.addEventListener("click", () => openCall(row.dataset.callId)));
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function renderKpis() {
  $("kpiTotal").textContent = allCalls.length;
  $("kpiWaiting").textContent = allCalls.filter(c => c.status === "aguardando_tratativa").length;
  $("kpiWorkshop").textContent = allCalls.filter(c => ["encaminhado_oficina","em_manutencao"].includes(c.status)).length;
  $("kpiPickup").textContent = allCalls.filter(c => c.status === "aguardando_retirada").length;
}
async function loadCalls() {
  $("callsBody").innerHTML = '<tr><td colspan="7" class="empty-cell">Atualizando...</td></tr>';
  const { data, error } = await supabase.from("maintenance_calls")
    .select("id,protocol,vehicle_plate,vehicle_km,requester_full_name,requester_email,requester_phone,maintenance_type,maintenance_detail,maintenance_request_detail,vehicle_allocation_base,vehicle_photos,superintendencia,suggested_schedule_date,workshop_name,status,assigned_to,sent_to_workshop_at,service_completed_at,vehicle_available_at,vehicle_picked_up_at,treatment_notes,created_at")
    .order("created_at", { ascending:false });
  if (error) {
    $("callsBody").innerHTML = '<tr><td colspan="7" class="empty-cell">Não foi possível carregar os chamados. Verifique o acesso do usuário.</td></tr>';
    console.error("Erro ao consultar chamados:", error.message);
    return;
  }
  allCalls = data || [];
  renderKpis();
  renderCalls();
}

function toDateInput(value) { return value ? new Date(value).toISOString().slice(0,10) : ""; }
function openCall(id) {
  activeCall = allCalls.find(c => c.id === id);
  if (!activeCall) return;
  $("modalTitle").textContent = "Chamado #" + activeCall.protocol;
  $("callDetails").innerHTML = [
    ["Placa",activeCall.vehicle_plate],["KM",activeCall.vehicle_km],["Solicitante",activeCall.requester_full_name],
    ["E-mail",activeCall.requester_email],["Telefone",activeCall.requester_phone],["Superintendência",activeCall.superintendencia],
    ["Base de alocação",activeCall.vehicle_allocation_base],["Tipo",activeCall.maintenance_type],
    ["Detalhamento",activeCall.maintenance_detail],["Solicitação",activeCall.maintenance_request_detail],
    ["Data sugerida",formatDate(activeCall.suggested_schedule_date)]
  ].map(([label,value]) => '<div class="detail-item"><span>'+label+'</span><strong>'+escapeHtml(value || "—")+'</strong></div>').join("");
  $("treatmentStatus").value = activeCall.status || "aguardando_tratativa";
  $("workshopName").value = activeCall.workshop_name || "";
  $("sentToWorkshop").value = toDateInput(activeCall.sent_to_workshop_at);
  $("serviceCompleted").value = toDateInput(activeCall.service_completed_at);
  $("vehicleAvailable").value = toDateInput(activeCall.vehicle_available_at);
  $("vehiclePicked").value = toDateInput(activeCall.vehicle_picked_up_at);
  $("treatmentNotes").value = activeCall.treatment_notes || "";
  $("saveMessage").textContent = "";
  $("callModal").classList.remove("hidden");
}
function closeCall() { $("callModal").classList.add("hidden"); activeCall = null; }
async function saveTreatment(event) {
  event.preventDefault();
  if (!activeCall || !currentProfile) return;
  const button = $("treatmentForm").querySelector('button[type="submit"]');
  button.disabled = true; button.textContent = "Salvando...";
  const oldStatus = activeCall.status;
  const newStatus = $("treatmentStatus").value;
  const dateValue = id => $(id).value ? new Date($(id).value+"T12:00:00").toISOString() : null;
  const patch = {
    status:newStatus,
    assigned_to:activeCall.assigned_to || currentProfile.id,
    workshop_name:$("workshopName").value.trim() || null,
    sent_to_workshop_at:dateValue("sentToWorkshop"),
    service_completed_at:dateValue("serviceCompleted"),
    vehicle_available_at:dateValue("vehicleAvailable"),
    vehicle_picked_up_at:dateValue("vehiclePicked"),
    treatment_notes:$("treatmentNotes").value.trim() || null
  };
  const { error } = await supabase.from("maintenance_calls").update(patch).eq("id",activeCall.id);
  if (error) {
    $("saveMessage").textContent = "Não foi possível salvar: "+error.message;
    button.disabled = false; button.innerHTML = 'Salvar tratativa <span>→</span>';
    return;
  }
  const { error: historyError } = await supabase.from("call_history").insert({
    call_id:activeCall.id, actor_id:currentProfile.id, action:"tratativa_atualizada",
    old_status:oldStatus, new_status:newStatus,
    details:{workshop_name:patch.workshop_name,sent_to_workshop_at:patch.sent_to_workshop_at,service_completed_at:patch.service_completed_at,vehicle_available_at:patch.vehicle_available_at,vehicle_picked_up_at:patch.vehicle_picked_up_at,notes:patch.treatment_notes}
  });
  button.disabled = false; button.innerHTML = 'Salvar tratativa <span>→</span>';
  if (historyError) {
    $("saveMessage").textContent = "Tratativa salva, mas houve falha ao registrar o histórico. Avise o administrador.";
    return;
  }
  closeCall();
  await loadCalls();
}

async function loadProfile(user) {
  const { data, error } = await supabase.from("profiles").select("id,full_name,email,role,active").eq("id", user.id).single();
  if (error || !data || !data.active) {
    await supabase.auth.signOut();
    setLoggedOut();
    showMessage("Seu usuário ainda não está habilitado. Solicite liberação ao administrador.");
    return;
  }
  setAuthenticated(data);
  await loadCalls();
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  button.textContent = "Entrando...";
  showMessage("");
  const { data, error } = await supabase.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  button.disabled = false;
  button.innerHTML = 'Entrar no sistema <span>→</span>';
  if (error) {
    showMessage("Não foi possível entrar. Confira seu e-mail e senha.");
    return;
  }
  await loadProfile(data.user);
});
$("logoutBtn").addEventListener("click", async () => {
  await supabase.auth.signOut();
  setLoggedOut();
});
$("refreshBtn").addEventListener("click", loadCalls);
$("searchInput").addEventListener("input", renderCalls);
$("statusFilter").addEventListener("change", renderCalls);
$("callsBody").addEventListener("keydown", event => { if ((event.key === "Enter" || event.key === " ") && event.target.classList.contains("call-row")) { event.preventDefault(); openCall(event.target.dataset.callId); } });
$("closeModal").addEventListener("click", closeCall);
$("cancelModal").addEventListener("click", closeCall);
$("callModal").addEventListener("click", event => { if (event.target.id === "callModal") closeCall(); });
$("treatmentForm").addEventListener("submit", saveTreatment);

supabase.auth.onAuthStateChange((_event, session) => {
  if (!session) setLoggedOut();
});
const { data: { session } } = await supabase.auth.getSession();
if (session?.user) await loadProfile(session.user);

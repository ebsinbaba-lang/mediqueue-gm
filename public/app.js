// SUPABASE CREDENTIALS (CONFIGURED)
// =========================================================
const SUPABASE_URL = "https://ggmsdvicirbfodswzilf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_jnJt6-2gsHXdbMdQEEWL5w_00k4bsE1";
// =========================================================
const STORAGE_KEY = "mediqueue_gm_bookings_v2";
const LAST_TICKET_KEY = "mediqueue_gm_last_ticket";
const LAST_BOOKING_META_KEY = "mediqueue_gm_last_booking_meta";
const SLOT_CAPACITY = 4;

const HOSPITALS = {
  EFSTH: "EFSTH (Banjul)",
  KGH: "Kanifing General Hospital",
  SGH: "Serekunda General Hospital",
  BDH: "Brikama District Hospital"
};

const DEPARTMENTS = {
  OPD: "General OPD",
  MAT: "Maternity & Antenatal",
  PED: "Pediatrics",
  DEN: "Dental Clinic"
};

const ALL_TIME_SLOTS = [
  { label: "12:00 - 01:00 AM", startHour: 0, endHour: 1, clinicDefault: false },
  { label: "01:00 - 02:00 AM", startHour: 1, endHour: 2, clinicDefault: false },
  { label: "02:00 - 03:00 AM", startHour: 2, endHour: 3, clinicDefault: false },
  { label: "03:00 - 04:00 AM", startHour: 3, endHour: 4, clinicDefault: false },
  { label: "04:00 - 05:00 AM", startHour: 4, endHour: 5, clinicDefault: false },
  { label: "05:00 - 06:00 AM", startHour: 5, endHour: 6, clinicDefault: false },
  { label: "06:00 - 07:00 AM", startHour: 6, endHour: 7, clinicDefault: false },
  { label: "07:00 - 08:00 AM", startHour: 7, endHour: 8, clinicDefault: false },
  { label: "08:00 - 09:00 AM", startHour: 8, endHour: 9, clinicDefault: true },
  { label: "09:00 - 10:00 AM", startHour: 9, endHour: 10, clinicDefault: true },
  { label: "10:00 - 11:00 AM", startHour: 10, endHour: 11, clinicDefault: true },
  { label: "11:00 - 12:00 PM", startHour: 11, endHour: 12, clinicDefault: true },
  { label: "12:00 - 01:00 PM", startHour: 12, endHour: 13, clinicDefault: true },
  { label: "01:00 - 02:00 PM", startHour: 13, endHour: 14, clinicDefault: true },
  { label: "02:00 - 03:00 PM", startHour: 14, endHour: 15, clinicDefault: true },
  { label: "03:00 - 04:00 PM", startHour: 15, endHour: 16, clinicDefault: true },
  { label: "04:00 - 05:00 PM", startHour: 16, endHour: 17, clinicDefault: true },
  { label: "05:00 - 06:00 PM", startHour: 17, endHour: 18, clinicDefault: true },
  { label: "06:00 - 07:00 PM", startHour: 18, endHour: 19, clinicDefault: false },
  { label: "07:00 - 08:00 PM", startHour: 19, endHour: 20, clinicDefault: false },
  { label: "08:00 - 09:00 PM", startHour: 20, endHour: 21, clinicDefault: false },
  { label: "09:00 - 10:00 PM", startHour: 21, endHour: 22, clinicDefault: false },
  { label: "10:00 - 11:00 PM", startHour: 22, endHour: 23, clinicDefault: false },
  { label: "11:00 - 12:00 AM", startHour: 23, endHour: 24, clinicDefault: false }
];

const PRIORITY_WEIGHT = { Urgent: 1, Priority: 2, Routine: 3 };

let supabaseClient = null;
let allBookings = [];
let selectedSlot = null;
let staffProfile = null;
let currentAuthUserId = null;
const CLOSURES_STORAGE_KEY = "mediqueue_gm_closures_v1";
let allClosures = [];
let showAll24Hours = true;
let html5QrScanner = null;
let selectedPortalLane = "clinical"; // "clinical" | "it"
let activeItSubtab = "clinical";     // "clinical" | "it" | "audit"

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizePhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.startsWith("220") && digits.length > 7 ? digits.slice(3) : digits;
}

function getTodayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now - offset).toISOString().split("T")[0];
}

function getVisibleTimeSlots() {
  return showAll24Hours
    ? ALL_TIME_SLOTS
    : ALL_TIME_SLOTS.filter((s) => s.clinicDefault);
}

function populateFacilityDropdowns() {
  const hospitalOptions = Object.entries(HOSPITALS)
    .map(([code, name]) => `<option value="${code}">${escapeHtml(name)}</option>`)
    .join("");

  const deptOptions = Object.entries(DEPARTMENTS)
    .map(([code, name]) => `<option value="${code}">${escapeHtml(name)}</option>`)
    .join("");

  const hospSelect = document.getElementById("hospitalSelect");
  const loginHospSelect = document.getElementById("loginHospitalSelect");
  const newStaffHospSelect = document.getElementById("newStaffHospitalInput");
  const deptSelect = document.getElementById("deptSelect");
  const unitBoxContainer = document.getElementById("unitCheckboxesContainer");

  if (hospSelect) hospSelect.innerHTML = hospitalOptions;
  if (loginHospSelect) loginHospSelect.innerHTML = hospitalOptions;
  if (newStaffHospSelect) newStaffHospSelect.innerHTML = hospitalOptions;
  if (deptSelect) deptSelect.innerHTML = deptOptions;

  if (unitBoxContainer) {
    unitBoxContainer.innerHTML = Object.entries(DEPARTMENTS)
      .map(
        ([code, name]) => `
        <label class="unit-check-item">
          <input type="checkbox" name="assignedUnit" value="${code}" checked />
          <span>${escapeHtml(name)}</span>
        </label>`
      )
      .join("");
  }
}

function populateClinicalDeptFilter(allowedUnits) {
  const staffDeptFilter = document.getElementById("staffDeptFilter");
  if (!staffDeptFilter) return;

  const units = Array.isArray(allowedUnits) && allowedUnits.length > 0
    ? allowedUnits
    : Object.keys(DEPARTMENTS);

  const options = units
    .filter((code) => DEPARTMENTS[code])
    .map((code) => `<option value="${code}">${escapeHtml(DEPARTMENTS[code])}</option>`)
    .join("");

  staffDeptFilter.innerHTML =
    (units.length > 1 ? `<option value="ALL">All My Assigned Units (${units.length})</option>` : "") +
    options;
}

function getSeedBookings() {
  const today = getTodayISO();
  return [
    {
      id: "EFSTH-OPD-101",
      hospital: "EFSTH",
      dept: "OPD",
      date: today,
      slot: "08:00 - 09:00 AM",
      name: "Mariama Touray",
      phone: "+220 701 2241",
      note: "Blood pressure follow-up",
      priority: "Priority",
      status: "Seen",
      created_at: new Date().toISOString()
    },
    {
      id: "EFSTH-OPD-102",
      hospital: "EFSTH",
      dept: "OPD",
      date: today,
      slot: "09:00 - 10:00 AM",
      name: "Lamin Ceesay",
      phone: "+220 392 8810",
      note: "High fever & chills",
      priority: "Urgent",
      status: "Checked-In",
      created_at: new Date().toISOString()
    },
    {
      id: "EFSTH-OPD-103",
      hospital: "EFSTH",
      dept: "OPD",
      date: today,
      slot: "10:00 - 11:00 AM",
      name: "Awa Njie",
      phone: "+220 981 4402",
      note: "General checkup",
      priority: "Routine",
      status: "Booked",
      created_at: new Date().toISOString()
    },
    {
      id: "KGH-MAT-101",
      hospital: "KGH",
      dept: "MAT",
      date: today,
      slot: "09:00 - 10:00 AM",
      name: "Binta Camara",
      phone: "+220 512 7734",
      note: "Routine antenatal scan",
      priority: "Priority",
      status: "Checked-In",
      created_at: new Date().toISOString()
    }
  ];
}

function isSupabaseConfigured() {
  return (
    typeof window.supabase !== "undefined" &&
    SUPABASE_URL.startsWith("https://") &&
    SUPABASE_URL !== "https://supabase.co" &&
    SUPABASE_ANON_KEY.length > 20
  );
}

function setSyncBadge(isCloud) {
  const badge = document.getElementById("syncStatusBadge");
  if (!badge) return;
  if (isCloud) {
    badge.textContent = "● Cloud Live";
    badge.classList.add("live");
  } else {
    badge.textContent = "Local Demo Mode";
    badge.classList.remove("live");
  }
}

async function initDataLayer() {
  if (isSupabaseConfigured()) {
    try {
      supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      setSyncBadge(true);
          await Promise.all([fetchFromSupabase(), fetchClosures()]);

      const { data: sessionData } = await supabaseClient.auth.getSession();
      if (sessionData?.session?.user) {
        await loadStaffProfile(sessionData.session.user, null);
      }

      supabaseClient
        .channel("public:bookings")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "bookings" },
          async () => {
            await fetchFromSupabase();
            refreshAllViews();
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "slot_closures" },
          async () => {
            await fetchClosures();
            refreshAllViews();
          }
        )
        .subscribe();

    } catch (err) {
      console.error("Supabase connection error:", err);
      fallbackToLocal();
    }
  } else {
    fallbackToLocal();
  }
  refreshAllViews();
}

function fallbackToLocal() {
  setSyncBadge(false);
  const raw = localStorage.getItem(STORAGE_KEY);
  allBookings = raw ? JSON.parse(raw) : getSeedBookings();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(allBookings));
  const rawClosures = localStorage.getItem(CLOSURES_STORAGE_KEY);
  allClosures = rawClosures ? JSON.parse(rawClosures) : [];
}

async function fetchClosures() {
  const localRaw = localStorage.getItem(CLOSURES_STORAGE_KEY);
  const localList = localRaw ? JSON.parse(localRaw) : [];

  if (!supabaseClient) {
    allClosures = localList;
    return;
  }

  try {
    const today = getTodayISO();
    const { data, error } = await supabaseClient
      .from("slot_closures")
      .select("*")
      .gte("date", today);

    if (!error && Array.isArray(data)) {
      allClosures = data;
      localStorage.setItem(CLOSURES_STORAGE_KEY, JSON.stringify(data));
    } else {
      allClosures = localList;
    }
  } catch (_) {
    allClosures = localList;
  }
}

function getSlotClosure(hospital, dept, date, slotLabel) {
  return (
    allClosures.find(
      (c) =>
        c.hospital === hospital &&
        c.dept === dept &&
        c.date === date &&
        (c.slot === "ALL_DAY" || c.slot === slotLabel)
    ) || null
  );
}

async function fetchFromSupabase() {
  const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
  const { data, error } = await supabaseClient
    .from("bookings")
    .select("*")
    .gte("date", cutoff)
    .order("created_at", { ascending: true });

  if (!error && data) {
    allBookings = data;
  }
}

// STRICT SEPARATION OF DUTIES, HOSPITAL LOCK & 2-STRIKE GUARD
// =========================================================
async function loadStaffProfile(user, loginContext = null) {
  if (!supabaseClient || !user) return false;

  const { data: profile, error } = await supabaseClient
    .from("staff_profiles")
    .select("user_id, full_name, hospital, role, assigned_units, is_main_admin, is_active, unauthorized_attempts, block_reason")
    .eq("user_id", user.id)
    .single();

  if (error || !profile) {
    await supabaseClient.auth.signOut();
    staffProfile = null;
    currentAuthUserId = null;
    document.getElementById("pinError").textContent =
      "Staff profile not found. Contact your Hospital IT Department.";
    return false;
  }

  // 1. Check if account is already blocked
  if (profile.is_active === false) {
    await supabaseClient.auth.signOut();
    staffProfile = null;
    currentAuthUserId = null;
    document.getElementById("pinError").textContent =
      "⛔ Account Blocked: Contact your Hospital IT Department to unblock your account.";
    return false;
  }

  // 2. Enforce Strict Portal Lane & Hospital Facility Match on Login
  if (loginContext) {
    const isITAdmin = profile.role === "admin";
    const expectedLane = isITAdmin ? "it" : "clinical";
    const laneMismatch = loginContext.lane && loginContext.lane !== expectedLane;
    const hospitalMismatch = loginContext.hospital && loginContext.hospital !== profile.hospital;

    if (laneMismatch || hospitalMismatch) {
      const reasonParts = [];
      if (laneMismatch) {
        reasonParts.push(
          `Role (${profile.role}) attempted ${loginContext.lane === "it" ? "IT Admin Portal" : "Receptionist/Nurse Portal"}`
        );
      }
      if (hospitalMismatch) {
        reasonParts.push(
          `Assigned to ${profile.hospital} but attempted login at ${loginContext.hospital}`
        );
      }
      const reasonText = reasonParts.join(" | ");

      const { data: strikeRes } = await supabaseClient.rpc("record_security_violation", {
        p_reason: reasonText
      });

      await supabaseClient.auth.signOut();
      staffProfile = null;
      currentAuthUserId = null;

      if (strikeRes?.status === "main_admin_warning") {
        document.getElementById("pinError").textContent =
          `⚠️ Security Notice (Main IT Admin): ${reasonText}. Event recorded in 72h Audit Log.`;
      } else if (strikeRes?.status === "blocked") {
        document.getElementById("pinError").textContent =
          "⛔ ACCOUNT BLOCKED (Attempt 2 of 2): Repeated unauthorized portal/hospital access detected. Contact your Hospital IT Department to unblock.";
      } else {
        document.getElementById("pinError").textContent =
          `⚠️ SECURITY WARNING (Attempt 1 of 2): ${reasonText}. A second unauthorized attempt will automatically block your account.`;
      }
      return false;
    }
  }

  // 3. Authorized: Route strictly to either IT Admin Governance OR Clinical Units
  staffProfile = profile;
  currentAuthUserId = user.id;

  const isITAdmin = profile.role === "admin";
  const isMainAdmin = profile.is_main_admin === true;
  const hospitalName = HOSPITALS[profile.hospital] || profile.hospital;
  const roleLabel = isITAdmin
    ? (isMainAdmin ? "MAIN IT ADMIN" : "JUNIOR IT STAFF")
    : (profile.role || "nurse").toUpperCase();

  document.getElementById("staffRoleBadge").textContent = `${roleLabel} • ${profile.hospital}`;
  document.getElementById("staffWelcomeTitle").textContent = `${profile.full_name} — ${hospitalName}`;
  document.getElementById("pinError").textContent = "";

  document.getElementById("staffLockCard").classList.add("hidden");
  document.getElementById("staffDashboard").classList.remove("hidden");

  const quickScanBtn = document.getElementById("quickScanBtn");
  const clinicalControls = document.getElementById("clinicalControlsBlock");
  const clinicalQueue = document.getElementById("clinicalQueueSection");
  const adminCard = document.getElementById("adminProvisionCard");

  if (isITAdmin) {
    document.getElementById("staffFilterLabel").textContent =
      `IT Governance for ${hospitalName} • Zero access to patient bookings or clinical records`;
    quickScanBtn.classList.add("hidden");
    clinicalControls.classList.add("hidden");
    clinicalQueue.classList.add("hidden");

    adminCard.classList.remove("hidden");
    document.getElementById("itHospitalBadge").textContent =
      `${profile.hospital} • ${isMainAdmin ? "MAIN IT ADMIN (FULL AUTHORITY)" : "JUNIOR IT STAFF (CLINICAL PROVISIONING)"}`;
    document.getElementById("itGovernanceNote").textContent = isMainAdmin
      ? `Main IT Admin for ${hospitalName}: Manage Junior IT Staff (max 2) & Clinical Staff • Protected from blocking`
      : `Junior IT Staff for ${hospitalName}: Add/revoke Nurses & Receptionists only • Patient data hidden`;

    const newStaffHosp = document.getElementById("newStaffHospitalInput");
    newStaffHosp.value = profile.hospital;
    newStaffHosp.disabled = !isMainAdmin; // Completely unlocked for Main IT Admin

    // Change the label so it doesn't say "(Locked)" anymore for Main IT Admin
    
    const hospLabel = document.querySelector('label[for="newStaffHospitalInput"]');
    if (hospLabel) {
      hospLabel.textContent = isMainAdmin ? "Assigned Hospital" : "Assigned Hospital (Locked)";
    }

    // Populate Role dropdown based on Main IT Admin vs Junior IT Staff
    const roleSelect = document.getElementById("newStaffRoleInput");
    roleSelect.innerHTML = isMainAdmin
      ? `<option value="receptionist">Receptionist (Clinical)</option>
         <option value="nurse">Triage Nurse (Clinical)</option>
         <option value="admin">Junior IT Staff (Max 2 per Hospital)</option>`
      : `<option value="receptionist">Receptionist (Clinical)</option>
         <option value="nurse">Triage Nurse (Clinical)</option>`;

    toggleUnitCheckboxesVisibility();
    await loadIssuedStaffRegistry();
  } else {
    const units = Array.isArray(profile.assigned_units) && profile.assigned_units.length > 0
      ? profile.assigned_units
      : Object.keys(DEPARTMENTS);
    const unitNames = units.map((u) => DEPARTMENTS[u] || u).join(", ");

    document.getElementById("staffFilterLabel").textContent =
      `Assigned Units: ${unitNames} • Permanent profile (IT-managed)`;
    quickScanBtn.classList.remove("hidden");
    clinicalControls.classList.remove("hidden");
    clinicalQueue.classList.remove("hidden");
    adminCard.classList.add("hidden");

    populateClinicalDeptFilter(units);
    initStaffClosureControls(units);
    renderStaffQueue();
  }

  return true;
}

function toggleUnitCheckboxesVisibility() {
  const roleVal = document.getElementById("newStaffRoleInput")?.value;
  const unitsField = document.getElementById("unitCheckboxesField");
  if (!unitsField) return;
  if (roleVal === "admin") {
    unitsField.classList.add("hidden");
  } else {
    unitsField.classList.remove("hidden");
  }
}

window.toggleStaffAccess = async function (userId, targetName, newStatus) {
  if (!supabaseClient || staffProfile?.role !== "admin") return;

  const updatePayload = newStatus
    ? { is_active: true, unauthorized_attempts: 0, block_reason: null }
    : { is_active: false, block_reason: `Revoked by ${staffProfile.full_name}` };

  const { error } = await supabaseClient
    .from("staff_profiles")
    .update(updatePayload)
    .eq("user_id", userId)
    .eq("hospital", staffProfile.hospital);

  if (error) {
    showToast("Action blocked by security policy: " + error.message);
  } else {
    await supabaseClient.rpc("log_it_action", {
      p_action: newStatus ? "UNBLOCK_STAFF" : "REVOKE_STAFF",
      p_target: targetName,
      p_details: newStatus ? "Access restored & strikes reset to 0" : "Account access revoked"
    });
    showToast(newStatus ? `${targetName} unblocked!` : `${targetName} access revoked!`);
    loadIssuedStaffRegistry();
  }
};

function switchItSubtab(tab) {
  activeItSubtab = tab;
  document.getElementById("tabItClinicalList")?.classList.toggle("active", tab === "clinical");
  document.getElementById("tabItAdminList")?.classList.toggle("active", tab === "it");
  document.getElementById("tabItAuditLog")?.classList.toggle("active", tab === "audit");
  loadIssuedStaffRegistry();
}

  async function loadIssuedStaffRegistry() {
  const listEl = document.getElementById("issuedStaffList");
  if (!supabaseClient || !listEl || staffProfile?.role !== "admin") return;

  const assignedHosp = staffProfile.hospital;
  const hospitalFullName = HOSPITALS[assignedHosp] || assignedHosp;
  const isMainAdmin = staffProfile.is_main_admin === true;

  const [{ data: registry }, { data: profiles }, { data: logs }] = await Promise.all([
    supabaseClient
      .from("hospital_staff_registry")
      .select("staff_id, full_name, hospital, role, assigned_units, is_main_admin, is_claimed")
      .eq("hospital", assignedHosp)
      .order("created_at", { ascending: false }),
    supabaseClient
      .from("staff_profiles")
      .select("user_id, full_name, hospital, role, assigned_units, is_main_admin, is_active, unauthorized_attempts, block_reason")
      .eq("hospital", assignedHosp),
    supabaseClient
      .from("audit_logs")
      .select("actor_name, actor_role, action, target_name, details, created_at")
      .eq("hospital", assignedHosp)
      .order("created_at", { ascending: false })
      .limit(40)
  ]);

  if (activeItSubtab === "audit") {
    const rows = logs || [];
    listEl.innerHTML =
      "<strong>" + escapeHtml(hospitalFullName) + " — 72-Hour Rolling Security Audit Log (" + rows.length + "):</strong>" +
      '<p class="muted" style="margin:4px 0 8px;">Entries automatically purge 72 hours after creation.</p>' +
      (rows.length === 0
        ? '<p class="muted">No governance or security events logged in the past 72 hours.</p>'
        : rows
            .map((l) => {
              const when = new Date(l.created_at).toLocaleString();
              const isAlert = l.action.includes("BLOCK") || l.action.includes("STRIKE") || l.action.includes("WARNING");
              const color = isAlert ? "#dc2626" : "#0f766e";
              return (
                '<div style="padding:7px 0; border-bottom:1px solid #e2e8f0;">' +
                  '<span style="font-weight:700; color:' + color + ';">[' + escapeHtml(l.action) + ']</span> ' +
                  '<strong>' + escapeHtml(l.actor_name) + '</strong> (' + escapeHtml(l.actor_role) + ') → ' + escapeHtml(l.target_name || "") +
                  '<div class="muted" style="font-size:0.76rem;">' + escapeHtml(l.details || "") + " • " + escapeHtml(when) + '</div>' +
                '</div>'
              );
            })
            .join(""));
    return;
  }

  if (activeItSubtab === "it") {
    const itRegistry = (registry || []).filter((r) => r.role === "admin");
    const itProfiles = (profiles || []).filter((p) => p.role === "admin");
    const juniorCount = itProfiles.filter((p) => !p.is_main_admin).length;

    let html =
      "<strong>" + escapeHtml(hospitalFullName) + " — Authorized IT Admin Staff (1 Main + " + juniorCount + "/2 Junior):</strong>" +
      '<p class="muted" style="margin:4px 0 8px;">Main IT Admin is protected from blocking. Only Main IT Admin can add or revoke Junior IT Staff.</p>';

    html += itProfiles
      .map((p) => {
        const active = p.is_active !== false;
        const safeName = escapeHtml(p.full_name).replace(/'/g, "");
        const badge = p.is_main_admin
          ? '<span style="background:#0f766e; color:#fff; font-size:0.68rem; font-weight:700; padding:2px 6px; border-radius:6px; margin-left:6px;">MAIN IT ADMIN (PROTECTED)</span>'
          : '<span style="background:#e2e8f0; color:#334155; font-size:0.68rem; font-weight:700; padding:2px 6px; border-radius:6px; margin-left:6px;">JUNIOR IT STAFF</span>';

        const status = active
          ? '<span style="color:#0f766e; font-weight:600; font-size:0.78rem;">● Active</span>'
          : '<span style="color:#dc2626; font-weight:600; font-size:0.78rem;">⛔ Blocked</span>';

        const actionBtn = p.is_main_admin
          ? '<span class="muted" style="font-size:0.75rem;">Immune</span>'
          : isMainAdmin
          ? active
            ? '<button type="button" class="btn-danger btn-sm" onclick="toggleStaffAccess(\'' + p.user_id + '\', \'' + safeName + '\', false)">Revoke IT</button>'
            : '<button type="button" class="btn-primary btn-sm" style="width:auto;" onclick="toggleStaffAccess(\'' + p.user_id + '\', \'' + safeName + '\', true)">Unblock IT</button>'
          : '<span class="muted" style="font-size:0.75rem;">Main IT Only</span>';

        return (
          '<div style="padding:8px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
            '<div>' +
              '<strong>' + escapeHtml(p.full_name) + '</strong> ' + badge + '<br>' +
              '<span class="muted" style="font-size:0.76rem;">Hospital: ' + escapeHtml(hospitalFullName) + ' • ' + status + '</span>' +
            '</div>' +
            actionBtn +
          '</div>'
        );
      })
      .join("");

    const pendingIt = itRegistry.filter((r) => !r.is_claimed);
    if (pendingIt.length > 0) {
      html += '<div style="margin-top:10px;"><strong>Pending IT Staff IDs (' + pendingIt.length + '):</strong></div>' +
        pendingIt
          .map((r) => '<div style="padding:5px 0; border-bottom:1px solid #e2e8f0;"><strong>' + escapeHtml(r.staff_id) + '</strong> — ' + escapeHtml(r.full_name) + ' (Pending Activation)</div>')
          .join("");
    }

    listEl.innerHTML = html;
    return;
  } 

  // Default Tab: Clinical Staff Registry (Nurses & Receptionists)
  const clinicalRegistry = (registry || []).filter((r) => r.role !== "admin");
  const clinicalProfiles = (profiles || []).filter((p) => p.role !== "admin");

  let html =
    "<strong>" + escapeHtml(hospitalFullName) + " — Issued Clinical Staff IDs (" + clinicalRegistry.length + "):</strong><br>" +
    (clinicalRegistry.length === 0
      ? '<p class="muted" style="margin-top:6px;">No Clinical Staff IDs issued for ' + escapeHtml(hospitalFullName) + ' yet.</p>'
      : clinicalRegistry
          .map((r) => {
            const units = (r.assigned_units || []).map((u) => DEPARTMENTS[u] || u).join(", ");
            const claimColor = r.is_claimed ? "#0f766e" : "#d97706";
            const claimText = r.is_claimed ? "● Active" : "○ Pending Signup";
            return (
              '<div style="padding:6px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; gap:8px;">' +
                '<div>' +
                  '<strong>' + escapeHtml(r.staff_id) + '</strong> — ' + escapeHtml(r.full_name) + ' (' + escapeHtml(r.role) + ')<br>' +
                  '<span class="muted" style="font-size:0.75rem;">🏥 ' + escapeHtml(hospitalFullName) + ' • Units: ' + escapeHtml(units || "All") + '</span>' +
                '</div>' +
                '<span style="color:' + claimColor + '; font-weight:600; white-space:nowrap;">' + claimText + '</span>' +
              '</div>'
            );
          })
          .join(""));

  html += '<div style="margin-top:16px;"><strong>Active Clinical Staff Access Control (' + clinicalProfiles.length + '):</strong></div>' +
    (clinicalProfiles.length === 0
      ? '<p class="muted" style="margin-top:6px;">No clinical staff have activated their accounts yet.</p>'
      : clinicalProfiles
          .map((p) => {
            const active = p.is_active !== false;
            const safeName = escapeHtml(p.full_name).replace(/'/g, "");
            const units = (p.assigned_units || []).map((u) => DEPARTMENTS[u] || u).join(", ");
            const strikeInfo = p.unauthorized_attempts > 0 ? " • ⚠️ " + p.unauthorized_attempts + " strike(s)" : "";
            const statusBadge = active
              ? '<span style="color:#0f766e; font-weight:600; font-size:0.78rem;">● Active' + strikeInfo + '</span>'
              : '<span style="color:#dc2626; font-weight:600; font-size:0.78rem;">⛔ Blocked</span>';

            const btnHtml = active
              ? '<button type="button" class="btn-danger btn-sm" onclick="toggleStaffAccess(\'' + p.user_id + '\', \'' + safeName + '\', false)">Revoke Access</button>'
              : '<button type="button" class="btn-primary btn-sm" style="width:auto;" onclick="toggleStaffAccess(\'' + p.user_id + '\', \'' + safeName + '\', true)">Unblock Access</button>';

            return (
              '<div style="padding:8px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
                '<div>' +
                  '<strong>' + escapeHtml(p.full_name) + '</strong> (' + escapeHtml(p.role) + ') ' + statusBadge + '<br>' +
                  '<span class="muted" style="font-size:0.75rem;">🏥 ' + escapeHtml(hospitalFullName) + ' • Units: ' + escapeHtml(units) + '</span>' +
                '</div>' +
                btnHtml +
              '</div>'
            );
          })
          .join(""));

  listEl.innerHTML = html;
}
  async function saveNewBooking(ticket) {
  if (supabaseClient) {
    const { error } = await supabaseClient.from("bookings").insert([ticket]);
    if (error) {
      showToast("Cloud sync error: " + error.message);
      return false;
    }
    await fetchFromSupabase();
    return true;
  } else {
    allBookings.push(ticket);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(allBookings));
    return true;
  }
}

async function updateBookingRecord(id, changes) {
  if (supabaseClient) {
    const { error } = await supabaseClient
      .from("bookings")
      .update(changes)
      .eq("id", id);
    if (error) {
      showToast("Update error: " + error.message);
      return;
    }
    await fetchFromSupabase();
  } else {
    const target = allBookings.find((b) => b.id === id);
    if (target) Object.assign(target, changes);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(allBookings));
  }
}

function refreshAllViews() {
  renderSlots();
  if (document.getElementById("panel-ticket").classList.contains("active")) {
    renderMyPass();
  }
  if (staffProfile && staffProfile.role !== "admin") {
    renderStaffClosureGrid();
    renderStaffQueue();
  }
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3200);
}

function switchTab(tabName) {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === "panel-" + tabName);
  });
  if (tabName === "ticket") renderMyPass();
  if (tabName === "staff" && staffProfile && staffProfile.role !== "admin") renderStaffQueue();
}

function updateCrowdBanner() {
  const hospital = document.getElementById("hospitalSelect").value;
  const dept = document.getElementById("deptSelect").value;
  const date = document.getElementById("dateInput").value;
  const visibleSlots = getVisibleTimeSlots();
  const visibleLabels = new Set(visibleSlots.map((s) => s.label));

  const filtered = allBookings.filter(
    (b) =>
      b.hospital === hospital &&
      b.dept === dept &&
      b.date === date &&
      visibleLabels.has(b.slot)
  );

  const openSlotsCount = visibleSlots.filter(
    (s) => !getSlotClosure(hospital, dept, date, s.label)
  ).length;
  const totalCap = openSlotsCount * SLOT_CAPACITY;
  const count = filtered.length;
  const pct = totalCap > 0 ? Math.min(100, Math.round((count / totalCap) * 100)) : 0;

  document.getElementById("bannerHospitalName").textContent = HOSPITALS[hospital];
  document.getElementById("bannerDeptName").textContent = DEPARTMENTS[dept] + " • " + date;
  document.getElementById("crowdCountText").textContent = count + " / " + totalCap + " daily slots booked";

  const fill = document.getElementById("crowdMeterFill");
  const pill = document.getElementById("crowdLevelBadge");
  const waitText = document.getElementById("crowdWaitText");

  fill.style.width = Math.max(8, pct) + "%";

  if (pct < 45) {
    pill.textContent = "Low Crowd";
    pill.className = "crowd-pill low";
    fill.style.background = "#0f766e";
    waitText.textContent = "Est. wait: ~10 mins";
  } else if (pct < 80) {
    pill.textContent = "Moderate Flow";
    pill.className = "crowd-pill moderate";
    fill.style.background = "#d97706";
    waitText.textContent = "Est. wait: ~20 mins";
  } else {
    pill.textContent = "High Demand";
    pill.className = "crowd-pill high";
    fill.style.background = "#dc2626";
    waitText.textContent = "Arrive strictly in window";
  }
}

function renderSlots() {
  const hospital = document.getElementById("hospitalSelect").value;
  const dept = document.getElementById("deptSelect").value;
  const date = document.getElementById("dateInput").value;
  const filtered = allBookings.filter(
    (b) => b.hospital === hospital && b.dept === dept && b.date === date
  );

  const grid = document.getElementById("slotsGrid");
  grid.innerHTML = "";

  const todayStr = getTodayISO();
  const currentHour = new Date().getHours();
  const slotsToRender = getVisibleTimeSlots();

    slotsToRender.forEach((slotObj) => {
    const slot = slotObj.label;
    const isPastToday = date === todayStr && currentHour >= slotObj.endHour;
    const closure = getSlotClosure(hospital, dept, date, slot);
    const taken = filtered.filter((b) => b.slot === slot).length;
    const left = SLOT_CAPACITY - taken;
    const isFull = left <= 0;

    if (selectedSlot === slot && (isPastToday || isFull || closure)) selectedSlot = null;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "slot-btn" + (selectedSlot === slot ? " selected" : "");
    btn.disabled = isPastToday || Boolean(closure);

    let capClass = "cap-open";
    let capText = left + " spots left";
    if (isPastToday) {
      capClass = "cap-full";
      capText = "Passed — Closed";
    } else if (closure) {
      capClass = "cap-full";
      capText = closure.reason ? escapeHtml(closure.reason) : "Closed — Holiday";
      btn.style.opacity = "0.65";
    } else if (isFull) {
      capClass = "cap-full";
      capText = "No slot available";
      btn.style.opacity = "0.65";
    } else if (left === 1) {
      capClass = "cap-low";
      capText = "1 spot left";
    }

    btn.innerHTML =
      '<span class="slot-time">' + slot + '</span>' +
      '<span class="slot-cap ' + capClass + '">' + capText + '</span>';

    btn.addEventListener("click", () => {
      if (closure) {
        showToast("This window is closed (" + (closure.reason || "Holiday / Staff Away") + ").");
        return;
      }
      if (isFull) {
        showToast("No slot available for this hour. Please choose another time.");
        return;
      }
      selectedSlot = slot;
      renderSlots();
    });

    grid.appendChild(btn);
  });

  updateCrowdBanner();
}

function generateTicketId(hospital, dept) {
  const randomSuffix = Math.floor(100 + Math.random() * 899);
  return hospital + "-" + dept + "-" + randomSuffix;
}

function findBlockingExistingBooking(phone, selectedDate) {
  const normPhone = normalizePhone(phone);
  const nowMs = Date.now();
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;

  for (const b of allBookings) {
    if (normalizePhone(b.phone) !== normPhone) continue;

    if (b.status === "Booked" || b.status === "Checked-In") {
      return {
        reason: "Active appointment (" + b.id + " at " + (HOSPITALS[b.hospital] || b.hospital) + ") is already " + b.status + ". Complete it before booking again.",
        ticket: b
      };
    }
    const createdMs = b.created_at ? Date.parse(b.created_at) : NaN;
    if ((!Number.isNaN(createdMs) && nowMs - createdMs < twentyFourHoursMs) || b.date === selectedDate) {
      return {
        reason: "Only 1 booking allowed per 24 hours (existing pass: " + b.id + ").",
        ticket: b
      };
    }
  }

  try {
    const meta = JSON.parse(localStorage.getItem(LAST_BOOKING_META_KEY) || "null");
    if (meta && meta.phone === normPhone && nowMs - meta.timestamp < twentyFourHoursMs) {
      const existing = allBookings.find((b) => b.id === meta.id) || null;
      if (existing && (existing.status === "Booked" || existing.status === "Checked-In" || existing.date === selectedDate)) {
        return {
          reason: "Only 1 booking allowed per 24 hours (existing pass: " + meta.id + ").",
          ticket: existing
        };
      }
    }
  } catch (_) {}

  return null;
}
  async function handleBookingSubmit(e) {
  e.preventDefault();
  if (!selectedSlot) {
showToast("Please select a 1-hour arrival window first.");
    return;
  }

  const submitBtn = document.getElementById("bookSubmitBtn");
  submitBtn.disabled = true;
  submitBtn.textContent = "Checking Eligibility...";

  const hospital = document.getElementById("hospitalSelect").value;
  const dept = document.getElementById("deptSelect").value;
  const date = document.getElementById("dateInput").value;
  const priority = document.getElementById("prioritySelect").value;
  const name = document.getElementById("patientName").value.trim();
  const phone = document.getElementById("patientPhone").value.trim();
  const note = document.getElementById("visitNote").value.trim();

  if (supabaseClient) {
    await Promise.all([fetchFromSupabase(), fetchClosures()]);
  }

  const activeClosure = getSlotClosure(hospital, dept, date, selectedSlot);
  if (activeClosure) {
    submitBtn.disabled = false;
    submitBtn.textContent = "Confirm Staggered Slot & Generate QR Pass";
    showToast("Selected window was closed by hospital reception: " + (activeClosure.reason || "Holiday / Staff Away"));
    selectedSlot = null;
    renderSlots();
    return;
  }

  const conflict = findBlockingExistingBooking(phone, date);

  
  if (conflict) {
    submitBtn.disabled = false;
    submitBtn.textContent = "Confirm Staggered Slot & Generate QR Pass";
    showToast(conflict.reason);
    if (conflict.ticket) {
      localStorage.setItem(LAST_TICKET_KEY, conflict.ticket.id);
      switchTab("ticket");
    }
    return;
  }

  const slotCount = allBookings.filter(
    (b) => b.hospital === hospital && b.dept === dept && b.date === date && b.slot === selectedSlot
  ).length;

  if (slotCount >= SLOT_CAPACITY) {
    showToast("No slot available for this hour. Please pick another.");
    selectedSlot = null;
    submitBtn.disabled = false;
    submitBtn.textContent = "Confirm Staggered Slot & Generate QR Pass";
    renderSlots();
    return;
  }

  submitBtn.textContent = "Confirming Slot...";

  const newTicket = {
    id: generateTicketId(hospital, dept),
    hospital,
    dept,
    date,
    slot: selectedSlot,
    name,
    phone,
    note: note || "General Consultation",
    priority,
    status: "Booked"
  };

  const ok = await saveNewBooking(newTicket);
  submitBtn.disabled = false;
  submitBtn.textContent = "Confirm Staggered Slot & Generate QR Pass";

  if (ok) {
    localStorage.setItem(LAST_TICKET_KEY, newTicket.id);
    localStorage.setItem(
      LAST_BOOKING_META_KEY,
      JSON.stringify({
        id: newTicket.id,
        phone: normalizePhone(phone),
        timestamp: Date.now()
      })
    );
    document.getElementById("bookingForm").reset();
    document.getElementById("dateInput").value = date;
    selectedSlot = null;
    renderSlots();
        showToast("Booked! Pass " + newTicket.id + " synced.");
    switchTab("ticket");
  }
}

function renderMyPass() {
  const container = document.getElementById("ticketContainer");
  const lastId = localStorage.getItem(LAST_TICKET_KEY);
  const ticket = lastId ? allBookings.find((b) => b.id === lastId) : null;

  if (!ticket) {
    container.innerHTML =
      '<div class="card">' +
        '<p class="muted" style="margin-bottom:12px;">No active appointment pass found. Book a time slot first.</p>' +
        '<button class="btn-primary" onclick="switchTab(\'patient\')">Book New Appointment</button>' +
      '</div>';
    return;
  }

  // Once marked "Seen", remove the QR code so the patient can book a fresh visit
  if (ticket.status === "Seen") {
    localStorage.removeItem(LAST_TICKET_KEY);
    localStorage.removeItem(LAST_BOOKING_META_KEY);
    container.innerHTML =
      '<div class="card" style="text-align:center; padding:24px 18px;">' +
        '<span class="badge-live" style="background:#dcfce7; color:#15803d;">VISIT COMPLETED</span>' +
        '<h3 style="margin-top:8px;">Consultation Completed</h3>' +
        '<p class="muted" style="margin:6px 0 16px;">Your previous QR pass (' + escapeHtml(ticket.id) + ') has expired now that you have been seen. You can obtain a new QR pass for your next visit.</p>' +
        '<button class="btn-primary" onclick="switchTab(\'patient\')">Obtain New QR Pass</button>' +
      '</div>';
    return;
  }

  const prio = escapeHtml(ticket.priority || "Routine");

  container.innerHTML =
    '<div class="ticket-pass">' +
      '<div class="ticket-top">' +
        '<div>' +
          '<div style="font-size:0.75rem; opacity:0.88;">DIGITAL QR QUEUE PASS</div>' +
          '<div class="ticket-code">' + escapeHtml(ticket.id) + '</div>' +
        '</div>' +
        '<span class="badge-live" style="background:#fff;">' + escapeHtml(ticket.status).toUpperCase() + '</span>' +
      '</div>' +
      '<div class="qr-section">' +
        '<div id="qrcodeBox"></div>' +
        '<span class="qr-caption">Show this QR code at Hospital Reception for 2-second check-in</span>' +
      '</div>' +
      '<div class="ticket-body">' +
        '<div class="ticket-row"><span class="ticket-label">Patient</span><span class="ticket-val">' + escapeHtml(ticket.name) + '</span></div>' +
        '<div class="ticket-row"><span class="ticket-label">Triage Level</span><span class="ticket-val"><span class="prio-tag prio-' + prio + '">' + prio + '</span></span></div>' +
        '<div class="ticket-row"><span class="ticket-label">Hospital</span><span class="ticket-val">' + escapeHtml(HOSPITALS[ticket.hospital]) + '</span></div>' +
        '<div class="ticket-row"><span class="ticket-label">Department</span><span class="ticket-val">' + escapeHtml(DEPARTMENTS[ticket.dept]) + '</span></div>' +
        '<div class="ticket-row"><span class="ticket-label">Date</span><span class="ticket-val">' + escapeHtml(ticket.date) + '</span></div>' +
        '<div class="ticket-row"><span class="ticket-label">Arrival Window</span><span class="ticket-val" style="color:#0f766e;">' + escapeHtml(ticket.slot) + '</span></div>' +
      '</div>' +
      '<div class="ticket-actions">' +
        '<button class="btn-primary" id="copyWhatsappBtn">Copy for WhatsApp</button>' +
        '<button class="btn-outline" id="newBookingBtn">Back to Booking</button>' +
      '</div>' +
    '</div>';

  if (window.QRCode) {
    new QRCode(document.getElementById("qrcodeBox"), {
      text: JSON.stringify({
        id: ticket.id,
        hospital: ticket.hospital,
        dept: ticket.dept,
        slot: ticket.slot,
        priority: ticket.priority || "Routine"
      }),
      width: 136,
      height: 136,
      colorDark: "#0f172a",
      colorLight: "#ffffff"
    });
  }

  document.getElementById("copyWhatsappBtn").addEventListener("click", () => {
    const text =
      "*MediQueue GM — Appointment Pass*\n" +
      "Ticket ID: *" + ticket.id + "* (" + (ticket.priority || "Routine") + ")\n" +
      "Patient: " + ticket.name + "\n" +
      "Hospital: " + HOSPITALS[ticket.hospital] + "\n" +
      "Department: " + DEPARTMENTS[ticket.dept] + "\n" +
      "Date: " + ticket.date + "\n" +
      "Arrival Window: *" + ticket.slot + "*";

    navigator.clipboard.writeText(text).then(() => {
      showToast("Pass copied! Ready to paste in WhatsApp.");
    });
  });

  document.getElementById("newBookingBtn").addEventListener("click", () => switchTab("patient"));
}

function renderStaffQueue() {
  if (!staffProfile || staffProfile.role === "admin") return;

  const assignedHosp = staffProfile.hospital;
  const allowedUnits = Array.isArray(staffProfile.assigned_units) && staffProfile.assigned_units.length > 0
    ? staffProfile.assigned_units
    : Object.keys(DEPARTMENTS);

  const deptFilter = document.getElementById("staffDeptFilter").value;
  const dateFilter = document.getElementById("staffDateFilter").value;
  const todayStr = getTodayISO();

  const filtered = allBookings
    .filter((b) => {
      const matchHosp = b.hospital === assignedHosp;
      const matchAllowedUnit = allowedUnits.includes(b.dept);
      const matchDept = deptFilter === "ALL" || b.dept === deptFilter;
      const matchDate = dateFilter === "ALL" || b.date === todayStr;
      return matchHosp && matchAllowedUnit && matchDept && matchDate;
    })
    .sort((a, b) => {
      const wA = PRIORITY_WEIGHT[a.priority || "Routine"] || 3;
      const wB = PRIORITY_WEIGHT[b.priority || "Routine"] || 3;
      return wA - wB;
    });

  document.getElementById("kpiTotal").textContent = filtered.length;
  document.getElementById("kpiUrgent").textContent = filtered.filter(
    (b) => (b.priority === "Urgent" || b.priority === "Priority") && b.status !== "Seen"
  ).length;
  document.getElementById("kpiCheckedIn").textContent = filtered.filter((b) => b.status === "Checked-In").length;
  document.getElementById("kpiSeen").textContent = filtered.filter((b) => b.status === "Seen").length;

  const list = document.getElementById("staffQueueList");
  if (filtered.length === 0) {
    list.innerHTML =
      '<div class="card"><p class="muted">No patient bookings in your assigned units at ' +
      escapeHtml(HOSPITALS[assignedHosp] || assignedHosp) +
      ' match this filter.</p></div>';
    return;
  }

  list.innerHTML = filtered
    .map((item) => {
      const prio = escapeHtml(item.priority || "Routine");
      const safeId = escapeHtml(item.id);
      const statusClass =
        item.status === "Seen"
          ? "status-seen"
          : item.status === "Checked-In"
          ? "status-checked-in"
          : "status-booked";

      const checkInBtn = item.status === "Booked"
        ? '<button class="btn-secondary btn-sm" onclick="updatePatientStatus(\'' + safeId + '\', \'Checked-In\')">Check In</button>'
        : "";
      const seenBtn = item.status !== "Seen"
        ? '<button class="btn-primary btn-sm" onclick="updatePatientStatus(\'' + safeId + '\', \'Seen\')">Mark Seen</button>'
        : '<span class="muted" style="font-size:0.75rem;">Completed</span>';
      const urgentBtn = prio !== "Urgent" && item.status !== "Seen"
        ? '<button class="btn-danger btn-sm" onclick="escalatePriority(\'' + safeId + '\')">Flag Urgent</button>'
        : "";

      return (
        '<div class="queue-item border-' + prio + '">' +
          '<div class="queue-meta">' +
            '<h4>' + safeId + ' — ' + escapeHtml(item.name) + ' <span class="prio-tag prio-' + prio + '">' + prio + '</span></h4>' +
            '<p>' + escapeHtml(HOSPITALS[item.hospital]) + ' • ' + escapeHtml(DEPARTMENTS[item.dept]) + '</p>' +
            '<p><strong>' + escapeHtml(item.slot) + '</strong> (' + escapeHtml(item.date) + ') • ' + escapeHtml(item.phone) + '</p>' +
            '<p>Note: ' + escapeHtml(item.note) + '</p>' +
            '<span class="status-tag ' + statusClass + '">' + escapeHtml(item.status) + '</span>' +
          '</div>' +
          '<div class="queue-btns">' + checkInBtn + seenBtn + urgentBtn + '</div>' +
        '</div>'
      );
    })
    .join("");
}
window.updatePatientStatus = async function (id, newStatus) {
  await updateBookingRecord(id, { status: newStatus });
  refreshAllViews();
  showToast(id + " marked as " + newStatus);
};

window.escalatePriority = async function (id) {
  await updateBookingRecord(id, { priority: "Urgent" });
  refreshAllViews();
  showToast(id + " escalated to URGENT priority!");
};

// LIVE CAMERA QR SCANNER + MANUAL FALLBACK (UNIT-SCOPED)
// =========================================================
async function processCheckInCode(rawCode) {
  if (!staffProfile || staffProfile.role === "admin") return;
  let ticketId = String(rawCode || "").trim();
  if (!ticketId) return;

  try {
    const parsed = JSON.parse(ticketId);
    if (parsed.id) ticketId = parsed.id;
  } catch (_) {}

  const allowedUnits = Array.isArray(staffProfile.assigned_units) && staffProfile.assigned_units.length > 0
    ? staffProfile.assigned_units
    : Object.keys(DEPARTMENTS);

  const match = allBookings.find(
    (b) =>
      b.id.toLowerCase() === ticketId.toLowerCase() &&
      b.hospital === staffProfile.hospital &&
      allowedUnits.includes(b.dept)
  );

  if (match) {
    await updateBookingRecord(match.id, { status: "Checked-In" });
    refreshAllViews();
    await closeQrScannerModal();
    showToast("QR Verified: " + match.name + " (" + match.id + ") Checked In!");
  } else {
    showToast('Ticket "' + ticketId + '" not found in your assigned hospital/units.');
  }
}

async function openQrScannerModal() {
  const modal = document.getElementById("qrScannerModal");
  modal.classList.remove("hidden");

  if (window.Html5Qrcode) {
    try {
      html5QrScanner = new window.Html5Qrcode("qrReaderContainer");
      await html5QrScanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 200, height: 200 } },
        (decodedText) => {
          processCheckInCode(decodedText);
        },
        () => {}
      );
    } catch (_) {
      document.getElementById("qrReaderContainer").innerHTML =
        '<p style="color:#fff; padding:24px; text-align:center; font-size:0.84rem;">Camera unavailable or permission denied. Enter the Ticket ID manually below.</p>';
    }
  }
}

async function closeQrScannerModal() {
  const modal = document.getElementById("qrScannerModal");
  modal.classList.add("hidden");
  if (html5QrScanner) {
    try {
      await html5QrScanner.stop();
      html5QrScanner.clear();
    } catch (_) {}
    html5QrScanner = null;
  }
  document.getElementById("qrReaderContainer").innerHTML = "";
}

function setPortalLane(lane) {
  selectedPortalLane = lane;
  const clinBtn = document.getElementById("selectClinicalLaneBtn");
  const itBtn = document.getElementById("selectItLaneBtn");
  const heading = document.getElementById("loginLaneHeading");
  const desc = document.getElementById("loginLaneDesc");
  const submitBtn = document.getElementById("unlockStaffBtn");
  const emailInput = document.getElementById("staffEmailInput");
  const errorEl = document.getElementById("pinError");

  if (errorEl) errorEl.textContent = "";

  if (lane === "it") {
    clinBtn?.classList.remove("active");
    itBtn?.classList.add("active");
    if (heading) heading.textContent = "Hospital IT Admin Sign In";
    if (desc) desc.textContent = "Local IT identity governance only. Zero access to patient bookings or clinical details.";
    if (submitBtn) submitBtn.textContent = "Sign In to IT Admin Portal";
    if (emailInput) emailInput.placeholder = "e.g., admin@efsth.gm";
  } else {
    itBtn?.classList.remove("active");
    clinBtn?.classList.add("active");
    if (heading) heading.textContent = "Receptionist / Nurse Sign In";
    if (desc) desc.textContent = "Sign into your assigned hospital facility to view bookings for your corresponding clinical units.";
    if (submitBtn) submitBtn.textContent = "Sign In to Receptionist / Nurse Portal";
    if (emailInput) emailInput.placeholder = "e.g., nurse@efsth.gm";
  }
}

function applyPortalMode() {
  const params = new URLSearchParams(window.location.search);
  const isStaffPortal = params.get("staff") === "1";
  const mainTabs = document.getElementById("mainTabs");
  const tabPatient = document.getElementById("tabPatient");
  const tabTicket = document.getElementById("tabTicket");
  const tabStaff = document.getElementById("tabStaff");
  const crowdBanner = document.getElementById("crowdBanner");
  const subtitle = document.getElementById("portalSubtitle");
  const switchLink = document.getElementById("portalSwitchLink");

  if (isStaffPortal) {
    if (mainTabs) {
      mainTabs.classList.remove("tabs-2");
      mainTabs.classList.add("tabs-1");
    }
    if (tabPatient) tabPatient.style.display = "none";
    if (tabTicket) tabTicket.style.display = "none";
    if (tabStaff) tabStaff.style.display = "inline-block";
    if (crowdBanner) crowdBanner.style.display = "none";
    if (subtitle) subtitle.textContent = "Separated Clinical Triage & Hospital IT Portals";
    if (switchLink) {
      switchLink.href = "/";
      switchLink.textContent = "← Patient Portal";
    }
    // 1. Hide the warning text under "Select Your Authorized Workstation"
    const lockCard = document.getElementById("staffLockCard");
    const warningText = lockCard?.querySelector(":scope > p.muted");
    if (warningText) warningText.style.display = "none";

    // 2. Move "Sign In" and "Activate Issued Staff ID" right under "Hospital Staff Portal"
    const loginBtn = document.getElementById("showStaffLoginBtn");
    const toggleRow = loginBtn?.parentElement;
    const container = document.querySelector("main.container");
    if (toggleRow && container) {
      toggleRow.classList.add("staff-top-toggle-row");
      container.insertBefore(toggleRow, container.firstChild);
    }

    switchTab("staff");
  } else {
    if (mainTabs) {
      mainTabs.classList.remove("tabs-1");
      mainTabs.classList.add("tabs-2");
    }
    if (tabPatient) tabPatient.style.display = "inline-block";
    if (tabTicket) tabTicket.style.display = "inline-block";
    if (tabStaff) tabStaff.style.display = "none";
    if (subtitle) subtitle.textContent = "Staggered Hospital Appointment & Triage System";
    if (switchLink) {
      switchLink.href = "/?staff=1";
      switchLink.textContent = "Staff Portal →";
    }
    switchTab("patient");
  }
}
function initStaffClosureControls(allowedUnits) {
  const deptSel = document.getElementById("closureDeptSelect");
  const dateInp = document.getElementById("closureDateInput");
  if (!deptSel || !dateInp) return;

  const units = Array.isArray(allowedUnits) && allowedUnits.length > 0
    ? allowedUnits
    : Object.keys(DEPARTMENTS);

  deptSel.innerHTML = units
    .filter((code) => DEPARTMENTS[code])
    .map((code) => `<option value="${code}">${escapeHtml(DEPARTMENTS[code])}</option>`)
    .join("");

  dateInp.value = getTodayISO();
  dateInp.min = getTodayISO();
  renderStaffClosureGrid();
}

async function saveClosureRecord(record) {
  allClosures = allClosures.filter(
    (c) =>
      !(
        c.hospital === record.hospital &&
        c.dept === record.dept &&
        c.date === record.date &&
        c.slot === record.slot
      )
  );
  allClosures.push(record);
  localStorage.setItem(CLOSURES_STORAGE_KEY, JSON.stringify(allClosures));

  if (supabaseClient) {
    const { error } = await supabaseClient
      .from("slot_closures")
      .upsert([record], { onConflict: "hospital,dept,date,slot" });
    if (error) {
      console.warn("Supabase slot_closures sync warning (saved locally):", error.message);
    } else {
      await fetchClosures();
    }
  }
}

async function removeClosureRecord(hospital, dept, date, slot) {
  allClosures = allClosures.filter(
    (c) =>
      !(
        c.hospital === hospital &&
        c.dept === dept &&
        c.date === date &&
        c.slot === slot
      )
  );
  localStorage.setItem(CLOSURES_STORAGE_KEY, JSON.stringify(allClosures));

  if (supabaseClient) {
    await supabaseClient
      .from("slot_closures")
      .delete()
      .eq("hospital", hospital)
      .eq("dept", dept)
      .eq("date", date)
      .eq("slot", slot);
  }
}

async function setFullDayClosure(shouldClose) {
  if (!staffProfile || staffProfile.role === "admin") return;
  const hospital = staffProfile.hospital;
  const dept = document.getElementById("closureDeptSelect").value;
  const date = document.getElementById("closureDateInput").value;
  const reason = document.getElementById("closureReasonInput").value.trim() || "Public Holiday — Closed";

  if (!date) return showToast("Select a date first.");

  if (shouldClose) {
    await saveClosureRecord({
      hospital,
      dept,
      date,
      slot: "ALL_DAY",
      reason,
      updated_by: staffProfile.full_name
    });
    showToast(`Closed all 24h slots on ${date} (${reason})`);
  } else {
    allClosures = allClosures.filter(
      (c) => !(c.hospital === hospital && c.dept === dept && c.date === date)
    );
    localStorage.setItem(CLOSURES_STORAGE_KEY, JSON.stringify(allClosures));
    if (supabaseClient) {
      await supabaseClient
        .from("slot_closures")
        .delete()
        .eq("hospital", hospital)
        .eq("dept", dept)
        .eq("date", date);
    }
    showToast(`Reopened all 24h slots on ${date}`);
  }
  refreshAllViews();
}

function renderStaffClosureGrid() {
  const grid = document.getElementById("staffClosureSlotsGrid");
  if (!grid || !staffProfile || staffProfile.role === "admin") return;

  const hospital = staffProfile.hospital;
  const dept = document.getElementById("closureDeptSelect")?.value;
  const date = document.getElementById("closureDateInput")?.value;
  if (!dept || !date) return;

  grid.innerHTML = "";
  ALL_TIME_SLOTS.forEach((slotObj) => {
    const slot = slotObj.label;
    const closure = getSlotClosure(hospital, dept, date, slot);
    const isFullDay = closure?.slot === "ALL_DAY";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "slot-btn";
    if (closure) {
      btn.style.borderColor = "#dc2626";
      btn.style.background = "rgba(220, 38, 38, 0.08)";
    }

    btn.innerHTML =
      `<span class="slot-time">${slot}</span>` +
      `<span class="slot-cap ${closure ? "cap-full" : "cap-open"}">${
        closure ? "⛔ " + escapeHtml(closure.reason || "Closed") : "✅ Open (24h)"
      }</span>`;

    btn.addEventListener("click", async () => {
      if (isFullDay) {
        showToast("Full day is closed. Click 'Reopen Full Day' first to manage single hours.");
        return;
      }
      if (closure) {
        await removeClosureRecord(hospital, dept, date, slot);
        showToast(`Reopened ${slot}`);
      } else {
        const reason = document.getElementById("closureReasonInput").value.trim() || "Holiday / Staff Away";
        await saveClosureRecord({
          hospital,
          dept,
          date,
          slot,
          reason,
          updated_by: staffProfile.full_name
        });
        showToast(`Closed ${slot} (${reason})`);
      }
      refreshAllViews();
    });

    grid.appendChild(btn);
  });
}

function init() {
  populateFacilityDropdowns();
  const dateInput = document.getElementById("dateInput");
  dateInput.value = getTodayISO();
  dateInput.min = getTodayISO();

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  ["hospitalSelect", "deptSelect", "dateInput"].forEach((id) => {
    document.getElementById(id).addEventListener("change", () => {
      selectedSlot = null;
      renderSlots();
    });
  });

  const toggleHoursBtn = document.getElementById("toggleHoursBtn");
  if (toggleHoursBtn) {
    toggleHoursBtn.textContent = showAll24Hours ? "Clinic Hours (8am–6pm)" : "Show 24h";
    toggleHoursBtn.addEventListener("click", () => {
      showAll24Hours = !showAll24Hours;
      toggleHoursBtn.textContent = showAll24Hours ? "Clinic Hours (8am–6pm)" : "Show 24h";
      selectedSlot = null;
      renderSlots();
    });
  }

  document.getElementById("closureDeptSelect")?.addEventListener("change", renderStaffClosureGrid);
  document.getElementById("closureDateInput")?.addEventListener("change", renderStaffClosureGrid);
  document.getElementById("closeFullDayBtn")?.addEventListener("click", () => setFullDayClosure(true));
  document.getElementById("reopenFullDayBtn")?.addEventListener("click", () => setFullDayClosure(false));
  
  document.getElementById("bookingForm").addEventListener("submit", handleBookingSubmit);

  document.getElementById("selectClinicalLaneBtn")?.addEventListener("click", () => setPortalLane("clinical"));
  document.getElementById("selectItLaneBtn")?.addEventListener("click", () => setPortalLane("it"));

  document.getElementById("tabItClinicalList")?.addEventListener("click", () => switchItSubtab("clinical"));
  document.getElementById("tabItAdminList")?.addEventListener("click", () => switchItSubtab("it"));
  document.getElementById("tabItAuditLog")?.addEventListener("click", () => switchItSubtab("audit"));

  document.getElementById("newStaffRoleInput")?.addEventListener("change", toggleUnitCheckboxesVisibility);

  document.getElementById("staffLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById("pinError");
    const loginBtn = document.getElementById("unlockStaffBtn");
    errorEl.textContent = "";

    if (!supabaseClient) {
      errorEl.textContent = "Cloud connection unavailable. Check internet or reload.";
      return;
    }

    const selectedHospital = document.getElementById("loginHospitalSelect").value;
    const email = document.getElementById("staffEmailInput").value.trim();
    const password = document.getElementById("staffPasswordInput").value;

    loginBtn.disabled = true;
    loginBtn.textContent = "Verifying Credentials & Facility...";

    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error || !data?.user) {
      loginBtn.disabled = false;
      setPortalLane(selectedPortalLane);
      errorEl.textContent = error?.message || "Invalid email or password.";
      return;
    }

    const loaded = await loadStaffProfile(data.user, {
      lane: selectedPortalLane,
      hospital: selectedHospital
    });

    loginBtn.disabled = false;
    setPortalLane(selectedPortalLane);

    if (loaded) {
      document.getElementById("staffLoginForm").reset();
      document.getElementById("loginHospitalSelect").value = selectedHospital;
      showToast("Verified: " + staffProfile.full_name);
    }
  });

  const showLoginBtn = document.getElementById("showStaffLoginBtn");
  const showRegisterBtn = document.getElementById("showStaffRegisterBtn");
  const loginSection = document.getElementById("staffLoginSection");
  const registerSection = document.getElementById("staffRegisterSection");

  showLoginBtn.addEventListener("click", () => {
    loginSection.classList.remove("hidden");
    registerSection.classList.add("hidden");
    showLoginBtn.className = "btn-primary btn-sm";
    showRegisterBtn.className = "btn-outline btn-sm";
    document.getElementById("pinError").textContent = "";
  });

  showRegisterBtn.addEventListener("click", () => {
    registerSection.classList.remove("hidden");
    loginSection.classList.add("hidden");
    showRegisterBtn.className = "btn-primary btn-sm";
    showLoginBtn.className = "btn-outline btn-sm";
    document.getElementById("pinError").textContent = "";
  });

  document.getElementById("staffRegisterForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById("pinError");
    const regBtn = document.getElementById("registerStaffBtn");
    errorEl.textContent = "";

    if (!supabaseClient) {
          errorEl.textContent = "Cloud connection unavailable. Check internet or reload.";
      return;
    }

    const staffId = document.getElementById("regStaffIdInput").value.trim().toUpperCase();
    const fullName = document.getElementById("regFullNameInput").value.trim();
    const email = document.getElementById("regEmailInput").value.trim();
    const password = document.getElementById("regPasswordInput").value;

    regBtn.disabled = true;
    regBtn.textContent = "Verifying Staff ID...";

    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: {
          staff_id: staffId,
          full_name: fullName
        }
      }
    });

    if (error || !data?.user) {
      regBtn.disabled = false;
      regBtn.textContent = "Verify ID & Activate Account";
      const msg = error?.message || "Registration failed.";
      errorEl.textContent = msg.includes("Database error saving new user")
        ? "Invalid or already registered Hospital Staff ID. Contact local Hospital IT."
        : msg;
      return;
    }

    const loaded = await loadStaffProfile(data.user, {
      lane: selectedPortalLane,
      hospital: null
    });
    regBtn.disabled = false;
    regBtn.textContent = "Verify ID & Activate Account";

    if (loaded) {
      document.getElementById("staffRegisterForm").reset();
      showToast("Verified! Welcome " + staffProfile.full_name);
    }
  });

  document.getElementById("issueStaffForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!supabaseClient || staffProfile?.role !== "admin") return;

    const btn = document.getElementById("issueStaffBtn");
    const staff_id = document.getElementById("newStaffIdInput").value.trim().toUpperCase();
    const full_name = document.getElementById("newStaffNameInput").value.trim();
    const hospital = staffProfile.is_main_admin
      ? document.getElementById("newStaffHospitalInput").value
      : staffProfile.hospital;
    const role = document.getElementById("newStaffRoleInput").value;
    const checkedUnits = Array.from(
      document.querySelectorAll('input[name="assignedUnit"]:checked')
    ).map((cb) => cb.value);

    if (role !== "admin" && checkedUnits.length === 0) {
      showToast("Select at least one clinical unit for this staff member.");
      return;
    }

    const assigned_units = role === "admin" ? new Array() : checkedUnits;

    btn.disabled = true;
    btn.textContent = "Issuing ID...";

    const { error } = await supabaseClient
      .from("hospital_staff_registry")
      .insert([{ staff_id, full_name, hospital, role, assigned_units, is_main_admin: false }]);

    btn.disabled = false;
    btn.textContent = "+ Issue Approved Staff ID";

    if (error) {
      showToast("Error: " + error.message);
    } else {
      await supabaseClient.rpc("log_it_action", {
        p_action: "ISSUE_STAFF_ID",
        p_target: staff_id + " (" + full_name + ")",
        p_details: "Role: " + role + " | Units: " + (assigned_units.join(", ") || "IT Only")
      });

      document.getElementById("issueStaffForm").reset();
      document.getElementById("newStaffHospitalInput").value = hospital;
      document.querySelectorAll('input[name="assignedUnit"]').forEach((cb) => (cb.checked = true));
      toggleUnitCheckboxesVisibility();
      showToast("Issued " + staff_id + " for " + full_name + " (" + hospital + ")");
      loadIssuedStaffRegistry();
    }
  });

  document.getElementById("lockStaffBtn").addEventListener("click", async () => {
    if (supabaseClient) {
      await supabaseClient.auth.signOut();
    }
    staffProfile = null;
    currentAuthUserId = null;
    document.getElementById("staffDashboard").classList.add("hidden");
    document.getElementById("staffLockCard").classList.remove("hidden");
    showToast("Signed out of Workstation");
  });

  document.getElementById("quickScanBtn").addEventListener("click", openQrScannerModal);
  document.getElementById("closeQrModalBtn").addEventListener("click", closeQrScannerModal);

  document.getElementById("manualCheckInForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = document.getElementById("manualTicketInput").value;
    document.getElementById("manualTicketInput").value = "";
    processCheckInCode(val);
  });

  document.getElementById("staffDeptFilter").addEventListener("change", renderStaffQueue);
  document.getElementById("staffDateFilter").addEventListener("change", renderStaffQueue);

  applyPortalMode();
  initDataLayer();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

   const installBtn = document.getElementById("installAppBtn");
  if (installBtn) {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true ||
      localStorage.getItem("mediqueue_app_installed") === "1";

    if (!isStandalone) {
      installBtn.classList.remove("hidden");
    }

    installBtn.addEventListener("click", async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === "accepted") {
          localStorage.setItem("mediqueue_app_installed", "1");
          installBtn.classList.add("hidden");
        }
        deferredInstallPrompt = null;
      } else {
        localStorage.setItem("mediqueue_app_installed", "1");
        installBtn.classList.add("hidden");
        showToast("Tap your browser menu (⋮ or Share) → 'Add to Home Screen' to install.");
      }
    });
  }
}

document.addEventListener("DOMContentLoaded", init);

let deferredInstallPrompt = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const installBtn = document.getElementById("installAppBtn");
  if (installBtn && localStorage.getItem("mediqueue_app_installed") !== "1") {
    installBtn.classList.remove("hidden");
  }
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  localStorage.setItem("mediqueue_app_installed", "1");
  const installBtn = document.getElementById("installAppBtn");
  if (installBtn) installBtn.classList.add("hidden");
  showToast("MediQueue GM installed on your device!");
});

// SUPABASE CREDENTIALS (CONFIGURED)
// =========================================================
const SUPABASE_URL = "https://ggmsdvicirbfodswzilf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_jnJt6-2gsHXdbMdQEEWL5w_00k4bsE1";
// =========================================================

const STORAGE_KEY = "mediqueue_gm_bookings_v2";
const LAST_TICKET_KEY = "mediqueue_gm_last_ticket";
const LAST_BOOKING_META_KEY = "mediqueue_gm_last_booking_meta";
const SLOT_CAPACITY = 4;

// Single source of truth: add new hospitals or departments here in the future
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
let showAll24Hours = false;
let html5QrScanner = null;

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
  const newStaffHospSelect = document.getElementById("newStaffHospitalInput");
  const deptSelect = document.getElementById("deptSelect");
  const staffDeptFilter = document.getElementById("staffDeptFilter");

  if (hospSelect) hospSelect.innerHTML = hospitalOptions;
  if (newStaffHospSelect) newStaffHospSelect.innerHTML = hospitalOptions;
  if (deptSelect) deptSelect.innerHTML = deptOptions;
  if (staffDeptFilter) {
    staffDeptFilter.innerHTML = `<option value="ALL">All Departments</option>` + deptOptions;
  }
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
      await fetchFromSupabase();

      const { data: sessionData } = await supabaseClient.auth.getSession();
      if (sessionData?.session?.user) {
        await loadStaffProfile(sessionData.session.user);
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

// =========================================================
// ROLE SEPARATION: NURSE/RECEPTIONIST VS. LOCAL HOSPITAL IT
// =========================================================
async function loadStaffProfile(user) {
  if (!supabaseClient || !user) return false;

  const { data: profile, error } = await supabaseClient
    .from("staff_profiles")
    .select("user_id, full_name, hospital, role, is_active")
    .eq("user_id", user.id)
    .single();

  if (error || !profile || profile.is_active === false) {
    await supabaseClient.auth.signOut();
    staffProfile = null;
    currentAuthUserId = null;
    if (profile?.is_active === false) {
      document.getElementById("pinError").textContent =
        "Access blocked by your Hospital IT Department. Please contact local IT.";
    }
    return false;
  }

  staffProfile = profile;
  currentAuthUserId = user.id;

  const isITAdmin = profile.role === "admin";
  const hospitalName = HOSPITALS[profile.hospital] || profile.hospital;
  const roleLabel = isITAdmin ? "HOSPITAL IT ADMIN" : (profile.role || "nurse").toUpperCase();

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
      `Local IT Governance for ${hospitalName} • Clinical patient records are restricted`;
    quickScanBtn.classList.add("hidden");
    clinicalControls.classList.add("hidden");
    clinicalQueue.classList.add("hidden");

    adminCard.classList.remove("hidden");
    document.getElementById("itHospitalBadge").textContent = `${profile.hospital} IT DEPARTMENT`;
    document.getElementById("itGovernanceNote").textContent =
      `Manage staff IDs & account access strictly for ${hospitalName} • Clinical triage data is hidden from IT`;

    const newStaffHosp = document.getElementById("newStaffHospitalInput");
    newStaffHosp.value = profile.hospital;
    newStaffHosp.disabled = true;

    await loadIssuedStaffRegistry();
  } else {
    document.getElementById("staffFilterLabel").textContent =
      `Clinical Triage for ${hospitalName} • Urgent & Priority auto-sort to top`;
    quickScanBtn.classList.remove("hidden");
    clinicalControls.classList.remove("hidden");
    clinicalQueue.classList.remove("hidden");
    adminCard.classList.add("hidden");

    renderStaffQueue();
  }

  return true;
}

window.toggleStaffAccess = async function (userId, newStatus) {

  if (!supabaseClient || staffProfile?.role !== "admin") return;

  const { error } = await supabaseClient
    .from("staff_profiles")
    .update({ is_active: newStatus })
    .eq("user_id", userId)
    .eq("hospital", staffProfile.hospital);

  if (error) {
    showToast("Error: " + error.message);
  } else {
    showToast(newStatus ? "Staff access unblocked!" : "Staff access blocked!");
    loadIssuedStaffRegistry();
  }
};

async function loadIssuedStaffRegistry() {
  const listEl = document.getElementById("issuedStaffList");
  if (!supabaseClient || !listEl || staffProfile?.role !== "admin") return;

  const assignedHosp = staffProfile.hospital;

  const [{ data: registry }, { data: profiles }] = await Promise.all([
    supabaseClient
      .from("hospital_staff_registry")
      .select("staff_id, full_name, hospital, role, is_claimed")
      .eq("hospital", assignedHosp)
      .order("created_at", { ascending: false }),
    supabaseClient
      .from("staff_profiles")
      .select("user_id, full_name, hospital, role, is_active")
      .eq("hospital", assignedHosp)
  ]);

  if (!registry) return;

  let html =
    `<strong>${HOSPITALS[assignedHosp] || assignedHosp} — Issued Staff Registry (${registry.length}):</strong><br>` +
    (registry.length === 0
      ? `<p class="muted" style="margin-top:6px;">No Staff IDs issued for ${assignedHosp} yet.</p>`
      : registry
          .map(
            (r) =>
              `<div style="padding:6px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; gap:8px;">
                <span><strong>${escapeHtml(r.staff_id)}</strong> — ${escapeHtml(r.full_name)} (${escapeHtml(r.role)})</span>
                <span style="color:${r.is_claimed ? "#0f766e" : "#d97706"}; font-weight:600; white-space:nowrap;">
                  ${r.is_claimed ? "● Active" : "○ Pending Signup"}
                </span>
              </div>`
          )
          .join(""));

  if (profiles && profiles.length > 0) {
    html +=
      `<div style="margin-top:16px;"><strong>${assignedHosp} Staff Account Access Control (${profiles.length}):</strong></div>` +
      profiles
        .map((p) => {
          const active = p.is_active !== false;
          const isSelf = p.user_id === currentAuthUserId;
          const statusBadge = active
            ? `<span style="color:#0f766e; font-weight:600; font-size:0.8rem; margin-left:6px;">● Active</span>`
            : `<span style="color:#dc2626; font-weight:600; font-size:0.8rem; margin-left:6px;">⛔ Blocked</span>`;

          return `<div style="padding:8px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div>
              <span><strong>${escapeHtml(p.full_name)}</strong> (${escapeHtml(p.role)})</span>
              ${statusBadge}
            </div>
            ${
              isSelf
                ? `<span style="color:#0f766e; font-weight:600; font-size:0.8rem;">Current IT Admin</span>`
                : active
                ? `<button type="button" class="btn-danger btn-sm" onclick="toggleStaffAccess('${p.user_id}', false)">Block Access</button>`
                : `<button type="button" class="btn-primary btn-sm" style="width:auto;" onclick="toggleStaffAccess('${p.user_id}', true)">Unblock Access</button>`
            }
          </div>`;
        })
        .join("");
  }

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
    panel.classList.toggle("active", panel.id === `panel-${tabName}`);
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

  const totalCap = visibleSlots.length * SLOT_CAPACITY;
  const count = filtered.length;
  const pct = totalCap > 0 ? Math.min(100, Math.round((count / totalCap) * 100)) : 0;

  document.getElementById("bannerHospitalName").textContent = HOSPITALS[hospital];
  document.getElementById("bannerDeptName").textContent = `${DEPARTMENTS[dept]} • ${date}`;
  document.getElementById("crowdCountText").textContent = `${count} / ${totalCap} daily slots booked`;

  const fill = document.getElementById("crowdMeterFill");
  const pill = document.getElementById("crowdLevelBadge");
  const waitText = document.getElementById("crowdWaitText");

  fill.style.width = `${Math.max(8, pct)}%`;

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
    const taken = filtered.filter((b) => b.slot === slot).length;
    const left = SLOT_CAPACITY - taken;
    const isFull = left <= 0;

    if (selectedSlot === slot && (isPastToday || isFull)) selectedSlot = null;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "slot-btn" + (selectedSlot === slot ? " selected" : "");
    btn.disabled = isPastToday;

    let capClass = "cap-open";
    let capText = `${left} spots left`;
    if (isPastToday) {
      capClass = "cap-full";
      capText = "Passed — Closed";
    } else if (isFull) {
      capClass = "cap-full";
      capText = "No slot available";
      btn.style.opacity = "0.65";
    } else if (left === 1) {
      capClass = "cap-low";
      capText = "1 spot left";
    }

    btn.innerHTML = `
      <span class="slot-time">${slot}</span>
      <span class="slot-cap ${capClass}">${capText}</span>
    `;

    btn.addEventListener("click", () => {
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
  return `${hospital}-${dept}-${randomSuffix}`;
}

// =========================================================
// ANTI-STACKING & 24-HOUR COOLDOWN GUARD
// =========================================================
function findBlockingExistingBooking(phone, selectedDate) {
  const normPhone = normalizePhone(phone);
  const nowMs = Date.now();
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;

  for (const b of allBookings) {
    if (normalizePhone(b.phone) !== normPhone) continue;

    if (b.status === "Booked" || b.status === "Checked-In") {
      return {
        reason: `Active appointment (${b.id} at ${HOSPITALS[b.hospital] || b.hospital}) is already ${b.status}. Complete it before booking again.`,
        ticket: b
      };
    }

        const createdMs = b.created_at ? Date.parse(b.created_at) : NaN;
    if ((!Number.isNaN(createdMs) && nowMs - createdMs < twentyFourHoursMs) || b.date === selectedDate) {
      return {
        reason: `Only 1 booking allowed per 24 hours (existing pass: ${b.id}).`,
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
          reason: `Only 1 booking allowed per 24 hours (existing pass: ${meta.id}).`,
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

  if (supabaseClient) await fetchFromSupabase();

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
    showToast(`Booked! Pass ${newTicket.id} synced.`);
    switchTab("ticket");
  }
}

function renderMyPass() {
  const container = document.getElementById("ticketContainer");
  const lastId = localStorage.getItem(LAST_TICKET_KEY);
  const ticket = allBookings.find((b) => b.id === lastId) || allBookings[allBookings.length - 1];

  if (!ticket) {
    container.innerHTML = `<div class="card"><p class="muted">No active appointment pass found. Book a time slot first.</p></div>`;
    return;
  }

  container.innerHTML = `
    <div class="ticket-pass">
      <div class="ticket-top">
        <div>
          <div style="font-size:0.75rem; opacity:0.88;">DIGITAL QR QUEUE PASS</div>
          <div class="ticket-code">${escapeHtml(ticket.id)}</div>
        </div>
        <span class="badge-live" style="background:#fff;">${escapeHtml(ticket.status).toUpperCase()}</span>
      </div>

      <div class="qr-section">
        <div id="qrcodeBox"></div>
        <span class="qr-caption">Show this QR code at Hospital Reception for 2-second check-in</span>
      </div>

      <div class="ticket-body">
        <div class="ticket-row"><span class="ticket-label">Patient</span><span class="ticket-val">${escapeHtml(ticket.name)}</span></div>
        <div class="ticket-row"><span class="ticket-label">Triage Level</span><span class="ticket-val"><span class="prio-tag prio-${escapeHtml(ticket.priority || "Routine")}">${escapeHtml(ticket.priority || "Routine")}</span></span></div>
        <div class="ticket-row"><span class="ticket-label">Hospital</span><span class="ticket-val">${escapeHtml(HOSPITALS[ticket.hospital])}</span></div>
        <div class="ticket-row"><span class="ticket-label">Department</span><span class="ticket-val">${escapeHtml(DEPARTMENTS[ticket.dept])}</span></div>
        <div class="ticket-row"><span class="ticket-label">Date</span><span class="ticket-val">${escapeHtml(ticket.date)}</span></div>
        <div class="ticket-row"><span class="ticket-label">Arrival Window</span><span class="ticket-val" style="color:#0f766e;">${escapeHtml(ticket.slot)}</span></div>
      </div>

      <div class="ticket-actions">
        <button class="btn-primary" id="copyWhatsappBtn">Copy for WhatsApp</button>
        <button class="btn-outline" id="newBookingBtn">Back to Booking</button>
      </div>
    </div>
  `;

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
      `*MediQueue GM — Appointment Pass*\n` +
      `Ticket ID: *${ticket.id}* (${ticket.priority || "Routine"})\n` +
      `Patient: ${ticket.name}\n` +
      `Hospital: ${HOSPITALS[ticket.hospital]}\n` +
      `Department: ${DEPARTMENTS[ticket.dept]}\n` +
      `Date: ${ticket.date}\n` +
      `Arrival Window: *${ticket.slot}*`;

    navigator.clipboard.writeText(text).then(() => {
      showToast("Pass copied! Ready to paste in WhatsApp.");
    });
  });

  document.getElementById("newBookingBtn").addEventListener("click", () => switchTab("patient"));
}

function renderStaffQueue() {
  if (!staffProfile || staffProfile.role === "admin") return;

  const assignedHosp = staffProfile.hospital;
  const deptFilter = document.getElementById("staffDeptFilter").value;
  const dateFilter = document.getElementById("staffDateFilter").value;
  const todayStr = getTodayISO();

  const filtered = allBookings
    .filter((b) => {
      const matchHosp = b.hospital === assignedHosp;
      const matchDept = deptFilter === "ALL" || b.dept === deptFilter;
      const matchDate = dateFilter === "ALL" || b.date === todayStr;
      return matchHosp && matchDept && matchDate;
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
    list.innerHTML = `<div class="card"><p class="muted">No patient bookings at ${escapeHtml(HOSPITALS[assignedHosp] || assignedHosp)} match this filter.</p></div>`;
    return;
  }

  list.innerHTML = filtered
    .map((item) => {
      const prio = item.priority || "Routine";
      const statusClass =
        item.status === "Seen"
          ? "status-seen"
          : item.status === "Checked-In"
          ? "status-checked-in"
          : "status-booked";

      return `
        <div class="queue-item border-${escapeHtml(prio)}">
          <div class="queue-meta">
            <h4>${escapeHtml(item.id)} — ${escapeHtml(item.name)} <span class="prio-tag prio-${escapeHtml(prio)}">${escapeHtml(prio)}</span></h4>
            <p>${escapeHtml(HOSPITALS[item.hospital])} • ${escapeHtml(DEPARTMENTS[item.dept])}</p>
            <p><strong>${escapeHtml(item.slot)}</strong> (${escapeHtml(item.date)}) • ${escapeHtml(item.phone)}</p>
            <p>Note: ${escapeHtml(item.note)}</p>
            <span class="status-tag ${statusClass}">${escapeHtml(item.status)}</span>
          </div>
          <div class="queue-btns">
            ${
              item.status === "Booked"
                ? `<button class="btn-secondary btn-sm" onclick="updatePatientStatus('${escapeHtml(item.id)}', 'Checked-In')">Check In</button>`
                : ""
            }
            ${
              item.status !== "Seen"
                ? `<button class="btn-primary btn-sm" onclick="updatePatientStatus('${escapeHtml(item.id)}', 'Seen')">Mark Seen</button>`
                : `<span class="muted" style="font-size:0.75rem;">Completed</span>`
            }
            ${
              prio !== "Urgent" && item.status !== "Seen"
                ? `<button class="btn-danger btn-sm" onclick="escalatePriority('${escapeHtml(item.id)}')">Flag Urgent</button>`
                : ""
            }
          </div>
        </div>
      `;
    })
    .join("");
}

window.updatePatientStatus = async function (id, newStatus) {
  await updateBookingRecord(id, { status: newStatus });
  refreshAllViews();
  showToast(`${id} marked as ${newStatus}`);
};

window.escalatePriority = async function (id) {
  await updateBookingRecord(id, { priority: "Urgent" });
  refreshAllViews();
  showToast(`${id} escalated to URGENT priority!`);
};

// =========================================================
// LIVE CAMERA QR SCANNER + MANUAL FALLBACK
// =========================================================
async function processCheckInCode(rawCode) {
  if (!staffProfile || staffProfile.role === "admin") return;
  let ticketId = String(rawCode || "").trim();
  if (!ticketId) return;

  try {
    const parsed = JSON.parse(ticketId);
    if (parsed.id) ticketId = parsed.id;
  } catch (_) {}

    const match = allBookings.find(
    (b) => b.id.toLowerCase() === ticketId.toLowerCase() && b.hospital === staffProfile.hospital
  );

  if (match) {
    await updateBookingRecord(match.id, { status: "Checked-In" });
    refreshAllViews();
    await closeQrScannerModal();
    showToast(`QR Verified: ${match.name} (${match.id}) Checked In!`);
  } else {
    showToast(`Ticket ID "${ticketId}" not found in ${staffProfile.hospital} records.`);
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
        `<p style="color:#fff; padding:24px; text-align:center; font-size:0.84rem;">Camera unavailable or permission denied. Enter the Ticket ID manually below.</p>`;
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
    if (subtitle) subtitle.textContent = "Hospital Reception, Triage & Local IT Workstation";
    if (switchLink) {
      switchLink.href = "/";
      switchLink.textContent = "← Patient Portal";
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
    toggleHoursBtn.addEventListener("click", () => {
      showAll24Hours = !showAll24Hours;
      toggleHoursBtn.textContent = showAll24Hours ? "Clinic Hours (8am–6pm)" : "Show 24h";
      selectedSlot = null;
      renderSlots();
    });
  }

  document.getElementById("bookingForm").addEventListener("submit", handleBookingSubmit);

  document.getElementById("staffLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById("pinError");
    const loginBtn = document.getElementById("unlockStaffBtn");
    errorEl.textContent = "";

    if (!supabaseClient) {
      errorEl.textContent = "Cloud connection unavailable. Check internet or reload.";
      return;
    }

    const email = document.getElementById("staffEmailInput").value.trim();
    const password = document.getElementById("staffPasswordInput").value;

    loginBtn.disabled = true;
    loginBtn.textContent = "Signing In...";

    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error || !data?.user) {
      loginBtn.disabled = false;
      loginBtn.textContent = "Sign In to Workstation";
      errorEl.textContent = error?.message || "Invalid email or password.";
      return;
    }

    const loaded = await loadStaffProfile(data.user);
    loginBtn.disabled = false;
    loginBtn.textContent = "Sign In to Workstation";

    if (!loaded) {
      errorEl.textContent = "Access blocked by your Hospital IT Department -- Please contact local IT.";
    } else {
      document.getElementById("staffLoginForm").reset();
      showToast(`Signed in as ${staffProfile.full_name}`);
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

    const loaded = await loadStaffProfile(data.user);
    regBtn.disabled = false;
    regBtn.textContent = "Verify ID & Activate Account";

    if (!loaded) {
      errorEl.textContent = "Account created, but staff profile could not be loaded.";
    } else {
      document.getElementById("staffRegisterForm").reset();
      showToast(`Verified! Welcome ${staffProfile.full_name}`);
    }
  });

  document.getElementById("issueStaffForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!supabaseClient || staffProfile?.role !== "admin") return;

    const btn = document.getElementById("issueStaffBtn");
    const staff_id = document.getElementById("newStaffIdInput").value.trim().toUpperCase();
    const full_name = document.getElementById("newStaffNameInput").value.trim();
    const hospital = staffProfile.hospital;
    const role = document.getElementById("newStaffRoleInput").value;

    btn.disabled = true;
    btn.textContent = "Issuing ID...";

    const { error } = await supabaseClient
      .from("hospital_staff_registry")
      .insert([{ staff_id, full_name, hospital, role }]);

    btn.disabled = false;
    btn.textContent = "+ Issue Approved Staff ID";

    if (error) {
      showToast("Error: " + error.message);
    } else {
      document.getElementById("issueStaffForm").reset();
      document.getElementById("newStaffHospitalInput").value = hospital;
      showToast(`Issued ${staff_id} for ${full_name} (${hospital})`);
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
      window.navigator.standalone === true;

    if (!isStandalone) {
      installBtn.classList.remove("hidden");
    }

    installBtn.addEventListener("click", async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === "accepted") {
          installBtn.classList.add("hidden");
        }
        deferredInstallPrompt = null;
      } else {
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
  if (installBtn) installBtn.classList.remove("hidden");
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  const installBtn = document.getElementById("installAppBtn");
  if (installBtn) installBtn.classList.add("hidden");
  showToast("MediQueue GM installed on your device!");
});

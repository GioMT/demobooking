/* ============================================================
   admin.js — Admin panel logic

   ============================================================ */

// ── STAFF ROLE TRACKING ──────────────────────────────────────────────────────
let _currentStaffRole = 'staff'; // default to lowest privilege
let _currentStaffName = 'Unknown Staff';
let _currentStaffEmail = '';
let _seData = {}; // Global CMS content storage

// ── HTML ESCAPE UTILITY ──────────────────────────────────────────────────────
function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

// ── VIDEO DETECTION HELPER ────────────────────────────────────────────────────
// Returns true if the data string is a video URL or Base64 video
window.isVideoData = function(str) {
  if (!str || typeof str !== 'string') return false;
  return str.startsWith('data:video/') || str.match(/\.(mp4|webm|ogg)(\?.*)?$/i) !== null;
};

// ── AVATAR PICKER (shared for admin employee form) ────────────────────────────
const AVATAR_COUNT = 60;
const AVATAR_BASE_PATH = '/assets/avatars/';

function initAvatarGrid(gridId, previewId, hiddenInputId) {
  const grid = document.getElementById(gridId);
  if (!grid || grid.dataset.initialized) return;
  grid.dataset.initialized = '1';
  for (let i = 1; i <= AVATAR_COUNT; i++) {
    const src = `${AVATAR_BASE_PATH}avatar-${i}.jpg`;
    const div = document.createElement('div');
    div.className = 'avatar-option';
    div.innerHTML = `<img src="${src}" alt="Avatar ${i}" loading="lazy">`;
    div.addEventListener('click', () => selectAvatar(gridId, previewId, hiddenInputId, src));
    grid.appendChild(div);
  }
}

function selectAvatar(gridId, previewId, hiddenInputId, src) {
  const grid = document.getElementById(gridId);
  const preview = document.getElementById(previewId);
  const hidden = document.getElementById(hiddenInputId);
  if (!grid || !preview || !hidden) return;
  grid.querySelectorAll('.avatar-option').forEach(el => el.classList.remove('selected'));
  grid.querySelectorAll('.avatar-option img').forEach(img => {
    if (img.src.endsWith(src) || img.src === src) img.parentElement.classList.add('selected');
  });
  preview.innerHTML = `<img src="${src}" style="width:100%;height:100%;object-fit:cover;">`;
  hidden.value = src;
}

function handleAvatarUpload(input, prefix) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) { toast('Avatar must be under 2MB', 'error'); input.value = ''; return; }
  const reader = new FileReader();
  reader.onload = function(e) {
    const preview = document.getElementById(prefix + 'AvatarPreview');
    const hidden = document.getElementById(prefix + 'AvatarUrl');
    const grid = document.getElementById(prefix + 'AvatarGrid');
    if (grid) grid.querySelectorAll('.avatar-option').forEach(el => el.classList.remove('selected'));
    if (preview) preview.innerHTML = `<img src="${e.target.result}" style="width:100%;height:100%;object-fit:cover;">`;
    if (hidden) hidden.value = e.target.result;
  };
  reader.readAsDataURL(file);
}

// --- NOTIFICATION SOUND (module-level so all functions can use it) ---
let _adminAudioCtx = null;
let _adminLastSoundTime = 0;
function playNotificationSound() {
  const now = Date.now();
  if (now - _adminLastSoundTime < 1000) return;
  _adminLastSoundTime = now;
  try {
    if (!_adminAudioCtx) _adminAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (_adminAudioCtx.state === 'suspended') _adminAudioCtx.resume();
    const osc = _adminAudioCtx.createOscillator();
    const gainNode = _adminAudioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, _adminAudioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1046.50, _adminAudioCtx.currentTime + 0.1);
    gainNode.gain.setValueAtTime(0, _adminAudioCtx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.3, _adminAudioCtx.currentTime + 0.05);
    gainNode.gain.exponentialRampToValueAtTime(0.01, _adminAudioCtx.currentTime + 0.5);
    osc.connect(gainNode);
    gainNode.connect(_adminAudioCtx.destination);
    osc.start();
    osc.stop(_adminAudioCtx.currentTime + 0.5);
  } catch (e) { console.error("Audio API not supported or blocked", e); }
}

async function initStaffRole() {
  try {
    const { data: { session } } = await window.supa.auth.getSession();
    if (session) {
      const { data: profile } = await window.supa
        .from('staff_profiles')
        .select('first_name, last_name, role, avatar_url, emp_id')
        .eq('id', session.user.id)
        .single();
      if (profile) {
        _currentStaffRole = profile.role || 'staff';
        _currentStaffName = `${profile.first_name} ${profile.last_name}`;

        // Populate Sidebar Profile
        const nameEl = document.getElementById('sidebarProfileName');
        const empIdEl = document.getElementById('sidebarProfileEmpId');
        const avatarEl = document.getElementById('sidebarProfileAvatar');
        const fallbackEl = document.getElementById('sidebarProfileAvatarFallback');

        if (nameEl) nameEl.textContent = _currentStaffName;
        if (empIdEl) empIdEl.textContent = profile.emp_id || '---';

        if (avatarEl && fallbackEl) {
          if (profile.avatar_url) {
            avatarEl.src = profile.avatar_url;
            avatarEl.style.display = 'block';
            fallbackEl.style.display = 'none';
          } else {
            avatarEl.style.display = 'none';
            fallbackEl.style.display = 'flex';
          }
        }
      }
      _currentStaffEmail = session.user.email;
    }
  } catch (e) { console.error('Failed to load staff role:', e); }
}

function openSidebarAvatarPreview() {
  const avatarEl = document.getElementById('sidebarProfileAvatar');
  if (avatarEl && avatarEl.src) {
    const previewImg = document.getElementById('sidebarAvatarPreviewImage');
    if (previewImg) {
      previewImg.src = avatarEl.src;
      openModal('sidebarAvatarPreviewModal');
    }
  }
}

// ── HELPERS ───────────────────────────────────────────────────────────────────
function fmtD(d) {
  if (!(d instanceof Date)) return d;
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function parseD(s) { if (!s) return null; const [y, m, dy] = s.split('-').map(Number); return new Date(y, m - 1, dy); }
function fmtMoney(n) { return '₱' + (+n || 0).toLocaleString(); }
function fmt(s) { if (!s) return '—'; const d = parseD(s); return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : s; }

// ── TOAST ─────────────────────────────────────────────────────────────────────
function toast(msg, type = '', dur = 3000) {
  const el = document.createElement('div');
  el.className = 'toast ' + (type || '');
  el.textContent = msg;
  document.getElementById('toastContainer').appendChild(el);
  setTimeout(() => { el.style.animation = 'toastOut 0.3s ease forwards'; setTimeout(() => el.remove(), 300); }, dur);
}

// ── MOBILE SIDEBAR ────────────────────────────────────────────────────────────
function toggleSidebar() {
  const sb = document.getElementById('mainSidebar');
  const ov = document.getElementById('sidebarOverlay');
  const btn = document.getElementById('hamburgerBtn');
  const open = sb.classList.toggle('open');
  ov.classList.toggle('open', open);
  btn.textContent = open ? '✕' : '☰';
}
function closeSidebar() {
  document.getElementById('mainSidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('open');
  document.getElementById('hamburgerBtn').textContent = '☰';
}

// ── NAV ───────────────────────────────────────────────────────────────────────
const PAGE_TITLES = {
  dashboard: 'Revenue Dashboard', bookings: 'Booking History',
  calendar: 'Availability Calendar', rooms: 'Manage Rooms',
  repairs: 'Repair Costs', guests: 'Flagged Guests', export: 'Export Data',
  feed: 'Photo Feed', staff: 'Staff Accounts', logs: 'System Logs',
  chat: 'Customer Service', directory: 'Case Directory',
  siteeditor: 'Site Editor', business: 'Business Information',
};

async function navTo(page) {
  if (page === 'staff') {
    if (_currentStaffRole !== 'master') {
      toast("Only Master Admin can access Staff Accounts.", "error");
      return;
    }
    document.getElementById('staffAuthPass').value = '';
    openModal('staffAuthModal');
    setTimeout(() => document.getElementById('staffAuthPass').focus(), 300);
    return; // Don't navigate yet, wait for auth
  }

  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelector(`.nav-item[data-page="${page}"]`).classList.add('active');
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + page).classList.add('active');
  document.getElementById('topbarTitle').textContent = PAGE_TITLES[page] || page;

  if (page === 'dashboard') renderDashboard();
  if (page === 'bookings') renderBookings();
  if (page === 'rooms') renderRoomCards();
  if (page === 'feed') renderAdminFeed();
  if (page === 'repairs') renderRepairs();
  if (page === 'guests') renderFlaggedTable();
  if (page === 'calendar') renderAdminCal();
  if (page === 'logs') renderLogsTab();
  if (page === 'chat') initSupport();
  if (page === 'directory') renderDirectory();
  if (page === 'staff') renderStaffList();
  if (page === 'siteeditor') renderSiteEditor();
  if (page === 'business') renderBusinessInfo();

  if (window.innerWidth <= 900) closeSidebar();
}

// ── INITIALIZE CMS DATA ──
async function initCMSData() {
  try {
    const response = await ABHC_DB.getSiteContent();
    const items = response.items || response || [];
    items.forEach(i => { _seData[i.key] = i.value; });
  } catch (e) {
    console.error("Failed to load CMS data:", e);
    if (e.message.includes('Subscription Suspended')) {
      showSuspensionOverlay();
    }
  }
}
initCMSData();

window.authenticateStaffTab = async function () {
  const p = document.getElementById('staffAuthPass').value;
  if (!p) return;
  const btn = document.querySelector('#staffAuthModal .btn-primary');
  btn.disabled = true; btn.textContent = 'Verifying...';

  try {
    const { error } = await window.supa.auth.signInWithPassword({ email: _currentStaffEmail, password: p });
    if (error) throw error;

    closeModal('staffAuthModal');

    // Now perform the actual navigation
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelector(`.nav-item[data-page="staff"]`).classList.add('active');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('page-staff').classList.add('active');
    document.getElementById('topbarTitle').textContent = PAGE_TITLES['staff'];
    renderStaffList();
    if (window.innerWidth <= 900) closeSidebar();
  } catch (e) {
    toast("Authentication failed: " + e.message, "error");
  } finally {
    btn.disabled = false; btn.textContent = 'Verify & Access';
  }
}

// ── MODAL ─────────────────────────────────────────────────────────────────────
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

// ── BUSINESS INFO ─────────────────────────────────────────────────────────────
async function renderBusinessInfo() {
  const response = await ABHC_DB.getSiteContent();
  const contentArray = response.items || [];
  const resortInfo = response.resort || {};

  const content = {};
  if (Array.isArray(contentArray)) {
    contentArray.forEach(i => content[i.key] = i.value);
  }
  const v = (key, def = '') => content[key] !== undefined ? content[key] : def;

  const bName = v('business_name', "Beach Name");
  const bTag = v('business_tag', "----");
  // Sync admin browser tab title with the current business name
  document.title = bName + ' \u2013 Admin Panel';
  const bLoc = v('business_location', "Province, Philippines");
  const bEmail = v('business_email', "sample@email.com");
  const bPhone = v('business_phone', "+63 912 345 6789");
  const bCoords = v('business_coords', '');
  const bGmapsUrl = v('business_gmaps_url', '');

  // Calculate License Countdown
  let licenseHtml = "";
  if (resortInfo.license_expires_at) {
    const expiry = new Date(resortInfo.license_expires_at);
    const now = new Date();
    const diff = expiry - now;
    let timeText = "Expired";
    let color = "#ef4444"; // Red

    if (diff > 0) {
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      timeText = `${days} days remaining`;
      color = days < 7 ? "#f59e0b" : "#10b981"; // Yellow if < 7, Green otherwise
    }

    licenseHtml = `
      <div class="card" style="margin-bottom:2rem; border-left:5px solid ${color}; background: var(--bg); border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <h2 style="font-size:1.1rem; font-weight:700; margin:0; color: var(--text-dark);">Enterprise License</h2>
            <p style="font-size:0.82rem; color:var(--text-muted); margin-top:0.3rem;">Subscription status and renewal information.</p>
          </div>
          <div style="text-align:right;">
            <div style="font-size:1.25rem; font-weight:800; color:${color};">${timeText}</div>
            <div style="font-size:0.75rem; color:var(--text-muted); margin-top:0.2rem; font-weight:500;">Expires: ${expiry.toLocaleDateString()}</div>
          </div>
        </div>
        <div style="margin-top:1.5rem; display:flex; gap:2.5rem; font-size:0.85rem; border-top: 1px solid var(--sand-mid); padding-top: 1.2rem;">
          <div><span style="color:var(--text-muted); font-weight:500;">License No:</span> <code style="color:var(--text-dark); background:var(--sand); padding:4px 8px; border-radius:6px; font-weight:600; border: 1px solid var(--sand-mid);">${resortInfo.license_number || 'N/A'}</code></div>
          <div><span style="color:var(--text-muted); font-weight:500;">Tier:</span> <span style="color:var(--text-dark); font-weight:600;">Multi-Tenant Enterprise</span></div>
        </div>
      </div>
    `;
  }

  const html = `
    ${licenseHtml}
    <div class="card" style="margin-bottom:2rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; border-bottom:1px solid var(--sand-mid); padding-bottom:1rem;">
        <h2 style="font-size:1.2rem; font-weight:600; margin:0;">Business Profile</h2>
        <div id="bizActions">
          <button class="btn btn-ghost btn-sm" onclick="toggleBizEdit(true)">✏️ Edit</button>
        </div>
      </div>
      <div id="bizDisplay" style="display:grid; grid-template-columns:1fr 1fr; gap:1.5rem;">
        <div class="form-group"><label>Business Name</label><div style="font-weight:500; padding-top:0.5rem;">${bName}</div></div>
        <div class="form-group"><label>Employee ID Tag (4 Letters)</label><div style="font-weight:500; padding-top:0.5rem;">${bTag}</div></div>
        <div class="form-group" style="grid-column:1/-1;"><label>Business Location</label><div style="font-weight:500; padding-top:0.5rem;">${bLoc}</div></div>
        <div class="form-group"><label>Email Address</label><div style="font-weight:500; padding-top:0.5rem;">${bEmail}</div></div>
        <div class="form-group"><label>Mobile Phone</label><div style="font-weight:500; padding-top:0.5rem;">${bPhone}</div></div>
        <div class="form-group" style="grid-column:1/-1;"><label>Google Maps Coordinates</label><div style="font-weight:500; padding-top:0.5rem;">${bCoords || '<span style="color:var(--text-muted); font-style:italic;">Not set</span>'}</div></div>
        <div class="form-group"><label>Google Maps Review Link</label><div style="font-weight:500; padding-top:0.5rem; color:var(--aqua); text-decoration:underline; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:block; max-width: 240px;" title="${bGmapsUrl}">${bGmapsUrl || '<span style="color:var(--text-muted); font-style:italic;">Not set</span>'}</div></div>
      </div>
      <div id="bizEdit" style="display:none; grid-template-columns:1fr 1fr; gap:1.5rem;">
        <div class="form-group"><label>Business Name</label><input type="text" id="biz_name" value="${bName}"></div>
        <div class="form-group"><label>Employee ID Tag (4 Letters)</label><input type="text" id="biz_tag" maxlength="4" style="text-transform:uppercase;" value="${bTag}"></div>
        <div class="form-group" style="grid-column: 1 / -1; position:relative;">
          <label>Business Location</label>
          <input type="text" id="biz_loc" value="${bLoc}" autocomplete="off" oninput="fetchLocationSuggestions(this.value)" placeholder="Start typing a city or address...">
          <div id="locSuggestions" style="position:absolute; top:100%; left:0; width:100%; background:white; border:1px solid var(--sand-mid); border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,0.1); z-index:100; max-height:200px; overflow-y:auto; display:none;"></div>
        </div>
        <div class="form-group"><label>Email Address</label><input type="email" id="biz_email" value="${bEmail}"></div>
        <div class="form-group"><label>Mobile Phone</label><input type="text" id="biz_phone" value="${bPhone}"></div>
        <div class="form-group" style="grid-column:1/-1;">
          <label>GMaps Coordinates <span style="font-weight:400; color:var(--text-muted); font-style:italic;">(Lat, Lng — e.g. 15.1234, 119.5678)</span></label>
          <input type="text" id="biz_coords" value="${bCoords}" placeholder="e.g. 15.1234, 119.5678">
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <label>Google Maps Review Link <span style="font-weight:400; color:var(--text-muted); font-style:italic;">(Used for syncing real guest reviews)</span></label>
          <input type="text" id="biz_gmaps_url" value="${bGmapsUrl}" placeholder="https://www.google.com/maps/place/...">
        </div>
      </div>
    </div>

    <!-- ── BRANDING & IDENTITY ── -->
    <div class="card" style="margin-bottom:2rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; border-bottom:1px solid var(--sand-mid); padding-bottom:1rem;">
        <h2 style="font-size:1.2rem; font-weight:600; margin:0;">Brand Centric Identity</h2>
        <button class="btn btn-primary btn-sm" id="btnSaveBranding" onclick="saveBrandingSettings()">💾 Save Brand Settings</button>
      </div>
      
      <div style="display:grid; grid-template-columns: 240px 1fr; gap:2rem;">
        <!-- Logo Section -->
        <div>
          <label style="display:block; font-size:0.75rem; font-weight:600; text-transform:uppercase; color:var(--text-muted); margin-bottom:0.5rem;">Resort Logo</label>
          <div id="brandLogoPreview" style="width:100%; height:200px; background:var(--sand); border:2px dashed var(--sand-dark); border-radius:12px; display:flex; align-items:center; justify-content:center; cursor:pointer; overflow:hidden;" onclick="document.getElementById('brandLogoInput').click()">
            ${v('business_logo') ? `<img src="${v('business_logo')}" style="max-width:95%; max-height:95%; object-fit:contain;">` : '<span style="font-size:0.8rem; color:var(--text-muted);">Tap to Upload Logo</span>'}
          </div>
          <input type="file" id="brandLogoInput" style="display:none;" accept="image/*" onchange="handleBrandLogoUpload(this)">
        </div>

        <!-- Colors Section -->
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1.5rem;">
          <div class="form-group">
            <label>Primary Brand Color</label>
            <div style="display:flex; gap:0.5rem; align-items:center;">
              <input type="color" id="brand_primary" value="${v('brand_primary', '#4EC6C0')}" style="width:40px; height:40px; padding:0; border-radius:8px; cursor:pointer;" oninput="applyLiveBranding()">
              <input type="text" value="${v('brand_primary', '#4EC6C0')}" style="font-family:monospace;" oninput="document.getElementById('brand_primary').value = this.value; applyLiveBranding()">
            </div>
          </div>
          <div class="form-group">
            <label>Accent Brand Color</label>
            <div style="display:flex; gap:0.5rem; align-items:center;">
              <input type="color" id="brand_accent" value="${v('brand_accent', '#FF7043')}" style="width:40px; height:40px; padding:0; border-radius:8px; cursor:pointer;" oninput="applyLiveBranding()">
              <input type="text" value="${v('brand_accent', '#FF7043')}" style="font-family:monospace;" oninput="document.getElementById('brand_accent').value = this.value; applyLiveBranding()">
            </div>
          </div>
          <div class="form-group">
            <label>Site Background</label>
            <select id="brand_bg_style" onchange="applyLiveBranding()">
              <option value="light" ${v('brand_bg_style', 'light') === 'light' ? 'selected' : ''}>Clean White (Modern)</option>
              <option value="dark" ${v('brand_bg_style', 'light') === 'dark' ? 'selected' : ''}>Luxury Dark (Premium)</option>
              <option value="glass" ${v('brand_bg_style', 'light') === 'glass' ? 'selected' : ''}>Glassmorphism (Fresh)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Design Template</label>
            <select id="site_template" onchange="applyLiveBranding()">
              <option value="valkyrie-luxe" ${v('site_template', 'valkyrie-luxe') === 'valkyrie-luxe' ? 'selected' : ''}>Valkyrie Luxe</option>
              <option value="horizon-minimal" ${v('site_template', 'valkyrie-luxe') === 'horizon-minimal' ? 'selected' : ''}>Horizon Minimal</option>
              <option value="tropical-drift" ${v('site_template', 'valkyrie-luxe') === 'tropical-drift' ? 'selected' : ''}>Tropical Drift</option>
              <option value="estate-modern" ${v('site_template', 'valkyrie-luxe') === 'estate-modern' ? 'selected' : ''}>Estate Modern</option>
              <option value="midnight-oasis" ${v('site_template', 'valkyrie-luxe') === 'midnight-oasis' ? 'selected' : ''}>Midnight Oasis</option>
            </select>
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; border-bottom:1px solid var(--sand-mid); padding-bottom:1rem;">
        <div>
          <h2 style="font-size:1.2rem; font-weight:600; margin:0; margin-bottom:0.3rem;">Knowledge Base & Documents</h2>
          <p style="font-size:0.85rem; color:var(--text-muted); margin:0;">Upload policies, menus, and FAQs. The AI Chatbot will use these to answer guest inquiries.</p>
        </div>
        <button class="btn btn-primary btn-sm" onclick="document.getElementById('docUploadInput').click()">+ Upload Document</button>
        <input type="file" id="docUploadInput" style="display:none" onchange="handleDocUpload(event)" accept=".pdf,.doc,.docx,.txt">
      </div>
      <div id="bizDocsGrid" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:1rem;">
        <!-- Docs will load here -->
      </div>
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; border-bottom:1px solid var(--sand-mid); padding-bottom:1rem;">
        <div>
          <h2 style="font-size:1.2rem; font-weight:600; margin:0; margin-bottom:0.3rem;">Security Settings</h2>
          <p style="font-size:0.85rem; color:var(--text-muted); margin:0;">Update your account password. Use at least 6 characters.</p>
        </div>
      </div>
      <div style="max-width:400px;">
        <div class="form-group">
          <label>New Password</label>
          <input type="password" id="new_admin_pass" placeholder="Enter new password">
        </div>
        <div class="form-group">
          <label>Confirm New Password</label>
          <input type="password" id="confirm_admin_pass" placeholder="Confirm new password">
        </div>
        <button class="btn btn-primary" id="btnUpdatePass" onclick="updateCurrentAdminPassword()">Update Password</button>
      </div>
    </div>
  `;
  document.getElementById('page-business').innerHTML = html;
  renderBizDocs();
}

window.handleBrandLogoUpload = function (input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const preview = document.getElementById('brandLogoPreview');
    preview.innerHTML = `<img src="${e.target.result}" style="max-width:90%; max-height:90%; object-fit:contain;">`;
    _brandLogoBase64 = e.target.result; // Global to store for save
  };
  reader.readAsDataURL(file);
};

let _brandLogoBase64 = null;

window.applyLiveBranding = function () {
  const primary = document.getElementById('brand_primary').value;
  const accent = document.getElementById('brand_accent').value;
  const bgStyle = document.getElementById('brand_bg_style').value;
  const template = document.getElementById('site_template')?.value || 'valkyrie-luxe';

  const getContrast = (hex) => {
    if (!hex || hex.length < 6) return '#FFFFFF';
    const r = parseInt(hex.substring(1, 3), 16);
    const g = parseInt(hex.substring(3, 5), 16);
    const b = parseInt(hex.substring(5, 7), 16);
    const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
    return (yiq >= 150) ? '#1A1A1A' : '#FFFFFF';
  };

  const root = document.documentElement;
  root.setAttribute('data-template', template);

  if (primary) {
    root.style.setProperty('--brand-primary', primary);
    root.style.setProperty('--brand-primary-text', getContrast(primary));
  }
  if (accent) {
    root.style.setProperty('--brand-accent', accent);
    root.style.setProperty('--brand-accent-text', getContrast(accent));
  }

  if (bgStyle !== 'default') {
    root.setAttribute('data-bg-style', bgStyle);
  } else {
    root.removeAttribute('data-bg-style');
  }
};

window.saveBrandingSettings = async function () {
  const btn = document.getElementById('btnSaveBranding');
  btn.disabled = true; btn.textContent = '⏳ Saving...';

  const items = [
    { key: 'site_template', value: document.getElementById('site_template').value, section: 'branding', label: 'Design Template' },
    { key: 'brand_primary', value: document.getElementById('brand_primary').value, section: 'branding', label: 'Primary Color' },
    { key: 'brand_accent', value: document.getElementById('brand_accent').value, section: 'branding', label: 'Accent Color' },
    { key: 'brand_bg_style', value: document.getElementById('brand_bg_style').value, section: 'branding', label: 'Background Style' }
  ];

  if (_brandLogoBase64) {
    items.push({ key: 'business_logo', value: _brandLogoBase64, section: 'branding', label: 'Business Logo' });
  }

  try {
    await ABHC_DB.saveSiteContent(items);
    toast('Branding identity saved! ✅', 'success');
    await logSystemAction(`updated resort branding and logo`);
  } catch (err) {
    toast('Error saving branding: ' + err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = '💾 Save Brand Settings';
  }
};

window.updateCurrentAdminPassword = async function () {
  const pass = document.getElementById('new_admin_pass').value;
  const conf = document.getElementById('confirm_admin_pass').value;

  if (!pass || pass.length < 6) {
    toast('Password must be at least 6 characters.', 'error');
    return;
  }
  if (pass !== conf) {
    toast('Passwords do not match.', 'error');
    return;
  }

  const btn = document.getElementById('btnUpdatePass');
  btn.disabled = true;
  btn.textContent = 'Updating...';

  try {
    const { error } = await window.supa.auth.updateUser({ password: pass });
    if (error) throw error;

    toast('Password updated successfully! ✅', 'success');
    document.getElementById('new_admin_pass').value = '';
    document.getElementById('confirm_admin_pass').value = '';
    await logSystemAction(`changed their account password`);
  } catch (err) {
    toast('Error: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Update Password';
  }
}

window.toggleBizEdit = function (editing) {
  if (editing) {
    if (_currentStaffRole !== 'master') {
      toast('Access Denied: Only Head Admin can edit the business profile.', 'error');
      return;
    }
    document.getElementById('bizAuthPass').value = '';
    openModal('bizAuthModal');
  } else {
    renderBusinessInfo();
  }
};

window.authenticateBizProfile = async function () {
  const pass = document.getElementById('bizAuthPass').value;
  if (!pass) return toast('Password is required.', 'error');

  const btn = document.getElementById('bizAuthBtn');
  btn.disabled = true; btn.textContent = 'Verifying...';

  try {
    const { data: { user } } = await window.supa.auth.getUser();
    if (!user) throw new Error("No active session.");

    const { data, error } = await window.supa.auth.signInWithPassword({
      email: user.email,
      password: pass
    });

    if (error) throw new Error("Incorrect password.");

    closeModal('bizAuthModal');
    toast('Authentication successful.', 'success');

    // Show edit view
    document.getElementById('bizDisplay').style.display = 'none';
    document.getElementById('bizEdit').style.display = 'grid';
    document.getElementById('bizActions').innerHTML = `
      <button class="btn btn-ghost btn-sm" onclick="toggleBizEdit(false)">Cancel</button>
      <button class="btn btn-primary btn-sm" onclick="saveBizInfo()">💾 Save Changes</button>
    `;
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Verify & Edit';
  }
};

let locTimeout;
window.fetchLocationSuggestions = function (query) {
  const sug = document.getElementById('locSuggestions');
  if (!query || query.length < 3) {
    sug.style.display = 'none';
    return;
  }
  clearTimeout(locTimeout);
  locTimeout = setTimeout(async () => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&limit=5`);
      const data = await res.json();
      if (!data || data.length === 0) {
        sug.innerHTML = '<div style="padding:0.8rem; color:var(--text-muted); font-size:0.85rem;">No results found</div>';
        sug.style.display = 'block';
        return;
      }
      sug.innerHTML = data.map(item => `
        <div style="padding:0.8rem; border-bottom:1px solid var(--sand); cursor:pointer; font-size:0.85rem; transition:background 0.2s;" 
             onmouseover="this.style.background='var(--sand-light)'" 
             onmouseout="this.style.background='transparent'"
             onclick="document.getElementById('biz_loc').value = '${item.display_name.replace(/'/g, "\\'")}'; document.getElementById('locSuggestions').style.display='none';">
          ${item.display_name}
        </div>
      `).join('');
      sug.style.display = 'block';
    } catch (err) {
      console.error('Geocoding error:', err);
    }
  }, 400);
};

document.addEventListener('click', (e) => {
  const sug = document.getElementById('locSuggestions');
  if (sug && e.target.id !== 'biz_loc') {
    sug.style.display = 'none';
  }
});

window.saveBizInfo = async function () {
  const btn = document.querySelector('#bizActions .btn-primary');
  btn.disabled = true; btn.textContent = 'Saving...';

  const coordsEl = document.getElementById('biz_coords');
  const updates = {
    business_name: document.getElementById('biz_name').value,
    business_tag: document.getElementById('biz_tag').value.toUpperCase(),
    business_location: document.getElementById('biz_loc').value,
    business_email: document.getElementById('biz_email').value,
    business_phone: document.getElementById('biz_phone').value,
    business_coords: coordsEl ? coordsEl.value.trim() : '',
    business_gmaps_url: document.getElementById('biz_gmaps_url') ? document.getElementById('biz_gmaps_url').value.trim() : '',
  };

  if (updates.business_name) {
    updates.nav_brand = updates.business_name;
    updates.footer_copy = '© ' + new Date().getFullYear() + ' ' + updates.business_name + ' · All rights reserved.';

    const words = updates.business_name.split(' ');
    if (words.length > 1) {
      const first = words.shift();
      updates.hero_title = `${first}<br><em>${words.join(' ')}</em>`;
      updates.footer_brand = `${first} <span>${words.join(' ')}</span>`;
    } else {
      updates.hero_title = updates.business_name;
      updates.footer_brand = updates.business_name;
    }
  }
  if (updates.business_location) {
    updates.hero_temp_loc = updates.business_location.split(',')[0];
    updates.contact_location = updates.business_location;
    updates.hero_badge = '✦ BEACHFRONT PARADISE · ' + updates.business_location.toUpperCase() + ' ✦';
  }
  if (updates.business_email) updates.contact_email = updates.business_email;
  if (updates.business_phone) updates.contact_phone = updates.business_phone;
  if (updates.business_coords) {
    const parts = updates.business_coords.split(',').map(s => s.trim());
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      updates.contact_map_url = `https://www.google.com/maps?q=${parts[0]},${parts[1]}`;
    }
  }

  try {
    const items = Object.entries(updates).map(([k, v]) => ({
      key: k,
      value: v,
      section: 'business',
      label: k
    }));
    await ABHC_DB.saveSiteContent(items);
    toast('Business profile updated securely.', 'success');
    // Update the admin browser tab title immediately
    if (updates.business_name) {
      document.title = updates.business_name + ' \u2013 Admin Panel';
      const words = updates.business_name.split(' ');
      const logoEl = document.getElementById('sidebarLogoMain');
      if (logoEl) {
        if (words.length > 1) {
          const first = words.shift();
          logoEl.innerHTML = `${first} <span>${words.join(' ')}</span>`;
        } else {
          logoEl.innerHTML = updates.business_name;
        }
      }
    }
    renderBusinessInfo();
  } catch (err) {
    toast('Error: ' + err.message, 'error');
    btn.disabled = false; btn.textContent = '💾 Save Changes';
  }
};

window.renderBizDocs = async function () {
  const grid = document.getElementById('bizDocsGrid');
  grid.innerHTML = '<div style="color:var(--text-muted); font-size:0.9rem;">Loading documents...</div>';
  try {
    const { data: docs, error } = await window.supa.from('business_docs').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    if (!docs || docs.length === 0) {
      grid.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:3rem; background:var(--sand); border-radius:12px; color:var(--text-muted);">No documents uploaded yet.<br><br>Click "+ Upload Document" to add your first file.</div>';
      return;
    }
    grid.innerHTML = docs.map(d => `
      <div style="border:1px solid var(--sand-mid); border-radius:12px; padding:1rem; display:flex; flex-direction:column; background:white;">
        <div style="font-size:2rem; margin-bottom:0.5rem; text-align:center;">📄</div>
        <div style="font-weight:600; font-size:0.85rem; margin-bottom:0.3rem; word-break:break-all;">${d.filename}</div>
        <div style="font-size:0.75rem; color:var(--text-muted); margin-bottom:1rem;">${d.size_kb} KB • ${new Date(d.created_at).toLocaleDateString()}</div>
        <div style="margin-top:auto; display:flex; gap:0.5rem;">
          <a href="${d.file_url}" target="_blank" class="btn btn-ghost btn-xs" style="flex:1; justify-content:center; display:flex; align-items:center;">View</a>
          <button class="btn btn-ghost btn-xs" style="color:var(--sunset); flex:1;" onclick="deleteBizDoc('${d.id}')">Delete</button>
        </div>
      </div>
    `).join('');
  } catch (err) {
    grid.innerHTML = `<div style="color:var(--sunset);">Error loading docs: ${err.message}</div>`;
  }
};

window.handleDocUpload = async function (e) {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = ''; // reset

  toast('Uploading document...', 'info');
  try {
    const safeName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filename = `${Date.now()}_${safeName}`;

    const { data: uploadData, error: uploadErr } = await window.supa.storage.from('business_docs').upload(filename, file);
    if (uploadErr) throw uploadErr;

    const { data: urlData } = window.supa.storage.from('business_docs').getPublicUrl(filename);

    const { error: dbErr } = await window.supa.from('business_docs').insert([{
      filename: file.name,
      file_url: urlData.publicUrl,
      size_kb: Math.round(file.size / 1024),
      uploaded_by: window._currentStaffName || 'Admin'
    }]);
    if (dbErr) throw dbErr;

    toast('Document uploaded successfully!', 'success');
    renderBizDocs();
  } catch (err) {
    toast('Upload failed: ' + err.message, 'error');
  }
};

window.deleteBizDoc = async function (id) {
  if (!confirm('Are you sure you want to delete this document?')) return;
  try {
    await window.supa.from('business_docs').delete().eq('id', id);
    toast('Document deleted.', 'success');
    renderBizDocs();
  } catch (err) {
    toast('Delete failed: ' + err.message, 'error');
  }
};

// ── DASHBOARD ─────────────────────────────────────────────────────────────────
async function renderDashboard() {
  let bookings = [], repairs = [], flaggedGuests = [];
  try {
    [bookings, repairs, flaggedGuests] = await Promise.all([
      ABHC_DB.getBookings(),
      ABHC_DB.getRepairs(),
      ABHC_DB.getFlaggedGuests(),
    ]);
  } catch (err) {
    console.error("Dashboard failed to load data:", err);
    toast("Failed to load dashboard metrics", "error");
  }

  const confirmed = bookings.filter(b => b.status === 'confirmed');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const totalRev = confirmed.reduce((s, b) => s + (b.total || 0), 0);
  const totalRepairs = repairs.reduce((s, r) => s + (+r.amount || 0), 0);
  const netRev = totalRev - totalRepairs;

  const active = confirmed.filter(b => {
    const ci = parseD(b.check_in || b.checkIn), co = parseD(b.check_out || b.checkOut);
    return ci && co && ci <= today && co > today;
  }).length;
  const upcoming = confirmed.filter(b => {
    const ci = parseD(b.check_in || b.checkIn);
    return ci && ci > today;
  }).length;

  document.getElementById('dashStats').innerHTML = `
    <div class="stat-card" style="--accent:var(--aqua);">
      <span class="stat-icon">💰</span><div class="stat-label">Total Revenue</div>
      <div class="stat-value">${fmtMoney(totalRev)}</div><div class="stat-delta">All confirmed bookings</div>
    </div>
    <div class="stat-card" style="--accent:var(--success);">
      <span class="stat-icon">📈</span><div class="stat-label">Net Revenue</div>
      <div class="stat-value">${fmtMoney(netRev)}</div><div class="stat-delta">After repair deductions</div>
    </div>
    <div class="stat-card" style="--accent:var(--warning);">
      <span class="stat-icon">🔧</span><div class="stat-label">Repair Costs</div>
      <div class="stat-value">${fmtMoney(totalRepairs)}</div><div class="stat-delta neg">Deducted from revenue</div>
    </div>
    <div class="stat-card" style="--accent:#3B82F6;">
      <span class="stat-icon">🏠</span><div class="stat-label">Currently Occupied</div>
      <div class="stat-value">${active}</div><div class="stat-delta">${upcoming} upcoming</div>
    </div>
    <div class="stat-card" style="--accent:var(--sunset);">
      <span class="stat-icon">📋</span><div class="stat-label">Total Bookings</div>
      <div class="stat-value">${confirmed.length}</div><div class="stat-delta">All time confirmed</div>
    </div>
    <div class="stat-card" style="--accent:var(--danger);">
      <span class="stat-icon">🚩</span><div class="stat-label">Flagged Guests</div>
      <div class="stat-value">${flaggedGuests.length}</div><div class="stat-delta neg">In registry</div>
    </div>`;

  // Bar chart — last 6 months
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    months.push({ label: d.toLocaleString('en-US', { month: 'short' }), year: d.getFullYear(), month: d.getMonth() });
  }
  const maxRev = Math.max(...months.map(m =>
    confirmed.filter(b => { const ci = parseD(b.check_in || b.checkIn); return ci && ci.getFullYear() === m.year && ci.getMonth() === m.month; })
      .reduce((s, b) => s + (b.total || 0), 0)
  ), 1);
  document.getElementById('revenueChart').innerHTML = months.map(m => {
    const rev = confirmed.filter(b => { const ci = parseD(b.check_in || b.checkIn); return ci && ci.getFullYear() === m.year && ci.getMonth() === m.month; })
      .reduce((s, b) => s + (b.total || 0), 0);
    const pct = Math.round(rev / maxRev * 100);
    return `<div class="bar-group">
      <div class="bar-val">₱${rev > 999 ? (rev / 1000).toFixed(0) + 'k' : rev}</div>
      <div class="bar-fill" style="height:${pct}%;background:linear-gradient(180deg,var(--aqua-dark),var(--aqua-deep));"></div>
      <div class="bar-label">${m.label}</div>
    </div>`;
  }).join('');

  // Donut chart by room
  const rooms = await ABHC_DB.getRooms();
  const colors = ['#4EC6C0', '#FF7043', '#F59E0B', '#10B981', '#3B82F6'];
  const roomCounts = rooms.map(r => ({
    name: r.name,
    count: confirmed.filter(b => (b.room_id || b.roomId) === r.id).length,
  }));
  const totalBk = roomCounts.reduce((s, r) => s + r.count, 0) || 1;
  let offset = 0;
  const arcs = roomCounts.map((r, i) => {
    const pct = r.count / totalBk;
    const a = pct * 2 * Math.PI;
    const x1 = 50 + 45 * Math.cos(offset); const y1 = 50 + 45 * Math.sin(offset);
    offset += a;
    const x2 = 50 + 45 * Math.cos(offset); const y2 = 50 + 45 * Math.sin(offset);
    const large = pct > 0.5 ? 1 : 0;
    return `<path d="M50,50 L${x1},${y1} A45,45 0 ${large},1 ${x2},${y2} Z" fill="${colors[i % colors.length]}"/>`;
  }).join('');
  document.getElementById('donutWrap').innerHTML = `
    <svg class="donut-svg" viewBox="0 0 100 100" width="130" height="130">
      <circle cx="50" cy="50" r="45" fill="#f0f4f4"/>
      ${arcs}
      <circle cx="50" cy="50" r="30" fill="white"/>
      <text x="50" y="47" text-anchor="middle" font-size="7" fill="#3D5A58">${totalBk}</text>
      <text x="50" y="55" text-anchor="middle" font-size="5" fill="#7A9A98">bookings</text>
    </svg>
    <div class="donut-legend">
      ${roomCounts.map((r, i) => `<div class="donut-item"><div class="donut-dot" style="background:${colors[i % colors.length]};"></div><span>${r.name.split(' ').slice(0, 2).join(' ')}</span><span style="margin-left:auto;font-weight:500;">${r.count}</span></div>`).join('')}
    </div>`;

  // Revenue breakdown
  const taxTotal = confirmed.reduce((s, b) => s + (b.tax || 0), 0);
  const subTotal = confirmed.reduce((s, b) => s + (b.subtotal || 0), 0);
  document.getElementById('revBreakdown').innerHTML = `
    <div class="rev-line"><span>Gross Subtotal (pre-tax)</span><span>${fmtMoney(subTotal)}</span></div>
    <div class="rev-line"><span>Tax Collected (12%)</span><span class="rev-pos">${fmtMoney(taxTotal)}</span></div>
    <div class="rev-line"><span>Total Revenue</span><span>${fmtMoney(totalRev)}</span></div>
    <div class="rev-line"><span>Repair / Maintenance Costs</span><span class="rev-neg">− ${fmtMoney(totalRepairs)}</span></div>
    <div class="rev-line"><span>Net Revenue</span><span class="${netRev >= 0 ? 'rev-pos' : 'rev-neg'}">${fmtMoney(netRev)}</span></div>`;
}

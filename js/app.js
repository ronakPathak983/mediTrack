let medicines = [], filteredMedicines = [];
let sortField = 'expiryDate', sortDir = 1;
let currentPage = 1, deleteTargetId = null;
let isDemoMode = false;
let notifPanelOpen = false;
let notifications = [], charts = {};
let activityLog = []; // Activity tracking
const ITEMS_PER_PAGE = 10;

// =====================================================
// ACCESS CONTROL CONFIGURATION
// =====================================================
// Define allowed email domains or specific emails
const ALLOWED_DOMAINS = ['clinic.com', 'hospital.org', 'medcenter.net'];
const ALLOWED_EMAILS = ['admin@clinic.com', 'doctor@hospital.org', 'meditrack8757@gmail.com']; // Add specific emails if needed

// Check if user is authorized
function isUserAuthorized(user) {
  if (!user || !user.email) return false;

  const email = user.email.toLowerCase();

  // Check specific allowed emails
  if (ALLOWED_EMAILS.includes(email)) return true;

  // Check allowed domains
  const domain = email.split('@')[1];
  return ALLOWED_DOMAINS.includes(domain);
}

// =====================================================
// GOOGLE SIGN-IN HANDLER
// =====================================================
async function handleGoogleSignIn() {
  if (!window.firebaseAuth || !window.firebaseFunctions) {
    showToast('error', 'Error', 'Firebase not initialized');
    return;
  }

  try {
    const provider = window.firebaseFunctions.GoogleAuthProvider();
    const result = await window.firebaseFunctions.signInWithPopup(window.firebaseAuth, provider);

    // Access control check
    if (!isUserAuthorized(result.user)) {
      await window.firebaseFunctions.signOut(window.firebaseAuth);
      showToast('error', 'Access Denied', 'Your email domain is not authorized to access this application.');
      return;
    }

    // User is authorized, proceed
    showToast('success', 'Welcome!', `Signed in as ${result.user.displayName || result.user.email}`);
  } catch (error) {
    console.error('Google sign-in error:', error);
    let message = 'Failed to sign in with Google';
    if (error.code === 'auth/popup-closed-by-user') {
      message = 'Sign-in cancelled';
    } else if (error.code === 'auth/popup-blocked') {
      message = 'Popup blocked by browser';
    }
    showToast('error', 'Sign In Failed', message);
  }
}

// ============================================================
// ACTIVITY LOG & ALERTS SYSTEM
// ============================================================
function logActivity(title, action, icon = 'plus') {
  const item = {
    id: `act-${Date.now()}`,
    title,
    action,
    icon,
    timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
  };
  activityLog.unshift(item);
  if (activityLog.length > 20) activityLog.pop();
  renderActivityLog();
}

function renderActivityLog() {
  const log = document.getElementById('activityLogContent');
  const container = document.getElementById('activityLog');
  if (!log || !container) return;
  
  if (activityLog.length > 0) {
    container.style.display = 'block';
    log.innerHTML = activityLog.map(item => {
      let iconClass = 'fas fa-plus';
      let iconBgClass = 'add';
      if (item.action === 'edit') { iconClass = 'fas fa-pen'; iconBgClass = 'edit'; }
      else if (item.action === 'delete') { iconClass = 'fas fa-trash'; iconBgClass = 'delete'; }
      
      return `<div class="activity-item">
        <div class="activity-icon ${iconBgClass}"><i class="${iconClass}"></i></div>
        <div class="activity-content">
          <div class="activity-title">${esc(item.title)}</div>
          <div class="activity-meta">${item.action}</div>
        </div>
        <div class="activity-time">${item.timestamp}</div>
      </div>`;
    }).join('');
  } else {
    container.style.display = 'none';
  }
}

function renderAlertBanner() {
  const banner = document.getElementById('alertBanner');
  if (!banner) return;
  
  const expired = medicines.filter(m => new Date(m.expiryDate) < new Date()).length;
  const nearExpiry = medicines.filter(m => {
    const d = new Date(m.expiryDate);
    const now = new Date();
    return d > now && (d - now) / (1000 * 60 * 60 * 24) <= 30;
  }).length;
  const lowStock = medicines.filter(m => m.quantity < 10).length;
  
  if (expired > 0 || nearExpiry > 0 || lowStock > 0) {
    let alerts = [];
    if (expired > 0) alerts.push(`<i class="fas fa-exclamation-circle"></i> <strong>${expired}</strong> expired items`);
    if (nearExpiry > 0) alerts.push(`<i class="fas fa-hourglass-end"></i> <strong>${nearExpiry}</strong> expiring soon`);
    if (lowStock > 0) alerts.push(`<i class="fas fa-arrow-trend-down"></i> <strong>${lowStock}</strong> low stock`);
    
    banner.innerHTML = `<div class="alert-banner">${alerts.join(' • ')}</div>`;
  } else {
    banner.innerHTML = '';
  }
}

// ============================================================
// SIDEBAR HELPERS
// ============================================================
function openSidebar() {
  document.getElementById('sidebar')?.classList.add('active');
  document.getElementById('mobileOverlay')?.classList.add('active');
  document.body.classList.add('sidebar-open');
}

function closeSidebar() {
  document.getElementById('sidebar')?.classList.remove('active');
  document.getElementById('mobileOverlay')?.classList.remove('active');
  document.body.classList.remove('sidebar-open');
}

function toggleMobileSidebar(e) {
  if (e) e.stopPropagation();
  document.getElementById('sidebar')?.classList.contains('active') ? closeSidebar() : openSidebar();
}


// ============================================================
// INIT
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  closeSidebar();

  // Overlay click closes sidebar
  document.addEventListener('click', (e) => {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('mobileOverlay');
    
    // Check if sidebar is open
    if (sidebar?.classList.contains('active')) {
      // Check if click was outside sidebar and outside nav-items
      if (!sidebar.contains(e.target)) {
        closeSidebar();
      }
    }
  });

  // Resize: clean up overlay on desktop
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024) closeSidebar();
  });

  // Modal backdrop closes modal
  document.querySelectorAll('.modal-overlay').forEach(o =>
    o.addEventListener('click', e => { if (e.target === o) o.classList.remove('open'); })
  );

  setTimeout(() => {
    const loadingEl = document.getElementById('loadingOverlay');
    if (loadingEl) {
      loadingEl.style.opacity = '0';
      loadingEl.style.pointerEvents = 'none'; // stop blocking clicks immediately
      setTimeout(() => { loadingEl.style.display = 'none'; initApp(); }, 400);
    } else {
      initApp();
    }
  }, 1400);
});

function initApp() {
  if (!window.firebaseAuth) { showAuth(); return; }

  window.onUserLoggedIn = (user) => { showApp(user); loadMedicinesFromFirestore(); };
  window.onUserLoggedOut = () => showAuth();

  if (window.firebaseAuthReady) {
    if (window.currentUser) window.onUserLoggedIn(window.currentUser);
    else window.onUserLoggedOut();
  }
}

// ============================================================
// AUTH UI
// ============================================================
function showAuth() {
  document.getElementById('authContainer').style.display = 'flex';
  document.getElementById('appContainer').style.display  = 'none';
}

function showApp(user) {
  // Access control check
  if (!isUserAuthorized(user)) {
    showToast('error', 'Access Denied', 'Your email domain is not authorized to access this application.');
    handleLogout();
    return;
  }

  document.getElementById('authContainer').style.display = 'none';
  document.getElementById('appContainer').style.display  = 'block';
  closeSidebar();

  const name     = user.displayName || user.email?.split('@')[0] || 'Admin';
  const nameEl   = document.getElementById('userDisplayName');
  const avatarEl = document.getElementById('userAvatar');
  if (nameEl)   nameEl.textContent   = name;
  if (avatarEl) avatarEl.textContent = name[0].toUpperCase();

  initCharts();
}

function showLogin()  { document.getElementById('loginBox').style.display='block';  document.getElementById('signupBox').style.display='none'; }
function showSignup() { document.getElementById('loginBox').style.display='none';   document.getElementById('signupBox').style.display='block'; }

async function handleLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  const pass  = document.getElementById('loginPassword').value;
  if (!email || !pass) { showToast('error','Missing Fields','Enter email and password'); return; }
  try {
    const result = await window.firebaseFunctions.signInWithEmailAndPassword(window.firebaseAuth, email, pass);

    // Access control check
    if (!isUserAuthorized(result.user)) {
      await window.firebaseFunctions.signOut(window.firebaseAuth);
      showToast('error', 'Access Denied', 'Your email domain is not authorized to access this application.');
      return;
    }

    showToast('success','Welcome Back!','Login successful');
  } catch(e) {
    showToast('error','Login Failed', e.message.replace('Firebase: ','').replace(/ \(auth\/.*\)\./,''));
  }
}

async function handleSignup() {
  const email = document.getElementById('signupEmail').value.trim();
  const pass  = document.getElementById('signupPassword').value;
  const name  = document.getElementById('signupFirstName').value.trim();
  if (!email || !pass || !name) { showToast('error','Missing Fields','Fill all required fields'); return; }
  if (pass.length < 6)          { showToast('error','Weak Password','Min 6 characters'); return; }

  // Access control check before creating account
  if (!isUserAuthorized({ email })) {
    showToast('error', 'Access Denied', 'Your email domain is not authorized to create an account.');
    return;
  }

  try {
    await window.firebaseFunctions.createUserWithEmailAndPassword(window.firebaseAuth, email, pass);
    showToast('success','Account Created!',`Welcome, ${name}!`);
  } catch(e) {
    showToast('error','Signup Failed', e.message.replace('Firebase: ',''));
  }
}

async function handleLogout() {
  try { if (window.firebaseAuth) await window.firebaseFunctions.signOut(window.firebaseAuth); } catch(e) {}
  medicines = [];
  showAuth();
  showToast('info','Logged Out','See you next time!');
}

// ============================================================
// FIRESTORE
// ============================================================
function loadMedicinesFromFirestore() {
  if (!window.firebaseDb) return;
  const { collection, onSnapshot, query, orderBy } = window.firebaseFunctions;
  const q = query(collection(window.firebaseDb, 'medicines'), orderBy('createdAt', 'desc'));
  onSnapshot(q, snap => {
    medicines = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    updateAllViews(); generateNotifications();
  }, err => { console.error(err); showToast('error','Sync Error','Could not load from Firebase'); });
}

async function saveMedicineToFirestore(data) {
  const { collection, addDoc, serverTimestamp } = window.firebaseFunctions;
  const ref = await addDoc(collection(window.firebaseDb, 'medicines'), { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return ref.id;
}

async function updateMedicineInFirestore(id, data) {
  const { doc, updateDoc, serverTimestamp } = window.firebaseFunctions;
  await updateDoc(doc(window.firebaseDb, 'medicines', id), { ...data, updatedAt: serverTimestamp() });
}

async function deleteMedicineFromFirestore(id) {
  const { doc, deleteDoc } = window.firebaseFunctions;
  await deleteDoc(doc(window.firebaseDb, 'medicines', id));
}

// ============================================================
// MEDICINE FORM
// ============================================================
async function handleAddMedicine(e) {
  e.preventDefault();
  const btn = document.getElementById('submitMedicineBtn');
  btn.textContent = '⏳ Saving...'; btn.disabled = true;

  const g = id => document.getElementById(id)?.value ?? '';
  const data = {
    medicineName: g('fMedicineName').trim(), medicineId: g('fMedicineId').trim(),
    batchNumber: g('fBatchNumber').trim(), companyName: g('fCompanyName').trim(),
    category: g('fCategory'), quantity: parseInt(g('fQuantity')) || 0,
    price: parseFloat(g('fPrice')) || 0, manufacturingDate: g('fManufacturingDate'),
    packagingDate: g('fPackagingDate'), expiryDate: g('fExpiryDate'),
    supplierName: g('fSupplierName').trim(), storageLocation: g('fStorageLocation').trim(),
    notes: g('fNotes').trim(), createdAt: new Date().toISOString(),
  };
  data.status = computeStatus(data);

  try {
    if (isDemoMode) {
      medicines.unshift({ id: 'demo' + Date.now(), ...data });
      updateAllViews(); generateNotifications();
    } else {
      await saveMedicineToFirestore(data);
    }
    showToast('success','Medicine Added!', `${data.medicineName} added`);
    addNotification('success','💊 Medicine Added', `${data.medicineName} added to inventory`);
    resetMedicineForm();
  } catch(err) {
    showToast('error','Save Failed', err.message);
  } finally {
    btn.textContent = '💊 Add Medicine'; btn.disabled = false;
  }
}

function resetMedicineForm() { document.getElementById('medicineForm')?.reset(); }

// ============================================================
// STATUS / EXPIRY
// ============================================================
function getDaysUntilExpiry(d) {
  const today = new Date(); today.setHours(0,0,0,0);
  const exp   = new Date(d); exp.setHours(0,0,0,0);
  return Math.floor((exp - today) / 86400000);
}

function computeStatus(med) {
  const nearDays  = parseInt(document.getElementById('nearExpiryDays')?.value  || 30);
  const lowThresh = parseInt(document.getElementById('lowStockThreshold')?.value || 10);
  const days = getDaysUntilExpiry(med.expiryDate);
  if (days < 0)                  return 'Expired';
  if (days <= nearDays)          return 'Near Expiry';
  if (med.quantity <= lowThresh) return 'Low Stock';
  return 'Safe';
}

function getStatusBadge(status) {
  const cls  = { Safe:'safe', 'Near Expiry':'warning', Expired:'danger', 'Low Stock':'warning' };
  const icon = { Safe:'✅', 'Near Expiry':'⏰', Expired:'❌', 'Low Stock':'📉' };
  return `<span class="badge badge-${cls[status]||'info'}"><span class="badge-dot"></span>${icon[status]||''} ${status}</span>`;
}

// ============================================================
// UPDATE ALL VIEWS
// ============================================================
function updateAllViews() {
  updateStats(); updateDashboardAlerts(); updateRecentTable();
  updateInventoryTable(); updateExpiryCards(); updateReportTable();
  updateCharts(); updateExpiryBadge();
}

function updateStats() {
  const nearDays  = parseInt(document.getElementById('nearExpiryDays')?.value  || 30);
  const lowThresh = parseInt(document.getElementById('lowStockThreshold')?.value || 10);
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('statTotal',      medicines.length);
  set('statStock',      medicines.reduce((s,m) => s + (m.quantity||0), 0).toLocaleString());
  set('statExpired',    medicines.filter(m => getDaysUntilExpiry(m.expiryDate) < 0).length);
  set('statNearExpiry', medicines.filter(m => { const d = getDaysUntilExpiry(m.expiryDate); return d >= 0 && d <= nearDays; }).length);
  set('statLowStock',   medicines.filter(m => (m.quantity||0) <= lowThresh && getDaysUntilExpiry(m.expiryDate) >= 0).length);
}

function updateDashboardAlerts() {
  const nearDays  = parseInt(document.getElementById('nearExpiryDays')?.value  || 30);
  const lowThresh = parseInt(document.getElementById('lowStockThreshold')?.value || 10);
  const expired  = medicines.filter(m => getDaysUntilExpiry(m.expiryDate) < 0);
  const nearExp  = medicines.filter(m => { const d = getDaysUntilExpiry(m.expiryDate); return d >= 0 && d <= nearDays; });
  const lowStock = medicines.filter(m => (m.quantity||0) <= lowThresh && getDaysUntilExpiry(m.expiryDate) >= 0);
  const names = (arr, max=3) => arr.slice(0,max).map(m => m.medicineName).join(', ') + (arr.length > max ? ` and ${arr.length-max} more` : '');
  let html = '';
  if (expired.length)  html += `<div class="alert-banner danger">🚨 <strong>${expired.length} expired!</strong> — ${names(expired)}</div>`;
  if (nearExp.length)  html += `<div class="alert-banner warning">⚠️ <strong>${nearExp.length} expiring within ${nearDays} days</strong> — ${names(nearExp)}</div>`;
  if (lowStock.length) html += `<div class="alert-banner warning">📉 <strong>${lowStock.length} low on stock</strong> (below ${lowThresh} units)</div>`;
  const el = document.getElementById('dashboardAlerts');
  if (el) el.innerHTML = html;
}

function updateRecentTable() {
  const tbody = document.getElementById('recentMedicinesTable');
  if (!tbody) return;
  if (!medicines.length) {
    tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><div class="empty-state-icon">📭</div><div class="empty-state-title">No medicines yet</div></div></td></tr>`;
    return;
  }
  tbody.innerHTML = medicines.slice(0,8).map(m => `
    <tr>
      <td><div class="medicine-name-cell">${esc(m.medicineName)}</div><div style="font-size:11px;color:var(--text-muted)">${esc(m.companyName)}</div></td>
      <td><span class="medicine-id-cell">${esc(m.batchNumber)}</span></td>
      <td><span class="badge badge-info">${esc(m.category)}</span></td>
      <td><strong>${m.quantity}</strong></td>
      <td>${formatDate(m.expiryDate)}</td>
      <td>${getStatusBadge(computeStatus(m))}</td>
    </tr>`).join('');
}

// ============================================================
// INVENTORY TABLE
// ============================================================
function updateInventoryTable() { filterInventory(); }

function filterInventory() {
  const search = document.getElementById('inventorySearch')?.value.toLowerCase() || '';
  const cat    = document.getElementById('categoryFilter')?.value || '';
  const stat   = document.getElementById('statusFilter')?.value  || '';

  filteredMedicines = medicines.filter(m => {
    const matchSearch = !search || ['medicineName','batchNumber','companyName','medicineId','category'].some(k => m[k]?.toLowerCase().includes(search));
    const matchCat    = !cat  || m.category === cat;
    const matchStat   = !stat || computeStatus(m) === stat;
    return matchSearch && matchCat && matchStat;
  });

  filteredMedicines.sort((a,b) => {
    let av = a[sortField]||'', bv = b[sortField]||'';
    if (['quantity','price'].includes(sortField)) { av = parseFloat(av)||0; bv = parseFloat(bv)||0; }
    return av < bv ? -sortDir : av > bv ? sortDir : 0;
  });

  currentPage = 1;
  renderInventoryPage();
}

function renderInventoryPage() {
  const start = (currentPage - 1) * ITEMS_PER_PAGE;
  const items = filteredMedicines.slice(start, start + ITEMS_PER_PAGE);
  const tbody = document.getElementById('inventoryTableBody');
  if (!tbody) return;

  if (!filteredMedicines.length) {
    tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state"><div class="empty-state-icon">🔍</div><div class="empty-state-title">No medicines found</div></div></td></tr>`;
    const infoEl = document.getElementById('paginationInfo');
    const btnsEl = document.getElementById('paginationBtns');
    if (infoEl) infoEl.textContent = 'No results';
    if (btnsEl) btnsEl.innerHTML   = '';
    return;
  }

  tbody.innerHTML = items.map(m => {
    const days  = getDaysUntilExpiry(m.expiryDate);
    const daysColor = days < 0 ? 'var(--accent-red)' : days <= 30 ? 'var(--accent-amber)' : 'var(--text-muted)';
    const daysLabel = days < 0 ? 'Expired' : days === 0 ? 'Expires today' : days + ' days left';
    return `<tr>
      <td><div class="medicine-name-cell">${esc(m.medicineName)}</div><div style="font-size:11px;color:var(--text-muted)">${esc(m.companyName)}</div></td>
      <td><span class="medicine-id-cell">${esc(m.medicineId||'—')}</span></td>
      <td><span class="medicine-id-cell">${esc(m.batchNumber)}</span></td>
      <td><span class="badge badge-info" style="font-size:10px">${esc(m.category)}</span></td>
      <td><strong style="color:${m.quantity<=10?'var(--accent-red)':'var(--text-primary)'}">${m.quantity}</strong></td>
      <td>₹${(m.price||0).toFixed(2)}</td>
      <td>${formatDate(m.packagingDate)}</td>
      <td><div>${formatDate(m.expiryDate)}</div><div style="font-size:10px;color:${daysColor}">${daysLabel}</div></td>
      <td>${getStatusBadge(computeStatus(m))}</td>
      <td><div class="action-btns">
        <button class="btn btn-secondary btn-xs" onclick="openEditModal('${m.id}')" title="Edit">✏️</button>
        <button class="btn btn-xs" style="background:rgba(0,229,255,0.1);color:var(--accent-cyan);border:1px solid rgba(0,229,255,0.2)" onclick="openQRModal('${m.id}')" title="QR">📱</button>
        <button class="btn btn-danger btn-xs" onclick="openDeleteModal('${m.id}','${esc(m.medicineName)}')" title="Delete">🗑️</button>
      </div></td>
    </tr>`;
  }).join('');

  const total  = filteredMedicines.length;
  const end    = Math.min(start + ITEMS_PER_PAGE, total);
  const pages  = Math.ceil(total / ITEMS_PER_PAGE);
  const infoEl = document.getElementById('paginationInfo');
  const btnsEl = document.getElementById('paginationBtns');
  if (infoEl) infoEl.textContent = `Showing ${start+1}–${end} of ${total}`;
  if (btnsEl) {
    let btns = currentPage > 1 ? `<div class="page-btn" onclick="goToPage(${currentPage-1})">‹</div>` : '';
    for (let i = Math.max(1, currentPage-2); i <= Math.min(pages, currentPage+2); i++)
      btns += `<div class="page-btn ${i===currentPage?'active':''}" onclick="goToPage(${i})">${i}</div>`;
    if (currentPage < pages) btns += `<div class="page-btn" onclick="goToPage(${currentPage+1})">›</div>`;
    btnsEl.innerHTML = btns;
  }
}

function goToPage(p) { currentPage = p; renderInventoryPage(); }
function sortTable(field) { sortField === field ? sortDir *= -1 : (sortField = field, sortDir = 1); filterInventory(); }

// ============================================================
// EXPIRY TRACKER
// ============================================================
function updateExpiryCards(filter='all') {
  const nearDays = parseInt(document.getElementById('nearExpiryDays')?.value || 30);
  const map = {
    expired: m => getDaysUntilExpiry(m.expiryDate) < 0,
    warning: m => { const d = getDaysUntilExpiry(m.expiryDate); return d >= 0 && d <= nearDays; },
    safe:    m => getDaysUntilExpiry(m.expiryDate) > nearDays,
  };
  let list = filter === 'all' ? [...medicines] : medicines.filter(map[filter]);
  list.sort((a,b) => new Date(a.expiryDate) - new Date(b.expiryDate));

  const grid = document.getElementById('expiryCardsGrid');
  if (!grid) return;
  if (!list.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><div class="empty-state-icon">✅</div><div class="empty-state-title">Nothing to show</div></div>`;
    return;
  }

  grid.innerHTML = list.map(m => {
    const days  = getDaysUntilExpiry(m.expiryDate);
    const cls   = days < 0 ? 'expired' : days <= nearDays ? 'warning' : 'safe';
    const label = days < 0 ? `${Math.abs(days)}d expired` : days === 0 ? 'Expires TODAY' : `${days} days`;
    const life  = Math.max(1, (new Date(m.expiryDate) - new Date(m.manufacturingDate || m.createdAt)) / 86400000);
    const pct   = Math.max(0, Math.min(100, (days / life) * 100));
    const color = cls === 'safe' ? 'var(--status-safe)' : cls === 'warning' ? 'var(--status-warning)' : 'var(--status-danger)';
    const statusLabel = cls === 'expired' ? 'Expired' : cls === 'warning' ? 'Near Expiry' : 'Safe';
    return `<div class="expiry-card">
      <div class="expiry-card-top">
        <div><div class="expiry-medicine-name">${esc(m.medicineName)}</div><div class="expiry-batch">${esc(m.batchNumber)} · ${esc(m.companyName)}</div></div>
        ${getStatusBadge(statusLabel)}
      </div>
      <div class="expiry-countdown ${cls}">${label}</div>
      <div class="expiry-date-label">Expires: ${formatDate(m.expiryDate)}</div>
      <div style="margin-top:10px;font-size:12px;color:var(--text-muted);display:flex;justify-content:space-between">
        <span>📦 ${m.quantity} units</span><span>📍 ${esc(m.storageLocation||'N/A')}</span>
      </div>
      <div class="expiry-progress"><div class="expiry-progress-bar" style="width:${pct}%;background:${color}"></div></div>
    </div>`;
  }).join('');
}

function filterExpiry(type, btn) {
  document.querySelectorAll('.expiry-tab').forEach(t => t.className = 'expiry-tab');
  btn.classList.add(`active-${type}`);
  updateExpiryCards(type);
}

function updateExpiryBadge() {
  const nearDays = parseInt(document.getElementById('nearExpiryDays')?.value || 30);
  const count = medicines.filter(m => { const d = getDaysUntilExpiry(m.expiryDate); return d < 0 || d <= nearDays; }).length;
  const badge = document.getElementById('expiryBadge');
  if (!badge) return;
  badge.style.display = count ? 'inline-block' : 'none';
  badge.textContent   = count;
}

// ============================================================
// MODALS
// ============================================================
function openEditModal(id) {
  const m = medicines.find(x => x.id === id);
  if (!m) return;
  const fields = {
    editDocId:'id', eMedicineName:'medicineName', eMedicineId:'medicineId',
    eBatchNumber:'batchNumber', eCompanyName:'companyName', eCategory:'category',
    eQuantity:'quantity', ePrice:'price', eSupplierName:'supplierName',
    eStorageLocation:'storageLocation', eManufacturingDate:'manufacturingDate',
    ePackagingDate:'packagingDate', eExpiryDate:'expiryDate', eNotes:'notes'
  };
  Object.entries(fields).forEach(([el, key]) => {
    const domEl = document.getElementById(el);
    if (domEl) domEl.value = m[key] || '';
  });
  openModal('editModal');
}

async function handleEditMedicine(e) {
  e.preventDefault();
  const id = document.getElementById('editDocId').value;
  const g  = el => document.getElementById(el)?.value ?? '';
  const data = {
    medicineName: g('eMedicineName').trim(), medicineId: g('eMedicineId').trim(),
    batchNumber: g('eBatchNumber').trim(), companyName: g('eCompanyName').trim(),
    category: g('eCategory'), quantity: parseInt(g('eQuantity')) || 0,
    price: parseFloat(g('ePrice')) || 0, supplierName: g('eSupplierName').trim(),
    storageLocation: g('eStorageLocation').trim(), manufacturingDate: g('eManufacturingDate'),
    packagingDate: g('ePackagingDate'), expiryDate: g('eExpiryDate'), notes: g('eNotes').trim(),
  };
  try {
    if (isDemoMode) {
      const i = medicines.findIndex(m => m.id === id);
      if (i !== -1) medicines[i] = { ...medicines[i], ...data };
      updateAllViews();
    } else {
      await updateMedicineInFirestore(id, data);
    }
    closeModal('editModal');
    showToast('success','Updated!', `${data.medicineName} updated`);
  } catch(err) {
    showToast('error','Update Failed', err.message);
  }
}

function openDeleteModal(id, name) {
  deleteTargetId = id;
  const nameEl = document.getElementById('deleteModalName');
  if (nameEl) nameEl.textContent = name;
  openModal('deleteModal');
}

async function confirmDelete() {
  if (!deleteTargetId) return;
  const m = medicines.find(x => x.id === deleteTargetId);
  try {
    if (isDemoMode) {
      medicines = medicines.filter(x => x.id !== deleteTargetId);
      updateAllViews();
    } else {
      await deleteMedicineFromFirestore(deleteTargetId);
    }
    closeModal('deleteModal');
    showToast('success','Deleted!', `${m?.medicineName||'Medicine'} removed`);
    addNotification('danger','🗑️ Deleted', `${m?.medicineName} removed from inventory`);
    deleteTargetId = null;
  } catch(err) {
    showToast('error','Delete Failed', err.message);
  }
}

function openQRModal(id) {
  const m = medicines.find(x => x.id === id);
  if (!m) return;
  const nameEl    = document.getElementById('qrMedicineName');
  const container = document.getElementById('qrContainer');
  if (nameEl) nameEl.textContent = m.medicineName;
  if (container) {
    container.innerHTML = '';
    new QRCode(container, {
      text: `Medicine:${m.medicineName}\nID:${m.medicineId}\nBatch:${m.batchNumber}\nExpiry:${m.expiryDate}\nQty:${m.quantity}`,
      width:200, height:200, colorDark:'#000', colorLight:'#fff', correctLevel:QRCode.CorrectLevel.H
    });
  }
  openModal('qrModal');
}

function openModal(id)  { document.getElementById(id)?.classList.add('open'); }
function closeModal(id) { document.getElementById(id)?.classList.remove('open'); }

// ============================================================
// CHARTS
// ============================================================
function initCharts() {
  Object.values(charts).forEach(c => { try { c.destroy(); } catch(e){} });
  charts = {};
  const tickStyle  = { color:'rgba(255,255,255,0.5)', font:{ family:'Space Grotesk', size:11 } };
  const gridStyle  = { color:'rgba(255,255,255,0.04)' };
  const legendOpts = { labels:{ color:'rgba(255,255,255,0.6)', font:{ family:'Space Grotesk', size:12 } } };
  const catEl = document.getElementById('categoryChart');
  const expEl = document.getElementById('expiryChart');
  const stockEl = document.getElementById('stockChart');
  if (catEl) charts.category = new Chart(catEl, { type:'doughnut', data:{ labels:[], datasets:[{ data:[], backgroundColor:['#00e5ff','#10f7a0','#fbbf24','#ff4757','#a78bfa','#3b82f6','#f97316','#ec4899'], borderWidth:0, hoverOffset:6 }] }, options:{ cutout:'65%', plugins:{ legend:{ ...legendOpts, position:'right' } } } });
  if (expEl)  charts.expiry  = new Chart(expEl,  { type:'doughnut', data:{ labels:['Safe','Near Expiry','Expired'], datasets:[{ data:[0,0,0], backgroundColor:['#10f7a0','#fbbf24','#ff4757'], borderWidth:0, hoverOffset:6 }] }, options:{ cutout:'65%', plugins:{ legend:{ ...legendOpts, position:'right' } } } });
  if (stockEl) charts.stock  = new Chart(stockEl, { type:'bar', data:{ labels:[], datasets:[{ label:'Quantity', data:[], backgroundColor:'rgba(0,229,255,0.2)', borderColor:'rgba(0,229,255,0.8)', borderWidth:1, borderRadius:6, borderSkipped:false }] }, options:{ scales:{ x:{ ticks:tickStyle, grid:gridStyle }, y:{ ticks:tickStyle, grid:gridStyle } }, plugins:{ legend:{ display:false } } } });
  updateCharts();
}

function updateCharts() {
  if (!charts.category) return;
  const nearDays = parseInt(document.getElementById('nearExpiryDays')?.value || 30);
  const cats = {};
  medicines.forEach(m => { cats[m.category] = (cats[m.category]||0) + 1; });
  charts.category.data.labels = Object.keys(cats);
  charts.category.data.datasets[0].data = Object.values(cats);
  charts.category.update();
  const safe = medicines.filter(m => getDaysUntilExpiry(m.expiryDate) > nearDays).length;
  const warn = medicines.filter(m => { const d = getDaysUntilExpiry(m.expiryDate); return d >= 0 && d <= nearDays; }).length;
  const exp  = medicines.filter(m => getDaysUntilExpiry(m.expiryDate) < 0).length;
  if (charts.expiry) { charts.expiry.data.datasets[0].data = [safe,warn,exp]; charts.expiry.update(); }
  const top = [...medicines].sort((a,b) => b.quantity - a.quantity).slice(0,10);
  if (charts.stock) {
    charts.stock.data.labels = top.map(m => m.medicineName.length > 15 ? m.medicineName.slice(0,15)+'…' : m.medicineName);
    charts.stock.data.datasets[0].data = top.map(m => m.quantity);
    charts.stock.update();
  }
}

// ============================================================
// REPORTS & EXPORTS
// ============================================================
function updateReportTable() {
  const tbody = document.getElementById('reportTableBody');
  if (!tbody) return;
  if (!medicines.length) { tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;color:var(--text-muted);padding:30px">No data</td></tr>`; return; }
  tbody.innerHTML = medicines.map(m => `
    <tr>
      <td>${esc(m.medicineName)}</td><td>${esc(m.medicineId||'—')}</td><td>${esc(m.batchNumber)}</td>
      <td>${esc(m.companyName)}</td><td>${esc(m.category)}</td><td>${m.quantity}</td>
      <td>₹${(m.price||0).toFixed(2)}</td><td>${formatDate(m.packagingDate)}</td>
      <td>${formatDate(m.expiryDate)}</td><td>${getStatusBadge(computeStatus(m))}</td>
    </tr>`).join('');
}

function exportToCSV() {
  const headers = ['Medicine Name','Medicine ID','Batch No','Company','Category','Quantity','Price','Mfg Date','Pkg Date','Expiry Date','Status','Storage','Supplier','Notes'];
  const q = v => `"${(v||'').toString().replace(/"/g,'""')}"`;
  const rows = medicines.map(m => [m.medicineName,m.medicineId,m.batchNumber,m.companyName,m.category,m.quantity,m.price,m.manufacturingDate,m.packagingDate,m.expiryDate,computeStatus(m),m.storageLocation,m.supplierName,m.notes].map(q));
  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  downloadFile(new Blob([csv],{type:'text/csv'}), `meditrack-inventory-${today()}.csv`);
  showToast('success','CSV Exported!','Inventory downloaded');
}

function exportPDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation:'landscape' });
  doc.setFillColor(5,8,16); doc.rect(0,0,297,210,'F');
  doc.setTextColor(0,229,255); doc.setFontSize(20); doc.setFont('helvetica','bold');
  doc.text('MediTrack Pro — Inventory Report',14,20);
  doc.setTextColor(200,210,220); doc.setFontSize(10); doc.setFont('helvetica','normal');
  doc.text(`Generated: ${new Date().toLocaleString()}  |  Total: ${medicines.length}`,14,28);
  const cols = ['Medicine','Batch','Company','Category','Qty','Price','Expiry','Status'];
  const widths = [55,35,35,30,15,20,30,25];
  let y=38, x=14;
  doc.setFillColor(20,30,60); doc.rect(14,y-5,265,8,'F');
  doc.setTextColor(0,229,255); doc.setFontSize(8); doc.setFont('helvetica','bold');
  cols.forEach((h,i) => { doc.text(h,x+1,y); x+=widths[i]; }); y+=6;
  doc.setFont('helvetica','normal');
  medicines.forEach((m,ri) => {
    if (y > 195) { doc.addPage(); y=20; }
    if (ri%2===0) { doc.setFillColor(14,22,40); doc.rect(14,y-4,265,7,'F'); }
    const status = computeStatus(m);
    const row = [m.medicineName?.slice(0,25), m.batchNumber, m.companyName?.slice(0,15), m.category, m.quantity, `Rs.${(m.price||0).toFixed(0)}`, formatDate(m.expiryDate), status];
    x = 14;
    row.forEach((c, i) => {
      if (i === 7) {
        if (status === 'Safe') doc.setTextColor(16,247,160);
        else if (status === 'Expired') doc.setTextColor(255,71,87);
        else doc.setTextColor(251,191,36);
      } else { doc.setTextColor(220,230,240); }
      doc.text(String(c||'—'), x+1, y); x += widths[i];
    });
    y += 7;
  });
  doc.save(`meditrack-report-${today()}.pdf`);
  showToast('success','PDF Exported!','Report downloaded');
}

function exportExpiryReport() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const nearDays = parseInt(document.getElementById('nearExpiryDays')?.value||30);
  const alerts = medicines.filter(m => { const d=getDaysUntilExpiry(m.expiryDate); return d<0||d<=nearDays; }).sort((a,b) => new Date(a.expiryDate)-new Date(b.expiryDate));
  doc.setFontSize(16); doc.text('Expiry Alert Report',14,20);
  doc.setFontSize(10); doc.text(`Date: ${new Date().toLocaleDateString()}  |  Alerts: ${alerts.length}`,14,28);
  let y=40;
  alerts.forEach(m => {
    if (y>270) { doc.addPage(); y=20; }
    const d=getDaysUntilExpiry(m.expiryDate);
    if (d < 0) doc.setTextColor(255,0,0); else doc.setTextColor(255,136,0);
    doc.text(`${m.medicineName} | Batch:${m.batchNumber} | ${d<0?'EXPIRED':d+' days'} | Qty:${m.quantity}`,14,y);
    y+=8;
  });
  doc.save('meditrack-expiry-report.pdf');
  showToast('success','Expiry Report Downloaded','');
}

function printInventory() { window.print(); }

// ============================================================
// NOTIFICATIONS
// ============================================================
function handleNotificationClick(title) {
  if (title.includes('Expired') || title.includes('Expiring')) showPage('expiryTracker', document.querySelector('[data-page="expiryTracker"]'));
  else if (title.includes('Low Stock')) showPage('inventory', document.querySelector('[data-page="inventory"]'));
  notifPanelOpen = false;
  document.getElementById('notifPanel')?.classList.remove('open');
}

function generateNotifications() {
  notifications = notifications.filter(n => n.manual === true);
  const nearDays  = parseInt(document.getElementById('nearExpiryDays')?.value  || 30);
  const lowThresh = parseInt(document.getElementById('lowStockThreshold')?.value || 10);
  medicines.forEach(m => {
    const d = getDaysUntilExpiry(m.expiryDate);
    if (d < 0)            notifications.push({ id:m.id+'_exp',  type:'danger',  title:'🚨 Expired',   desc:`${m.medicineName} expired ${Math.abs(d)} days ago`, time:new Date(), manual:false });
    else if (d<=nearDays) notifications.push({ id:m.id+'_warn', type:'warning', title:'⏰ Expiring',  desc:`${m.medicineName} expires in ${d} days`,            time:new Date(), manual:false });
    if ((m.quantity||0) <= lowThresh && d >= 0)
                          notifications.push({ id:m.id+'_low',  type:'warning', title:'📉 Low Stock', desc:`${m.medicineName} has ${m.quantity} units left`,    time:new Date(), manual:false });
  });
  const dot = document.getElementById('notifDot');
  if (dot) dot.style.display = notifications.length ? 'block' : 'none';
  renderNotifications();
}

function addNotification(type, title, desc) {
  notifications.unshift({ id:Date.now(), type, title, desc, time:new Date(), manual:true });
  if (notifications.length > 50) notifications.pop();
  const dot = document.getElementById('notifDot');
  if (dot) dot.style.display = 'block';
  renderNotifications();
}

function renderNotifications() {
  const list = document.getElementById('notifList');
  if (!list) return;
  if (!notifications.length) { list.innerHTML = `<div class="empty-state" style="padding:40px 20px"><div class="empty-state-icon">🔔</div><div class="empty-state-title">No notifications</div></div>`; return; }
  list.innerHTML = notifications.slice(0,20).map(n => `
    <div class="notif-item" onclick="handleNotificationClick('${esc(n.title)}')">
      <div class="notif-text">
        <div class="notif-title">${n.title}</div>
        <div class="notif-desc">${n.desc}</div>
        <div class="notif-time">${timeAgo(n.time)}</div>
      </div>
    </div>`).join('');
}

function toggleNotifPanel() {
  notifPanelOpen = !notifPanelOpen;
  document.getElementById('notifPanel')?.classList.toggle('open', notifPanelOpen);
  const dot = document.getElementById('notifDot');
  if (dot) dot.style.display = 'none';
}

// ============================================================
// TOAST
// ============================================================
function showToast(type, title, msg) {
  const icons = { success:'✅', error:'❌', warning:'⚠️', info:'ℹ️' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<div class="toast-icon">${icons[type]||'ℹ️'}</div><div class="toast-content"><div class="toast-title">${title}</div>${msg?`<div class="toast-msg">${msg}</div>`:''}</div>`;
  document.getElementById('toastContainer')?.appendChild(toast);
  setTimeout(() => { toast.style.animation = 'toastOut 0.3s ease forwards'; setTimeout(() => toast.remove(), 300); }, 3500);
}

// ============================================================
// NAVIGATION
// ============================================================
function showPage(pageId, navEl) {
  document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
  document.getElementById(`page-${pageId}`)?.classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (navEl) navEl.classList.add('active');

  const titles = { dashboard:'Dashboard', addMedicine:'Add Medicine', inventory:'Inventory', expiryTracker:'Expiry Tracker', reports:'Reports', settings:'Settings' };
  const titleEl = document.getElementById('topbarTitle');
  if (titleEl) titleEl.textContent = titles[pageId] || pageId;

  if (pageId === 'inventory')     filterInventory();
  if (pageId === 'expiryTracker') updateExpiryCards('all');
  if (pageId === 'reports')       updateReportTable();

  // Close sidebar on mobile after navigation
  if (window.innerWidth <= 1024) closeSidebar();
}

function handleGlobalSearch(val) {
  if (val.length >= 2) {
    showPage('inventory', document.querySelector('[data-page="inventory"]'));
    const searchEl = document.getElementById('inventorySearch');
    if (searchEl) searchEl.value = val;
    filterInventory();
  }
}

function refreshData() {
  if (!isDemoMode) loadMedicinesFromFirestore(); else updateAllViews();
  showToast('info','Refreshed','Data updated');
}

// ============================================================
// UTILS
// ============================================================
function formatDate(d) {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}); } catch { return d; }
}
function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function timeAgo(date) {
  const s = Math.floor((new Date() - date) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s/60)+'m ago';
  if (s < 86400) return Math.floor(s/3600)+'h ago'; return Math.floor(s/86400)+'d ago';
}
function today() { return new Date().toISOString().split('T')[0]; }
function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

// ============================================================
// GLOBAL EXPORTS
// ============================================================
window.showPage            = showPage;
window.toggleMobileSidebar = toggleMobileSidebar;
window.openSidebar         = openSidebar;
window.closeSidebar        = closeSidebar;
window.handleGlobalSearch  = handleGlobalSearch;
window.refreshData         = refreshData;

window.handleLogin         = handleLogin;
window.handleSignup        = handleSignup;
window.handleLogout        = handleLogout;
window.handleGoogleSignIn  = handleGoogleSignIn;
window.showLogin           = showLogin;
window.showSignup          = showSignup;

window.handleAddMedicine   = handleAddMedicine;
window.handleEditMedicine  = handleEditMedicine;
window.resetMedicineForm   = resetMedicineForm;

window.openModal           = openModal;
window.closeModal          = closeModal;
window.openEditModal       = openEditModal;
window.openDeleteModal     = openDeleteModal;
window.confirmDelete       = confirmDelete;
window.openQRModal         = openQRModal;

window.filterInventory     = filterInventory;
window.goToPage            = goToPage;
window.sortTable           = sortTable;

window.filterExpiry        = filterExpiry;

window.exportToCSV         = exportToCSV;
window.exportPDF           = exportPDF;
window.exportExpiryReport  = exportExpiryReport;
window.printInventory      = printInventory;

window.toggleNotifPanel        = toggleNotifPanel;
window.handleNotificationClick = handleNotificationClick;
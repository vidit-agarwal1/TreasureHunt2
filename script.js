/* ============================================================
   1. FIREBASE CONFIG — replace with your own project's keys.
   See README.md for the step-by-step (free) setup.
   Until this is filled in, the app runs in local "demo mode":
   fully functional, but scores stay only on this device.
   ============================================================ */
const firebaseConfig = {
  apiKey: "AIzaSyDxrvNLjBpxNQftbNTTGFi7yGt-0Ks3UIw",
  authDomain: "docw-treasure-hunt.firebaseapp.com",
  projectId: "docw-treasure-hunt",
  storageBucket: "docw-treasure-hunt.firebasestorage.app",
  messagingSenderId: "241667830650",
  appId: "1:241667830650:web:b7755475cbca2ba37e1cc3",
  measurementId: "G-C7CD7SP1ZK"
};

/* ============================================================
   App state
   ============================================================ */
let db = null;
let demoMode = true;
let teams = []; // {id, name, score}
let unsubscribe = null;
let lastAction = null; // for undo
let toastTimer = null;

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

/* ---------- init ---------- */
async function init(){
  const looksConfigured = firebaseConfig.apiKey && firebaseConfig.apiKey !== "REPLACE_ME";
  if (looksConfigured){
    try{
      firebase.initializeApp(firebaseConfig);
      db = firebase.firestore();
      demoMode = false;
      listenToTeams();
      setStatus(true);
    }catch(e){
      console.error("Firebase init failed, falling back to demo mode:", e);
      startDemoMode();
    }
  } else {
    startDemoMode();
  }

  bindUI();
  routeFromHash();
  window.addEventListener('hashchange', routeFromHash);
}

function setStatus(live){
  $('#liveDot').classList.toggle('offline', !live);
  $('#statusText').textContent = live ? 'Live' : 'Demo mode';
  $('#configBanner').hidden = live;
}

function startDemoMode(){
  demoMode = true;
  setStatus(false);
  const saved = localStorage.getItem('demoTeams');
  teams = saved ? JSON.parse(saved) : [];
  renderAll();
}

function saveDemo(){
  localStorage.setItem('demoTeams', JSON.stringify(teams));
  renderAll();
}

function listenToTeams(){
  if (unsubscribe) unsubscribe();
  unsubscribe = db.collection('teams').orderBy('score','desc').onSnapshot((snap) => {
    const updatedIds = [];
    snap.docChanges().forEach(c => { if(c.type === 'modified') updatedIds.push(c.doc.id); });
    teams = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderAll(updatedIds);
  }, (err) => {
    console.error("Firestore read failed:", err);
    setStatus(false);
  });
}

/* ---------- routing ---------- */
function routeFromHash(){
  const hash = location.hash || '#board';
  $('#navBoard').classList.toggle('active', hash === '#board' || hash === '');
  $('#navRules').classList.toggle('active', hash.startsWith('#rules'));
  $('#navMagic').classList.toggle('active', hash.startsWith('#magic'));
  $('#navAdmin').classList.toggle('active', hash.startsWith('#admin'));

  $('#boardView').hidden = true;
  $('#rulesView').hidden = true;
  $('#magicView').hidden = true;
  $('#adminLoginView').hidden = true;
  $('#adminView').hidden = true;

  if (hash.startsWith('#admin')){
    const isAdmin = sessionStorage.getItem('isAdmin') === 'true';
    $('#adminLoginView').hidden = isAdmin;
    $('#adminView').hidden = !isAdmin;
    if (isAdmin) renderAdminList();
  } else if (hash.startsWith('#rules')){
    $('#rulesView').hidden = false;
  } else if (hash.startsWith('#magic')){
    $('#magicView').hidden = false;
  } else {
    $('#boardView').hidden = false;
  }
}

/* ---------- rendering: public board ---------- */
function renderAll(updatedIds){
  renderPodium();
  renderBoardList(updatedIds);
  if (!$('#adminView').hidden) renderAdminList();
  updateCompass();
}

function sortedTeams(){
  return [...teams].sort((a,b) => (b.score - a.score) || a.name.localeCompare(b.name));
}

function renderPodium(){
  const top3 = sortedTeams().slice(0,3);
  const medals = ['I','II','III'];
  const wrap = $('#podium');
  if (teams.length === 0){
    wrap.innerHTML = `<div class="podium-empty" style="grid-column:1/-1; text-align:center; padding:20px;">No teams yet — add your first team from the Committee tab.</div>`;
    return;
  }
  wrap.innerHTML = top3.map((t,i) => `
    <div class="podium-card rank-${i+1}">
      <div class="podium-medal">${medals[i]}</div>
      <div class="podium-name">${escapeHtml(t.name)}</div>
      <div class="podium-score">${t.score}</div>
    </div>
  `).join('') + Array(Math.max(0,3-top3.length)).fill('<div class="podium-card podium-empty">—</div>').join('');
}

function renderBoardList(updatedIds){
  const q = ($('#publicSearch').value || '').toLowerCase().trim();
  const list = sortedTeams();
  const maxScore = Math.max(1, ...list.map(t => t.score || 0));
  const filtered = list.filter(t => t.name.toLowerCase().includes(q));

  if (list.length === 0){
    $('#boardList').innerHTML = `<div class="empty-state">The board is empty right now. Check back once the committee adds teams.</div>`;
    return;
  }
  if (filtered.length === 0){
    $('#boardList').innerHTML = `<div class="empty-state">No team matches “${escapeHtml(q)}”.</div>`;
    return;
  }

  $('#boardList').innerHTML = filtered.map(t => {
    const rank = list.findIndex(x => x.id === t.id) + 1;
    const pct = Math.max(2, Math.round((t.score || 0) / maxScore * 100));
    const flash = updatedIds && updatedIds.includes(t.id) ? 'just-updated' : '';
    return `
      <div class="board-row ${rank<=3?'top3':''} ${flash}">
        <div class="rank-num">${rank}</div>
        <div class="team-name">${escapeHtml(t.name)}
          <span class="track"><span style="width:${pct}%"></span></span>
        </div>
        <div class="row-score">${t.score || 0}</div>
      </div>`;
  }).join('');
}

function updateCompass(){
  const leader = sortedTeams()[0];
  const needle = $('#compassNeedle');
  if (!leader){ needle.style.transform = 'rotate(0deg)'; return; }
  // deterministic pseudo-angle from name so it feels alive without being random each render
  let hash = 0;
  for (const ch of leader.name) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  needle.style.transform = `rotate(${hash}deg)`;
}

/* ---------- rendering: admin list ---------- */
function renderAdminList(){
  const q = ($('#adminSearch').value || '').toLowerCase().trim();
  const list = sortedTeams().filter(t => t.name.toLowerCase().includes(q));
  const box = $('#adminList');

  if (teams.length === 0){
    box.innerHTML = `<div class="empty-state">No teams yet. Add teams above.</div>`;
    return;
  }
  if (list.length === 0){
    box.innerHTML = `<div class="empty-state">No team matches “${escapeHtml(q)}”.</div>`;
    return;
  }

  box.innerHTML = list.map(t => `
    <div class="admin-row" data-id="${t.id}">
      <div class="name-block">
        <div class="nm">${escapeHtml(t.name)}</div>
        <div class="sc">${t.score || 0} pts</div>
      </div>
      <div class="admin-actions">
        <button class="chip easy" data-delta="50">+50</button>
        <button class="chip medium" data-delta="100">+100</button>
        <button class="chip hard" data-delta="150">+150</button>
        <input type="number" class="mini-input" placeholder="±pts" data-custom>
        <button class="chip" data-apply-custom>Apply</button>
        <button class="icon-btn" data-delete title="Remove team">✕</button>
      </div>
    </div>
  `).join('');

  // bind row actions
  $$('#adminList .admin-row').forEach(row => {
    const id = row.dataset.id;
    row.querySelectorAll('[data-delta]').forEach(btn => {
      btn.addEventListener('click', () => changeScore(id, parseInt(btn.dataset.delta,10)));
    });
    row.querySelector('[data-apply-custom]').addEventListener('click', () => {
      const input = row.querySelector('[data-custom]');
      const val = parseInt(input.value, 10);
      if (!isNaN(val) && val !== 0){
        changeScore(id, val);
        input.value = '';
      }
    });
    row.querySelector('[data-delete]').addEventListener('click', () => {
      const team = teams.find(t => t.id === id);
      if (confirm(`Remove "${team.name}" from the leaderboard?`)) deleteTeam(id);
    });
  });
}

/* ---------- data operations ---------- */
function addTeam(name){
  name = name.trim();
  if (!name) return;
  if (demoMode){
    teams.push({ id: 'demo-' + Date.now() + Math.random().toString(36).slice(2,6), name, score: 0 });
    saveDemo();
  } else {
    db.collection('teams').add({ name, score: 0, createdAt: Date.now() });
  }
}

function bulkAddTeams(namesRaw){
  const names = namesRaw.split('\n').map(n => n.trim()).filter(Boolean);
  if (names.length === 0) return;
  if (demoMode){
    names.forEach(name => teams.push({ id: 'demo-' + Date.now() + Math.random().toString(36).slice(2,6), name, score: 0 }));
    saveDemo();
  } else {
    const batch = db.batch();
    names.forEach(name => {
      const ref = db.collection('teams').doc();
      batch.set(ref, { name, score: 0, createdAt: Date.now() });
    });
    batch.commit();
  }
}

function changeScore(id, delta){
  const team = teams.find(t => t.id === id);
  if (!team) return;
  const prevScore = team.score || 0;
  const newScore = prevScore + delta;

  if (demoMode){
    team.score = newScore;
    saveDemo();
  } else {
    db.collection('teams').doc(id).update({ score: newScore });
  }
  showToast(`${delta > 0 ? '+' : ''}${delta} pts to ${team.name}`, () => {
    if (demoMode){ team.score = prevScore; saveDemo(); }
    else { db.collection('teams').doc(id).update({ score: prevScore }); }
  });
}

function deleteTeam(id){
  if (demoMode){
    teams = teams.filter(t => t.id !== id);
    saveDemo();
  } else {
    db.collection('teams').doc(id).delete();
  }
}

/* ---------- toast w/ undo ---------- */
function showToast(msg, undoFn){
  clearTimeout(toastTimer);
  $('#toastMsg').textContent = msg;
  $('#toast').classList.add('show');
  const undoBtn = $('#toastUndo');
  undoBtn.onclick = () => { undoFn(); $('#toast').classList.remove('show'); };
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 6000);
}

/* ---------- login ---------- */
async function attemptLogin(){
  const val = $('#passwordInput').value;

  const encoder = new TextEncoder();
  const data = encoder.encode(val);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

  const storedHash = "9552929bc70074eb42eeb96f7410edc32f02b4b16a197ff577f79142f23c4740";

  if (hashHex === storedHash){
    sessionStorage.setItem('isAdmin', 'true');
    $('#loginError').textContent = '';
    $('#passwordInput').value = '';
    routeFromHash();
  } else {
    $('#loginError').textContent = 'Incorrect password. Ask your event lead for the committee password.';
  }
}

function logout(){
  sessionStorage.removeItem('isAdmin');
  location.hash = '#board';
  routeFromHash();
}

/* ---------- utils ---------- */
function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

/* ---------- UI bindings ---------- */
function bindUI(){
  $('#loginBtn').addEventListener('click', attemptLogin);
  $('#passwordInput').addEventListener('keydown', e => { if (e.key === 'Enter') attemptLogin(); });
  $('#logoutBtn').addEventListener('click', logout);

  $('#addSingleTeamBtn').addEventListener('click', () => {
    addTeam($('#singleTeamInput').value);
    $('#singleTeamInput').value = '';
  });
  $('#singleTeamInput').addEventListener('keydown', e => {
    if (e.key === 'Enter'){ addTeam($('#singleTeamInput').value); $('#singleTeamInput').value=''; }
  });
  $('#bulkAddBtn').addEventListener('click', () => {
    bulkAddTeams($('#bulkTeamInput').value);
    $('#bulkTeamInput').value = '';
  });

  $('#publicSearch').addEventListener('input', () => renderBoardList());
  $('#adminSearch').addEventListener('input', () => renderAdminList());
}

init();

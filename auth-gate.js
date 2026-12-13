(function() {
  'use strict';

  // Skip Google Web Auth Gate inside offline Electron Desktop .exe or local file:// mode
  const isElectron = Boolean(window.electronAPI && window.electronAPI.isElectron);
  const isFileProto = window.location.protocol === 'file:';
  if (isElectron || isFileProto) return;

  const cfgWrap = window.SHAHID_FIREBASE_CONFIG || {};
  const MASTER_EMAIL = String(cfgWrap.masterAdminEmail || 'skshahid307@gmail.com').trim().toLowerCase();
  const fbCfg = cfgWrap.firebaseConfig || {};
  const isConfigured = Boolean(fbCfg.apiKey && !String(fbCfg.apiKey).startsWith('PASTE_YOUR_'));

  function injectOverlay() {
    if (document.getElementById('sh-auth-gate')) return;
    const div = document.createElement('div');
    div.id = 'sh-auth-gate';
    div.style.cssText = 'position:fixed;inset:0;z-index:999999;background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 55%,#0e7490 100%);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Segoe UI,Arial,sans-serif;';
    div.innerHTML = `
      <div style="width:100%;max-width:430px;background:#ffffff;border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,0.35);overflow:hidden;text-align:center;">
        <div style="background:linear-gradient(135deg,#0f296e,#1d4ed8);color:#fff;padding:24px 20px;">
          <div style="font-size:2.1rem;margin-bottom:6px;">🚢</div>
          <h2 style="margin:0;font-size:1.35rem;font-weight:800;">SHAHID ERP 4.0</h2>
          <div style="font-size:0.8rem;opacity:0.88;margin-top:4px;">Freight &amp; Rate Management Portal</div>
        </div>
        <div id="sh-auth-body" style="padding:24px 22px;">
          <div style="font-size:0.9rem;color:#334155;margin-bottom:18px;">Sign in with your Google account to access SHAHID ERP.</div>
          <button id="sh-google-signin-btn" type="button" style="width:100%;display:inline-flex;align-items:center;justify-content:center;gap:10px;padding:12px 16px;border-radius:10px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;font-size:0.95rem;font-weight:700;cursor:pointer;box-shadow:0 2px 6px rgba(15,23,42,0.08);">
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="G" style="width:20px;height:20px;"/>
            <span>Sign in with Google</span>
          </button>
          <div id="sh-auth-status" style="margin-top:14px;font-size:0.82rem;color:#64748b;"></div>
        </div>
      </div>`;
    document.body.appendChild(div);
  }

  function addMasterAdminButton(auth, dbFs, user) {
    if (document.getElementById('sh-master-users-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'sh-master-users-btn';
    btn.type = 'button';
    btn.textContent = '👑 Master Users';
    btn.title = 'Approve or revoke user access (' + user.email + ')';
    btn.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:99990;background:linear-gradient(135deg,#0f296e,#1d4ed8);color:#fff;border:2px solid #facc15;border-radius:999px;padding:8px 15px;font-weight:800;font-size:0.8rem;cursor:pointer;box-shadow:0 6px 18px rgba(15,23,42,0.28);';
    btn.onclick = () => openMasterUserModal(dbFs);
    document.body.appendChild(btn);

    const logoutBtn = document.createElement('button');
    logoutBtn.id = 'sh-web-logout-btn';
    logoutBtn.type = 'button';
    logoutBtn.textContent = '🚪 Sign Out (' + user.email.split('@')[0] + ')';
    logoutBtn.style.cssText = 'position:fixed;bottom:16px;right:155px;z-index:99990;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;border-radius:999px;padding:8px 14px;font-weight:700;font-size:0.78rem;cursor:pointer;box-shadow:0 4px 12px rgba(15,23,42,0.14);';
    logoutBtn.onclick = () => auth.signOut().then(() => window.location.reload());
    document.body.appendChild(logoutBtn);
  }

  async function openMasterUserModal(dbFs) {
    let modal = document.getElementById('sh-master-user-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'sh-master-user-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:999995;background:rgba(15,23,42,0.6);display:flex;align-items:center;justify-content:center;padding:16px;';
      modal.innerHTML = `<div style="width:100%;max-width:680px;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.3);font-family:Segoe UI,Arial,sans-serif;">
        <div style="background:linear-gradient(135deg,#0f296e,#1d4ed8);color:#fff;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:1rem;">👑 Master Admin — User Authentication (${MASTER_EMAIL})</strong>
          <button type="button" onclick="document.getElementById('sh-master-user-modal').style.display='none'" style="background:none;border:none;color:#fff;font-size:1.3rem;cursor:pointer;">×</button>
        </div>
        <div id="sh-master-user-list" style="padding:16px;max-height:70vh;overflow-y:auto;">Loading users...</div>
      </div>`;
      document.body.appendChild(modal);
    }
    modal.style.display = 'flex';
    const listEl = document.getElementById('sh-master-user-list');
    try {
      const snap = await dbFs.collection('erp_users').orderBy('requestedAt', 'desc').get();
      if (snap.empty) {
        listEl.innerHTML = '<div style="color:#64748b;text-align:center;padding:20px;">No new user sign-in requests yet.</div>';
        return;
      }
      const rows = [];
      snap.forEach(doc => {
        const u = doc.data() || {};
        const st = u.status || 'pending';
        const badgeBg = st === 'approved' ? '#dcfce7' : (st === 'revoked' ? '#fee2e2' : '#fef9c3');
        const badgeCol = st === 'approved' ? '#166534' : (st === 'revoked' ? '#dc2626' : '#854d0e');
        rows.push(`<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:8px;">
          <div>
            <div style="font-weight:800;color:#0f172a;">${u.name || 'User'} <span style="background:${badgeBg};color:${badgeCol};padding:2px 8px;border-radius:999px;font-size:0.72rem;margin-left:6px;">${st.toUpperCase()}</span></div>
            <div style="font-size:0.8rem;color:#475569;">${u.email || doc.id}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" data-uid="${doc.id}" data-act="approved" style="background:#16a34a;color:#fff;border:none;border-radius:6px;padding:6px 10px;font-weight:700;cursor:pointer;font-size:0.76rem;">✅ Approve</button>
            <button type="button" data-uid="${doc.id}" data-act="revoked" style="background:#dc2626;color:#fff;border:none;border-radius:6px;padding:6px 10px;font-weight:700;cursor:pointer;font-size:0.76rem;">⛔ Revoke</button>
          </div>
        </div>`);
      });
      listEl.innerHTML = rows.join('');
      listEl.querySelectorAll('button[data-uid]').forEach(b => {
        b.onclick = async () => {
          const uid = b.getAttribute('data-uid');
          const act = b.getAttribute('data-act');
          await dbFs.collection('erp_users').doc(uid).update({ status: act, updatedBy: MASTER_EMAIL, updatedAt: new Date().toISOString() });
          openMasterUserModal(dbFs);
        };
      });
    } catch (e) {
      listEl.innerHTML = `<div style="color:#dc2626;">Error loading users: ${e.message}</div>`;
    }
  }

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  async function initWebAuth() {
    injectOverlay();
    const statusEl = document.getElementById('sh-auth-status');
    const btn = document.getElementById('sh-google-signin-btn');

    if (!isConfigured) {
      if (statusEl) {
        statusEl.innerHTML = `<div style="background:#fef9c3;border:1px solid #fde047;color:#854d0e;padding:10px;border-radius:8px;text-align:left;font-size:0.78rem;">
          <b>Firebase Hosting Setup Needed:</b> Paste your Firebase Web App keys into <code>firebase-config.js</code> and run <code>firebase deploy</code>.<br/>Master Admin ID: <b>${MASTER_EMAIL}</b>
        </div>`;
      }
      if (btn) btn.style.display = 'none';
      return;
    }

    try {
      await loadScript('https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js');
      await loadScript('https://www.gstatic.com/firebasejs/10.12.5/firebase-auth-compat.js');
      await loadScript('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore-compat.js');

      if (!firebase.apps.length) firebase.initializeApp(fbCfg);
      const auth = firebase.auth();
      const dbFs = firebase.firestore();
      const provider = new firebase.auth.GoogleAuthProvider();

      if (btn) {
        btn.onclick = () => {
          if (statusEl) statusEl.textContent = 'Opening Google Sign-In...';
          auth.signInWithPopup(provider).catch(err => {
            if (statusEl) statusEl.innerHTML = `<span style="color:#dc2626;">${err.message}</span>`;
          });
        };
      }

      auth.onAuthStateChanged(async (user) => {
        const gate = document.getElementById('sh-auth-gate');
        if (!user) {
          if (gate) gate.style.display = 'flex';
          return;
        }
        const email = String(user.email || '').trim().toLowerCase();
        if (email === MASTER_EMAIL) {
          if (gate) gate.remove();
          addMasterAdminButton(auth, dbFs, user);
          return;
        }

        // Check Firestore approval for non-master users
        try {
          const ref = dbFs.collection('erp_users').doc(user.uid);
          const doc = await ref.get();
          if (!doc.exists) {
            await ref.set({
              email,
              name: user.displayName || email,
              status: 'pending',
              requestedAt: new Date().toISOString()
            });
          }
          const data = (await ref.get()).data() || {};
          if (data.status === 'approved') {
            if (gate) gate.remove();
            return;
          }
          const msg = data.status === 'revoked'
            ? `⛔ Access revoked for <b>${email}</b>. Contact Master Admin (<b>${MASTER_EMAIL}</b>).`
            : `⏳ Account <b>${email}</b> is <b>Pending Approval</b>.<br/>Please ask Master Admin (<b>${MASTER_EMAIL}</b>) to approve your access.`;
          if (statusEl) {
            statusEl.innerHTML = `<div style="background:#fff7ed;border:1px solid #fdba74;color:#9a3412;padding:10px;border-radius:8px;">${msg}</div>
              <button type="button" onclick="firebase.auth().signOut()" style="margin-top:10px;padding:6px 12px;border-radius:6px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-weight:700;">Use another Google account</button>`;
          }
        } catch (err) {
          if (statusEl) statusEl.innerHTML = `<span style="color:#dc2626;">Auth check error: ${err.message}</span>`;
        }
      });
    } catch (e) {
      if (statusEl) statusEl.innerHTML = `<span style="color:#dc2626;">Failed to load Google Auth SDK: ${e.message}</span>`;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWebAuth);
  } else {
    initWebAuth();
  }
})();

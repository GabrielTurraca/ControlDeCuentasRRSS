const state = {
  hasApiKey: false,
  ownAccount: null,
  accounts: [],
  posts: [],
  filter: 'pending',
  imageBase64: null,
  imageMimeType: null
};

const els = {
  ownIgLink: document.getElementById('ownIgLink'),
  ownFbLink: document.getElementById('ownFbLink'),
  apiStatusBadge: document.getElementById('apiStatusBadge'),
  accountsCount: document.getElementById('accountsCount'),
  accountsList: document.getElementById('accountsList'),
  addAccountForm: document.getElementById('addAccountForm'),
  postAccount: document.getElementById('postAccount'),
  postUrl: document.getElementById('postUrl'),
  postCaption: document.getElementById('postCaption'),
  analyzeForm: document.getElementById('analyzeForm'),
  btnAnalyze: document.getElementById('btnAnalyze'),
  analyzeStatus: document.getElementById('analyzeStatus'),
  dropzone: document.getElementById('dropzone'),
  screenshotInput: document.getElementById('screenshotInput'),
  btnPickImage: document.getElementById('btnPickImage'),
  dropzonePlaceholder: document.getElementById('dropzonePlaceholder'),
  imagePreviewBox: document.getElementById('imagePreviewBox'),
  imagePreview: document.getElementById('imagePreview'),
  btnClearImage: document.getElementById('btnClearImage'),
  postsList: document.getElementById('postsList'),
  countPending: document.getElementById('countPending'),
  countDone: document.getElementById('countDone'),
  countAll: document.getElementById('countAll'),
  settingsModal: document.getElementById('settingsModal'),
  btnOpenSettings: document.getElementById('btnOpenSettings'),
  btnCloseSettings: document.getElementById('btnCloseSettings'),
  apiKeyInput: document.getElementById('apiKeyInput'),
  btnSaveApiKey: document.getElementById('btnSaveApiKey'),
  apiKeyMsg: document.getElementById('apiKeyMsg'),
  tonePromptInput: document.getElementById('tonePromptInput'),
  btnSaveTone: document.getElementById('btnSaveTone'),
  toneMsg: document.getElementById('toneMsg'),
  btnPreviewPrensi: document.getElementById('btnPreviewPrensi'),
  btnSendPrensi: document.getElementById('btnSendPrensi'),
  prensiWebhookInput: document.getElementById('prensiWebhookInput'),
  prensiTokenInput: document.getElementById('prensiTokenInput'),
  apifyTokenInput: document.getElementById('apifyTokenInput'),
  dailyEnabledInput: document.getElementById('dailyEnabledInput'),
  btnSavePrensi: document.getElementById('btnSavePrensi'),
  prensiMsg: document.getElementById('prensiMsg'),
  previewModal: document.getElementById('previewModal'),
  btnClosePreview: document.getElementById('btnClosePreview'),
  previewText: document.getElementById('previewText'),
  toast: document.getElementById('toast')
};

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function fetchState() {
  const res = await fetch('/api/state');
  const data = await res.json();
  state.hasApiKey = data.hasApiKey;
  state.automation = data.automation;
  state.ownAccount = data.ownAccount;
  state.accounts = data.accounts;
  state.posts = data.posts;
  renderAll();
}

function renderAll() {
  if (state.ownAccount) {
    els.ownIgLink.href = state.ownAccount.instagram;
    els.ownFbLink.href = state.ownAccount.facebook;
    els.tonePromptInput.value = state.ownAccount.tonePrompt || '';
  }
  if (state.automation) {
    els.prensiWebhookInput.value = state.automation.webhookUrl || '';
    els.dailyEnabledInput.checked = Boolean(state.automation.dailyReportEnabled);
  }

  els.apiStatusBadge.textContent = state.hasApiKey ? 'Gemini Conectado' : 'Modo Demo (sin API Key)';
  els.apiStatusBadge.className = `status-pill ${state.hasApiKey ? 'live' : 'demo'}`;

  renderAccounts();
  renderPosts();
}

function renderAccounts() {
  els.accountsCount.textContent = state.accounts.length;
  els.accountsList.innerHTML = '';
  els.postAccount.innerHTML = '';

  state.accounts.forEach((acc) => {
    const li = document.createElement('li');
    li.className = 'account-item';
    li.innerHTML = `
      <div class="account-info">
        <strong>${escapeHtml(acc.handle)}</strong>
        <span>${escapeHtml(acc.name)} · ${escapeHtml(acc.category)}</span>
      </div>
      <div class="account-actions">
        <a class="btn btn-sm btn-secondary" href="${escapeHtml(acc.url)}" target="_blank" rel="noopener">Abrir</a>
        <button class="btn btn-sm btn-primary" type="button" data-select-acc="${escapeHtml(acc.id)}">Usar</button>
      </div>
    `;
    els.accountsList.appendChild(li);

    const opt = document.createElement('option');
    opt.value = acc.id;
    opt.textContent = `${acc.handle} (${acc.name})`;
    els.postAccount.appendChild(opt);
  });

  const otherOpt = document.createElement('option');
  otherOpt.value = '';
  otherOpt.textContent = 'Otra cuenta / organismo externo';
  els.postAccount.appendChild(otherOpt);
}

function renderPosts() {
  const pendingCount = state.posts.filter((p) => p.status === 'pending').length;
  const doneCount = state.posts.filter((p) => p.status === 'done').length;

  els.countPending.textContent = pendingCount;
  els.countDone.textContent = doneCount;
  els.countAll.textContent = state.posts.length;

  const filtered = state.posts.filter((p) => {
    if (state.filter === 'all') return true;
    return p.status === state.filter;
  });

  if (filtered.length === 0) {
    els.postsList.innerHTML =
      '<div class="empty-state">No hay publicaciones en esta vista. Pega el texto o una captura arriba para generar comentarios.</div>';
    return;
  }

  els.postsList.innerHTML = filtered
    .map((post) => {
      const dateStr = new Date(post.createdAt).toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });

      const optionsHtml = (post.options || [])
        .map((opt) => {
          const isSelected = post.selectedComment === opt.text;
          return `
            <div class="option-box ${isSelected ? 'selected' : ''}">
              <div>
                <div class="option-style">${escapeHtml(opt.style)}</div>
                <p class="option-text">${escapeHtml(opt.text)}</p>
              </div>
              <button
                type="button"
                class="btn btn-sm btn-secondary"
                data-copy-post="${escapeHtml(post.id)}"
                data-copy-text="${escapeHtml(opt.text)}"
              >
                Copiar comentario
              </button>
            </div>
          `;
        })
        .join('');

      return `
        <article class="post-card ${post.status}">
          <div class="post-top">
            <div class="post-meta">
              <strong>${escapeHtml(post.accountHandle || post.accountName)}</strong>
              <span class="badge ${post.relevant ? 'relevant' : 'offtopic'}">
                ${post.relevant ? 'Aplica a Educación' : 'Revisar relevancia'}
              </span>
              <span class="badge">${escapeHtml(post.topic)}</span>
              ${post.mode === 'demo' ? '<span class="badge">Demo</span>' : ''}
            </div>
            <span class="hint-inline">${escapeHtml(dateStr)}</span>
          </div>

          <p class="post-summary">${escapeHtml(post.summary || post.caption || 'Sin resumen')}</p>

          <div class="options-grid">${optionsHtml}</div>

          <div class="post-actions">
            <div>
              ${
                post.postUrl
                  ? `<a class="btn btn-sm btn-secondary" href="${escapeHtml(post.postUrl)}" target="_blank" rel="noopener">Abrir publicación</a>`
                  : ''
              }
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${
                post.status !== 'done'
                  ? `<button type="button" class="btn btn-sm btn-success" data-mark-done="${escapeHtml(post.id)}">Marcar Reaccionado y Comentado</button>`
                  : `<span class="badge relevant">✓ Completado</span>`
              }
              <button type="button" class="btn btn-sm btn-danger" data-delete-post="${escapeHtml(post.id)}">Eliminar</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function loadImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = () => {
    const result = reader.result;
    const base64 = result.split(',')[1];
    state.imageBase64 = base64;
    state.imageMimeType = file.type;
    els.imagePreview.src = result;
    els.dropzonePlaceholder.classList.add('hidden');
    els.imagePreviewBox.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}

function clearImage() {
  state.imageBase64 = null;
  state.imageMimeType = null;
  els.screenshotInput.value = '';
  els.imagePreview.src = '';
  els.imagePreviewBox.classList.add('hidden');
  els.dropzonePlaceholder.classList.remove('hidden');
}

// Event Listeners
els.accountsList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-select-acc]');
  if (!btn) return;
  els.postAccount.value = btn.dataset.selectAcc;
  els.postCaption.focus();
  showToast('Cuenta seleccionada en el analizador');
});

els.addAccountForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    handle: document.getElementById('accHandle').value,
    name: document.getElementById('accName').value,
    platform: document.getElementById('accPlatform').value,
    category: document.getElementById('accCategory').value,
    url: document.getElementById('accUrl').value
  };
  const res = await fetch('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    els.addAccountForm.reset();
    await fetchState();
    showToast('Cuenta agregada');
  }
});

els.btnPickImage.addEventListener('click', () => els.screenshotInput.click());
els.screenshotInput.addEventListener('change', (e) => loadImageFile(e.target.files[0]));
els.btnClearImage.addEventListener('click', clearImage);

document.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items || [];
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      loadImageFile(item.getAsFile());
      showToast('Captura pegada correctamente');
      break;
    }
  }
});

els.dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.dropzone.classList.add('dragover');
});
els.dropzone.addEventListener('dragleave', () => els.dropzone.classList.remove('dragover'));
els.dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  els.dropzone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) loadImageFile(e.dataTransfer.files[0]);
});

els.analyzeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.btnAnalyze.disabled = true;
  els.analyzeStatus.textContent = 'Analizando y redactando opciones...';

  try {
    const res = await fetch('/api/posts/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId: els.postAccount.value,
        postUrl: els.postUrl.value,
        caption: els.postCaption.value,
        imageBase64: state.imageBase64,
        imageMimeType: state.imageMimeType
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al analizar');

    els.postUrl.value = '';
    els.postCaption.value = '';
    clearImage();
    state.filter = 'pending';
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.filter === 'pending'));
    await fetchState();
    showToast('3 opciones listas para copiar');
  } catch (err) {
    showToast(err.message);
  } finally {
    els.btnAnalyze.disabled = false;
    els.analyzeStatus.textContent = '';
  }
});

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    state.filter = tab.dataset.filter;
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    renderPosts();
  });
});

els.postsList.addEventListener('click', async (e) => {
  const copyBtn = e.target.closest('[data-copy-post]');
  if (copyBtn) {
    const postId = copyBtn.dataset.copyPost;
    const text = copyBtn.dataset.copyText;
    await navigator.clipboard.writeText(text);
    await fetch(`/api/posts/${postId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedComment: text })
    });
    await fetchState();
    showToast('Comentario copiado al portapapeles');
    return;
  }

  const doneBtn = e.target.closest('[data-mark-done]');
  if (doneBtn) {
    const postId = doneBtn.dataset.markDone;
    await fetch(`/api/posts/${postId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'done' })
    });
    await fetchState();
    showToast('Marcado como reaccionado y comentado');
    return;
  }

  const delBtn = e.target.closest('[data-delete-post]');
  if (delBtn) {
    const postId = delBtn.dataset.deletePost;
    await fetch(`/api/posts/${postId}`, { method: 'DELETE' });
    await fetchState();
    showToast('Registro eliminado');
  }
});

els.btnOpenSettings.addEventListener('click', () => els.settingsModal.showModal());
els.btnCloseSettings.addEventListener('click', () => els.settingsModal.close());

els.btnSaveApiKey.addEventListener('click', async () => {
  const res = await fetch('/api/settings/apikey', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey: els.apiKeyInput.value })
  });
  if (res.ok) {
    els.apiKeyInput.value = '';
    els.apiKeyMsg.textContent = 'Guardada en .env';
    await fetchState();
  }
});

els.btnSaveTone.addEventListener('click', async () => {
  const res = await fetch('/api/settings/tone', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tonePrompt: els.tonePromptInput.value })
  });
  if (res.ok) {
    els.toneMsg.textContent = 'Directrices actualizadas';
    await fetchState();
  }
});

els.btnSavePrensi.addEventListener('click', async () => {
  const res = await fetch('/api/prensibot/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      webhookUrl: els.prensiWebhookInput.value,
      token: els.prensiTokenInput.value,
      apifyToken: els.apifyTokenInput.value,
      dailyReportEnabled: els.dailyEnabledInput.checked
    })
  });
  if (res.ok) {
    els.prensiTokenInput.value = '';
    els.apifyTokenInput.value = '';
    els.prensiMsg.textContent = 'Configuración guardada';
    await fetchState();
  }
});

els.btnPreviewPrensi.addEventListener('click', async () => {
  const res = await fetch('/api/prensibot/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dryRun: true })
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || 'Error generando vista previa');
  els.previewText.textContent = data.preview;
  els.previewModal.showModal();
});

els.btnClosePreview.addEventListener('click', () => els.previewModal.close());

els.btnSendPrensi.addEventListener('click', async () => {
  els.btnSendPrensi.disabled = true;
  try {
    const res = await fetch('/api/prensibot/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun: false })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error enviando a PrensiBot');
    showToast(`Enviado a PrensiBot (${data.chunksCount} mensaje/s)`);
  } catch (err) {
    showToast(err.message);
  } finally {
    els.btnSendPrensi.disabled = false;
  }
});

fetchState();

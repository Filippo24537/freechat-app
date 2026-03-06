const socket = io();

// ===== DOM =====
const $ = id => document.getElementById(id);

const el = {
  // Pages
  home: $('page-home'),
  chat: $('page-chat'),

  // Home
  inNick: $('in-nick'),
  inInterests: $('in-interests'),
  btnStart: $('btn-start'),
  homeOnline: $('home-online'),

  // Chat
  messages: $('messages'),
  msgInput: $('msg-input'),
  btnSend: $('btn-send'),
  btnSkip: $('btn-skip'),
  btnStop: $('btn-stop'),
  statusBar: $('status-bar'),
  statusTxt: $('status-txt'),
  typing: $('typing'),
  chatOnline: $('chat-online'),
  goHome: $('go-home'),

  // Overlay
  overlay: $('overlay'),
  ovInfo: $('ov-info'),
  btnCancel: $('btn-cancel'),
};

// ===== STATO =====
let connected = false;
let typingTimer = null;
let isTyping = false;

// ===== EVENTS: HOME =====
el.btnStart.onclick = () => findPartner();

el.inNick.addEventListener('keydown', e => {
  if (e.key === 'Enter') findPartner();
});

el.inInterests.addEventListener('keydown', e => {
  if (e.key === 'Enter') findPartner();
});

// ===== EVENTS: CHAT =====
el.btnSend.onclick = sendMessage;
el.btnSkip.onclick = skip;
el.btnStop.onclick = quit;
el.btnCancel.onclick = cancelSearch;
el.goHome.onclick = quit;

el.msgInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

el.msgInput.addEventListener('input', () => {
  autoResize();
  handleTyping();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && connected) skip();
});

// ===== SOCKET EVENTS =====

socket.on('online-count', d => {
  el.homeOnline.textContent = d.count;
  el.chatOnline.textContent = d.count;
});

socket.on('waiting', d => {
  showOverlay();
  el.ovInfo.textContent = `In coda: posizione ${d.position}`;
});

socket.on('partner-found', d => {
  hideOverlay();
  connected = true;

  enableInput(true);
  setStatus('Connesso', 'connected');

  let text = '🔗 Connesso con uno sconosciuto!';
  if (d.partnerNickname) text += ` (${d.partnerNickname})`;
  sysMsg(text, 'ok');

  if (d.commonInterests?.length) {
    sysMsg(`🏷️ Interessi comuni: ${d.commonInterests.join(', ')}`, 'ok');
  }

  sysMsg('Dì qualcosa! Premi ESC per passare al prossimo.', '');
  beep(700, 200);
  el.msgInput.focus();
});

socket.on('receive-message', d => {
  addBubble(d.message, 'stranger', d.nickname);
  beep(500, 100);
});

socket.on('partner-typing', () => el.typing.classList.remove('hidden'));
socket.on('partner-stop-typing', () => el.typing.classList.add('hidden'));

socket.on('partner-disconnected', () => {
  connected = false;
  enableInput(false);
  el.typing.classList.add('hidden');
  sysMsg('❌ Lo sconosciuto si è disconnesso.', 'err');
  setStatus('Disconnesso', 'disconnected');
  beep(300, 300);
});

// ===== FUNZIONI PRINCIPALI =====

function findPartner() {
  const nickname = el.inNick.value.trim() || null;
  const interests = el.inInterests.value
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

  // Passa alla pagina chat
  el.home.classList.remove('active');
  el.chat.classList.add('active');

  // Reset
  el.messages.innerHTML = '';
  el.msgInput.value = '';
  enableInput(false);
  setStatus('Ricerca...', 'waiting');
  sysMsg('🔍 Ricerca di uno sconosciuto...', '');
  showOverlay();

  socket.emit('find-partner', { nickname, interests });
}

function sendMessage() {
  const text = el.msgInput.value.trim();
  if (!text || !connected) return;

  socket.emit('send-message', { message: text });
  addBubble(text, 'you');

  el.msgInput.value = '';
  autoResize();
  el.msgInput.focus();

  // Stop typing
  if (isTyping) {
    isTyping = false;
    socket.emit('stop-typing');
  }
}

function skip() {
  if (connected) socket.emit('skip');

  connected = false;
  enableInput(false);
  el.typing.classList.add('hidden');

  sysMsg('⏭️ Hai skippato. Ricerca...', '');
  setStatus('Ricerca...', 'waiting');
  showOverlay();

  const nickname = el.inNick.value.trim() || null;
  const interests = el.inInterests.value
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

  socket.emit('find-partner', { nickname, interests });
}

function quit() {
  socket.emit('stop-chat');
  connected = false;
  enableInput(false);
  el.typing.classList.add('hidden');
  hideOverlay();

  el.chat.classList.remove('active');
  el.home.classList.add('active');
}

function cancelSearch() {
  socket.emit('stop-chat');
  hideOverlay();
  quit();
}

// ===== UI HELPERS =====

function addBubble(text, who, nick) {
  const div = document.createElement('div');
  div.className = `msg ${who}`;

  let html = '';
  if (who === 'stranger' && nick) html += `<div class="nick">${esc(nick)}</div>`;
  html += `<div>${esc(text)}</div>`;
  html += `<div class="time">${timeNow()}</div>`;

  div.innerHTML = html;
  el.messages.appendChild(div);
  scrollDown();
}

function sysMsg(text, type) {
  const div = document.createElement('div');
  div.className = `msg sys ${type}`;
  div.textContent = text;
  el.messages.appendChild(div);
  scrollDown();
}

function setStatus(text, type) {
  el.statusTxt.textContent = text;
  el.statusBar.className = `status ${type}`;
}

function enableInput(on) {
  el.msgInput.disabled = !on;
  el.btnSend.disabled = !on;
  el.btnSkip.disabled = !on;
}

function showOverlay() { el.overlay.classList.remove('hidden'); }
function hideOverlay() { el.overlay.classList.add('hidden'); }
function scrollDown() { el.messages.scrollTop = el.messages.scrollHeight; }

function autoResize() {
  const t = el.msgInput;
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 100) + 'px';
}

function handleTyping() {
  if (!connected) return;
  if (!isTyping) {
    isTyping = true;
    socket.emit('typing');
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    isTyping = false;
    socket.emit('stop-typing');
  }, 1200);
}

function esc(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

function timeNow() {
  const n = new Date();
  return `${String(n.getHours()).padStart(2,'0')}:${String(n.getMinutes()).padStart(2,'0')}`;
}

function beep(freq, dur) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.value = 0.08;
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur / 1000);
    osc.start();
    osc.stop(ctx.currentTime + dur / 1000);
  } catch(e) {}
}
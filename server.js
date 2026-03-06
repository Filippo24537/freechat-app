const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// ========== STATO GLOBALE ==========
const waitingQueue = [];
const activeChats = new Map();
const users = new Map();

let userCounter = 0;

io.on('connection', (socket) => {
  userCounter++;
  const userId = userCounter;

  users.set(socket.id, {
    id: userId,
    nickname: null,
    interests: []
  });

  console.log(`✅ Connesso: Utente #${userId}`);
  broadcastOnlineCount();

  // ========== CERCA PARTNER ==========
  socket.on('find-partner', (data) => {
    const user = users.get(socket.id);
    if (!user) return;

    user.nickname = data?.nickname || null;
    user.interests = (data?.interests || []).map(i => i.toLowerCase().trim()).filter(i => i);

    // Rimuovi da coda se già presente
    removeFromQueue(socket.id);

    // Disconnetti partner precedente
    disconnectFromPartner(socket.id);

    // Cerca match per interessi comuni
    let bestMatch = -1;
    let bestScore = 0;

    for (let i = 0; i < waitingQueue.length; i++) {
      const wId = waitingQueue[i];
      if (wId === socket.id) continue;

      const w = users.get(wId);
      if (!w) continue;

      // Calcola interessi comuni
      const common = user.interests.filter(int => w.interests.includes(int));

      if (common.length > bestScore) {
        bestScore = common.length;
        bestMatch = i;
      }
    }

    // Se nessun match per interessi, prendi il primo
    if (bestMatch === -1 && waitingQueue.length > 0) {
      // Trova il primo che non sia se stesso
      bestMatch = waitingQueue.findIndex(wId => wId !== socket.id);
    }

    if (bestMatch !== -1) {
      const partnerId = waitingQueue.splice(bestMatch, 1)[0];
      const partnerUser = users.get(partnerId);

      if (!partnerUser) return;

      // Crea coppia
      activeChats.set(socket.id, partnerId);
      activeChats.set(partnerId, socket.id);

      // Interessi comuni
      const commonInterests = user.interests.filter(i =>
        partnerUser.interests.includes(i)
      );

      // Notifica entrambi
      socket.emit('partner-found', {
        partnerNickname: partnerUser.nickname,
        commonInterests
      });

      io.to(partnerId).emit('partner-found', {
        partnerNickname: user.nickname,
        commonInterests
      });

      console.log(`🔗 Match: #${user.id} <-> #${partnerUser.id}`);
    } else {
      waitingQueue.push(socket.id);
      socket.emit('waiting', { position: waitingQueue.length });
      console.log(`⏳ In coda: #${user.id} (${waitingQueue.length} in attesa)`);
    }
  });

  // ========== MESSAGGIO ==========
  socket.on('send-message', (data) => {
    if (!data?.message || typeof data.message !== 'string') return;

    const msg = data.message.substring(0, 5000); // Limite lunghezza
    const partnerId = activeChats.get(socket.id);
    const user = users.get(socket.id);

    if (partnerId && user) {
      io.to(partnerId).emit('receive-message', {
        message: msg,
        nickname: user.nickname,
        timestamp: Date.now()
      });
    }
  });

  // ========== TYPING ==========
  socket.on('typing', () => {
    const partnerId = activeChats.get(socket.id);
    if (partnerId) {
      io.to(partnerId).emit('partner-typing');
    }
  });

  socket.on('stop-typing', () => {
    const partnerId = activeChats.get(socket.id);
    if (partnerId) {
      io.to(partnerId).emit('partner-stop-typing');
    }
  });

  // ========== SKIP ==========
  socket.on('skip', () => {
    disconnectFromPartner(socket.id);
  });

  // ========== STOP ==========
  socket.on('stop-chat', () => {
    disconnectFromPartner(socket.id);
    removeFromQueue(socket.id);
  });

  // ========== DISCONNESSIONE ==========
  socket.on('disconnect', () => {
    const user = users.get(socket.id);
    console.log(`❌ Disconnesso: Utente #${user?.id}`);

    disconnectFromPartner(socket.id);
    removeFromQueue(socket.id);
    users.delete(socket.id);
    broadcastOnlineCount();
  });
});

// ========== UTILITY ==========

function removeFromQueue(socketId) {
  const idx = waitingQueue.indexOf(socketId);
  if (idx !== -1) waitingQueue.splice(idx, 1);
}

function disconnectFromPartner(socketId) {
  const partnerId = activeChats.get(socketId);
  if (partnerId) {
    io.to(partnerId).emit('partner-disconnected');
    activeChats.delete(partnerId);
  }
  activeChats.delete(socketId);
}

function broadcastOnlineCount() {
  io.emit('online-count', { count: users.size });
}

// Aggiorna conteggio ogni 5s
setInterval(broadcastOnlineCount, 5000);

// ========== AVVIO ==========
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`
  ══════════════════════════════════
    🟢 FreeChat attivo
    📍 http://localhost:${PORT}
  ══════════════════════════════════
  `);
});
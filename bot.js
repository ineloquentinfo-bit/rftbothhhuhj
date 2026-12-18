const fs = require('fs');
const path = require('path');
const http = require('http');
const mineflayer = require('mineflayer');

const CONFIG = {
  host: process.env.MC_HOST || 'play.faltumc.in',
  port: Number(process.env.MC_PORT || 25565),
  username: 'KaytwW_S',
  owner: 'KaytwW',
  version: process.env.MC_VERSION || '1.21.11',
  reconnectDelayMs: 5000,
  webPort: Number(process.env.PORT || 3000)
};

const MAX_LOGS = 300;
const logs = [];
const sseClients = new Set();

let currentBot = null;
let jumpInterval = null;
let serverCmdTimeout = null;
let reconnectTimeout = null;
let isSitting = false;
let isJumping = false;
let joinSequenceStarted = false;
let isReconnecting = false;
let botStatus = 'Starting';

function getState() {
  return {
    status: botStatus,
    jumping: isJumping,
    sitting: isSitting,
    host: CONFIG.host,
    port: CONFIG.port,
    version: CONFIG.version || 'auto',
    owner: CONFIG.owner
  };
}

function broadcast(eventName, payload) {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch (_) {
      sseClients.delete(res);
    }
  }
}

function logMsg(text) {
  const now = new Date().toLocaleTimeString('en-GB', { hour12: false });
  const entry = { time: now, text: String(text) };
  logs.push(entry);
  if (logs.length > MAX_LOGS) logs.shift();
  console.log(`[${entry.time}] ${entry.text}`);
  broadcast('log', entry);
}

function setBotStatus(status) {
  botStatus = status;
  broadcast('state', getState());
}

function stopJumping(bot) {
  isJumping = false;
  if (jumpInterval) {
    clearInterval(jumpInterval);
    jumpInterval = null;
  }
  const targetBot = bot || currentBot;
  if (targetBot && targetBot.entity) {
    try {
      targetBot.setControlState('jump', false);
    } catch (_) {}
  }
  broadcast('state', getState());
}

function startJumping(bot) {
  if (jumpInterval) return;
  isJumping = true;
  broadcast('state', getState());

  jumpInterval = setInterval(() => {
    if (!bot || !bot.entity || isSitting) return;
    try {
      bot.setControlState('jump', true);
      setTimeout(() => {
        if (bot && bot.entity) {
          try {
            bot.setControlState('jump', false);
          } catch (_) {}
        }
      }, 350);
    } catch (_) {}
  }, 1200);
}

function setSit(bot, state) {
  isSitting = state;
  if (state) {
    stopJumping(bot);
  }
  if (bot && bot.entity) {
    try {
      bot.setControlState('sneak', state);
    } catch (_) {}
  }
  broadcast('state', getState());
}

function cleanupTimersAndState(bot) {
  stopJumping(bot);
  if (serverCmdTimeout) {
    clearTimeout(serverCmdTimeout);
    serverCmdTimeout = null;
  }
  isSitting = false;
  joinSequenceStarted = false;
  broadcast('state', getState());
}

function scheduleReconnect(reason) {
  if (isReconnecting) return;
  isReconnecting = true;
  setBotStatus(`Reconnecting (${CONFIG.reconnectDelayMs / 1000}s)`);

  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }

  logMsg(
    `[${CONFIG.username}] Disconnect/Issue (${reason}). ${
      CONFIG.reconnectDelayMs / 1000
    }s baad reconnect karega...`
  );

  reconnectTimeout = setTimeout(() => {
    isReconnecting = false;
    createBot();
  }, CONFIG.reconnectDelayMs);
}

function createBot() {
  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }

  cleanupTimersAndState(currentBot);
  setBotStatus('Connecting');

  const resolvedVersion =
    !CONFIG.version || CONFIG.version === 'false' || CONFIG.version === 'auto'
      ? false
      : CONFIG.version;

  logMsg(
    `[${CONFIG.username}] ${CONFIG.host}:${CONFIG.port} (version: ${
      resolvedVersion || 'auto'
    }) se connect kar raha hai...`
  );

  let bot;
  try {
    bot = mineflayer.createBot({
      host: CONFIG.host,
      port: CONFIG.port,
      username: CONFIG.username,
      version: resolvedVersion
    });
  } catch (err) {
    logMsg(`[${CONFIG.username}] createBot crash: ${err.message || err}`);
    scheduleReconnect('createBot error');
    return;
  }

  currentBot = bot;

  function triggerRegisterAndSurvival() {
    if (joinSequenceStarted) return;
    joinSequenceStarted = true;
    isReconnecting = false;

    try {
      bot.chat('/login mayurbro');
      logMsg('Sent: /rlogimr mayurbro');
    } catch (err) {
      logMsg(`Register error: ${err.message || err}`);
    }

    if (serverCmdTimeout) clearTimeout(serverCmdTimeout);
    serverCmdTimeout = setTimeout(() => {
      try {
        bot.chat('/server survival');
        logMsg('Sent: /server survival');
      } catch (err) {
        logMsg(`Survival command error: ${err.message || err}`);
      }
    }, 3000);
  }

  bot.on('login', () => {
    logMsg(`[${CONFIG.username}] Server par login ho gaya...`);
    triggerRegisterAndSurvival();
  });

  bot.on('spawn', () => {
    setBotStatus('Online');
    logMsg(`[${CONFIG.username}] Server par spawn ho gaya hai!`);
    triggerRegisterAndSurvival();
  });

  bot.on('chat', (username, message) => {
    if (!username || username === bot.username) return;
    logMsg(`[Chat] <${username}> ${message}`);

    if (username !== CONFIG.owner) return;

    const cleanMsg = String(message).trim();

    if (cleanMsg === 'XHFIF') {
      bot.chat('XHFIFI command ok');
      return;
    }

    if (cleanMsg.startsWith('XHFIFI ')) {
      const cmdPart = cleanMsg.slice('XHFIFI '.length).trim();
      if (cmdPart) {
        bot.chat(cmdPart);
      }
      return;
    }

    if (cleanMsg === 'XHFIF jumpon') {
      startJumping(bot);
      bot.chat('Jump ON');
      return;
    }

    if (cleanMsg === 'XHFIF jumpoff') {
      stopJumping(bot);
      bot.chat('Jump OFF');
      return;
    }

    if (cleanMsg === 'XHFIF sit') {
      setSit(bot, true);
      bot.chat('Sitting');
      return;
    }

    if (cleanMsg === 'XHFIF sitoff') {
      setSit(bot, false);
      bot.chat('Standing up');
      return;
    }
  });

  bot.on('kicked', (reason) => {
    logMsg(`[${CONFIG.username}] Kick ho gaya: ${JSON.stringify(reason)}`);
  });

  bot.on('error', (err) => {
    logMsg(`[${CONFIG.username}] Error: ${err.message || err}`);
  });

  bot.on('end', (reason) => {
    cleanupTimersAndState(bot);
    if (currentBot === bot) {
      currentBot = null;
    }
    scheduleReconnect(reason || 'connection ended');
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    const htmlPath = path.join(__dirname, 'public', 'index.html');
    fs.readFile(htmlPath, (err, content) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('public/index.html load nahi ho paaya');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(content);
    });
    return;
  }

  if (req.method === 'GET' && req.url === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });
    sseClients.add(res);
    res.write(`event: init\ndata: ${JSON.stringify({ state: getState(), logs })}\n\n`);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  if (req.method === 'POST' && req.url === '/api/action') {
    try {
      const body = await readJsonBody(req);
      const { action } = body;

      if (action === 'jump_on') {
        startJumping(currentBot);
        logMsg('Panel se Jump ON kiya gaya.');
      } else if (action === 'jump_off') {
        stopJumping(currentBot);
        logMsg('Panel se Jump OFF kiya gaya.');
      } else if (action === 'sit_on') {
        setSit(currentBot, true);
        logMsg('Panel se Sit ON kiya gaya.');
      } else if (action === 'sit_off') {
        setSit(currentBot, false);
        logMsg('Panel se Sit OFF kiya gaya.');
      } else if (action === 'reconnect') {
        logMsg('Panel se Force Reconnect trigger kiya gaya.');
        if (currentBot) {
          try { currentBot.end(); } catch (_) {}
        } else {
          createBot();
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } catch (_) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false }));
    }
    return;
  }

  if (req.method === 'POST' && req.url === '/api/chat') {
    try {
      const body = await readJsonBody(req);
      const msg = String(body.message || '').trim();
      if (msg && currentBot && currentBot.entity) {
        currentBot.chat(msg);
        logMsg(`[Panel -> MC] ${msg}`);
      } else {
        logMsg('Chat nahi bhej paaya: bot abhi online/spawn nahi hai.');
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } catch (_) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not Found');
});

server.listen(CONFIG.webPort, () => {
  logMsg(`Web Console chal raha hai: http://localhost:${CONFIG.webPort}`);
  createBot();
});

const path = require('path');
const express = require('express');

const { PORT, HOST, FRONTEND_DIR } = require('./config');
const { localOnly, isLocalHost } = require('./middleware/localOnly');
const errorHandler = require('./middleware/errorHandler');
const routes = require('./routes');
const { startWhatsAppConnection } = require('./services/whatsapp/connection');
const { stopOllama } = require('./services/ai/aiEngine');
require('./services/whatsapp/aiReplies');

const app = express();
const page = (name) => (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'pages', name));

app.use('/api', localOnly);
app.use(express.json());

app.use('/assets', express.static(path.join(FRONTEND_DIR, 'assets')));
app.get('/', page('index.html'));
app.get('/app', page('app.html'));
app.get('/favicon.ico', (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'assets', 'icons', 'favicon.ico')));

app.use(routes);
app.use(errorHandler);

process.on('exit', stopOllama);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => process.exit(0));
}

app.listen(PORT, HOST, () => {
  console.log(`\n🚀 WhatsApp Chatwise running at: http://localhost:${PORT}`);
  if (!isLocalHost()) {
    console.log(`⚠️ Listening on ${HOST}: anyone on your network can control this dashboard. It has no password.`);
  }
  startWhatsAppConnection();
});

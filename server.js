const WebSocket = require('ws');
const PORT = process.env.PORT || 3000;
const wss = new WebSocket.Server({ port: PORT });
const rooms = new Map();

function send(ws, data) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}
function playerList(room) {
  return room.players.map(ws => ({ id: ws.playerId, host: ws === room.host, ready: !!ws.ready }));
}
function roomState(room) {
  const data = { type: 'ROOM_STATE', code: room.code, settings: room.settings, players: playerList(room) };
  room.players.forEach(ws => send(ws, data));
}
function leaveRoom(ws, notify = true) {
  const code = ws.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  ws.roomCode = null;
  if (!room) return;
  room.players = room.players.filter(p => p !== ws);
  if (notify) room.players.forEach(p => send(p, { type: 'PLAYER_LEFT', name: ws.playerId || '플레이어', players: playerList(room) }));
  if (room.players.length === 0) rooms.delete(code);
  else if (room.host === ws) {
    room.players.forEach(p => send(p, { type: 'ROOM_CLOSED', message: '방장이 방을 나갔습니다.' }));
    rooms.delete(code);
  } else roomState(room);
}
function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do { code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); }
  while (rooms.has(code));
  return code;
}

wss.on('connection', ws => {
  ws.roomCode = null;
  ws.playerId = '';
  ws.ready = false;

  ws.on('message', raw => {
    let data;
    try { data = JSON.parse(raw.toString()); } catch { return; }

    if (data.type === 'CREATE_ROOM') {
      if (ws.roomCode) leaveRoom(ws, false);
      const code = makeCode();
      ws.playerId = String(data.name || 'PLAYER').slice(0, 14);
      ws.ready = false;
      const room = { code, host: ws, players: [ws], settings: data.settings || {} };
      rooms.set(code, room);
      ws.roomCode = code;
      send(ws, { type: 'ROOM_CREATED', code, role: 'host', settings: room.settings, players: playerList(room) });
      return;
    }

    if (data.type === 'JOIN_ROOM') {
      const code = String(data.code || '').toUpperCase();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: 'ERROR', message: '해당 방 코드를 찾을 수 없습니다.' });
      if (room.players.length >= 2) return send(ws, { type: 'ERROR', message: '방이 가득 찼습니다.' });
      if (ws.roomCode) leaveRoom(ws, false);
      ws.playerId = String(data.name || 'PLAYER 2').slice(0, 14);
      ws.ready = false;
      ws.roomCode = code;
      room.players.push(ws);
      send(ws, { type: 'JOIN_SUCCESS', code, role: 'guest', settings: room.settings, players: playerList(room) });
      room.players.filter(p => p !== ws).forEach(p => send(p, { type: 'PLAYER_JOINED', players: playerList(room) }));
      roomState(room);
      return;
    }

    const room = ws.roomCode && rooms.get(ws.roomCode);
    if (!room || !room.players.includes(ws)) return;

    if (data.type === 'SET_READY') {
      ws.ready = !!data.ready;
      roomState(room);
      return;
    }

    if (data.type === 'START_GAME') {
      if (ws !== room.host) return send(ws, { type: 'ERROR', message: '방장만 게임을 시작할 수 있습니다.' });
      if (room.players.length !== 2 || !room.players.every(p => p.ready))
        return send(ws, { type: 'ERROR', message: '두 플레이어가 모두 준비해야 시작할 수 있습니다.' });
      room.started = true;
      room.players.forEach(p => send(p, { type: 'START_GAME', settings: room.settings }));
      return;
    }

    if (data.type === 'LEAVE_ROOM') {
      leaveRoom(ws, true);
      return;
    }

    if (data.type === 'GAME_ACTION') {
      room.players.forEach(p => { if (p !== ws) send(p, data); });
    }
  });

  ws.on('close', () => leaveRoom(ws, true));
  ws.on('error', () => leaveRoom(ws, true));
});

console.log(`Last Fight lobby server listening on port ${PORT}`);

const WebSocket = require('ws');
const PORT = process.env.PORT || 3000;
const wss = new WebSocket.Server({ port: PORT });

const rooms = {};

wss.on('connection', (ws) => {
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      if (data.type === 'CREATE_ROOM') {
        const code = Math.random().toString(36).substring(2, 6).toUpperCase();
        rooms[code] = { host: ws, players: [ws], settings: data.settings };
        ws.roomCode = code;
        ws.send(JSON.stringify({ type: 'ROOM_CREATED', code, settings: data.settings }));
      }
      else if (data.type === 'JOIN_ROOM') {
        const room = rooms[data.code];
        if (room) {
          room.players.push(ws);
          ws.roomCode = data.code;
          ws.send(JSON.stringify({ type: 'JOIN_SUCCESS', code: data.code, settings: room.settings }));
          room.players.forEach(p => {
            if (p !== ws) p.send(JSON.stringify({ type: 'PLAYER_JOINED', name: data.name }));
          });
        } else {
          ws.send(JSON.stringify({ type: 'ERROR', message: '존재하지 않는 방 코드입니다.' }));
        }
      }
      else if (data.type === 'GAME_ACTION') {
        const room = rooms[ws.roomCode];
        if (room) {
          room.players.forEach(p => {
            if (p !== ws) p.send(JSON.stringify(data));
          });
        }
      }
    } catch (e) {
      console.error(e);
    }
  });

  ws.on('close', () => {
    if (ws.roomCode && rooms[ws.roomCode]) {
      const room = rooms[ws.roomCode];
      room.players = room.players.filter(p => p !== ws);
      if (room.players.length === 0) {
        delete rooms[ws.roomCode];
      }
    }
  });
});

console.log(`Last Fight WebSocket Server running on port ${PORT}`);

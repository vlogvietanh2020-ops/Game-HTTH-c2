'use strict';
// Cập nhật thời gian thực bằng Server-Sent Events (SSE).
const { rankPlayers } = require('./rooms');

class Hub {
  constructor(rooms) {
    this.rooms = rooms;
    this.channels = new Map(); // code -> Set<client>
    this.queue = new Map();    // code -> { running, again }
    this.heartbeat = setInterval(() => this.each((c) => c.res.write(': ping\n\n')), 15000);
    this.heartbeat.unref();
  }

  each(fn) { for (const set of this.channels.values()) for (const c of set) fn(c); }

  render(data, client, board) {
    return client.host
      ? { ...this.rooms.hostView(data), joinUrl: client.joinUrl }
      : this.rooms.playerView(data, client.playerId, board);
  }

  write(client, view) { client.res.write(`event: state\ndata: ${JSON.stringify(view)}\n\n`); }

  async subscribe(req, res, code, info, headers) {
    res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    const client = { res, ...info };
    if (!this.channels.has(code)) this.channels.set(code, new Set());
    this.channels.get(code).add(client);
    res.on('close', () => {
      const set = this.channels.get(code);
      set?.delete(client);
      if (set && !set.size) this.channels.delete(code);
    });
    this.publish(code);
  }

  // Gộp nhiều thay đổi dồn dập (40 học sinh gửi cùng lúc) thành ít lần đọc CSDL.
  publish(code) {
    const state = this.queue.get(code);
    if (state) { state.again = true; return; }
    const entry = { again: false };
    this.queue.set(code, entry);
    setTimeout(async () => {
      try {
        do {
          entry.again = false;
          const set = this.channels.get(code);
          if (!set?.size) break;
          const data = await this.rooms.load(code);
          const board = rankPlayers(data.players, data.answers, this.rooms.revealedIdx(data));
          for (const c of set) this.write(c, this.render(data, c, board.map((r) => ({ ...r }))));
        } while (entry.again);
      } catch (e) {
        if (e.status !== 404) console.error('Lỗi phát trạng thái:', e.message);
      } finally {
        this.queue.delete(code);
      }
    }, 80);
  }

  close(code) { for (const c of this.channels.get(code) || []) c.res.end(); this.channels.delete(code); }
  closeAll() { for (const code of [...this.channels.keys()]) this.close(code); }
  stop() { clearInterval(this.heartbeat); this.closeAll(); }
}

module.exports = { Hub };

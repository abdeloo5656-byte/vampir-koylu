import { createServer } from "http";
import next from "next";
import { Server } from "socket.io";
import { randomUUID, randomInt } from "crypto";

type Role = "vampire" | "villager";
interface Player { id: string; token: string; name: string; sid: string | null; role?: Role; alive: boolean }
interface Room {
  code: string; hostToken: string; players: Player[];
  phase: "lobby" | "discussion" | "voting" | "ended";
  vampireCount: number; votes: Map<string, string>; deadline: number; timer?: NodeJS.Timeout;
  round: number; elimN: number; elim?: { id: number; name: string; role: Role };
  notice?: string; winner?: Role; chat: { name: string; text: string }[]; touched: number;
}

const dev = process.env.NODE_ENV !== "production";
const app = next({ dev });
const handle = app.getRequestHandler();
const rooms = new Map<string, Room>();
const VOTE_SECONDS = 60;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCode() {
  let c = "";
  do { c = Array.from({ length: 5 }, () => ALPHA[randomInt(ALPHA.length)]).join(""); } while (rooms.has(c));
  return c;
}
function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function view(r: Room, p: Player) {
  const host = p.token === r.hostToken;
  return {
    code: r.code, phase: r.phase, round: r.round, vampireCount: r.vampireCount,
    msLeft: r.phase === "voting" ? Math.max(0, r.deadline - Date.now()) : 0,
    notice: r.notice, winner: r.winner, elim: r.elim, chat: r.chat,
    me: { id: p.id, name: p.name, host, role: p.role, alive: p.alive, voted: r.votes.get(p.id) || null },
    players: r.players.map((q) => ({
      id: q.id, name: q.name, alive: q.alive, connected: !!q.sid, host: q.token === r.hostToken,
      voted: r.votes.has(q.id),
      role: host || r.phase === "ended" || (r.phase !== "lobby" && !q.alive) ||
        (p.role === "vampire" && q.role === "vampire") ? q.role : undefined,
    })),
  };
}
let io: Server;
function push(r: Room) {
  r.touched = Date.now();
  for (const p of r.players) if (p.sid) io.to(p.sid).emit("state", view(r, p));
}
function winnerOf(r: Room): Role | undefined {
  const v = r.players.filter((p) => p.alive && p.role === "vampire").length;
  const k = r.players.filter((p) => p.alive && p.role === "villager").length;
  if (v === 0) return "villager";
  if (v >= k) return "vampire";
}
function startGame(r: Room): string | null {
  if (r.timer) clearTimeout(r.timer);
  const n = r.players.length;
  if (n < 3) return "En az 3 oyuncu gerekli";
  if (r.vampireCount * 2 + 1 > n) return "Bu oyuncu sayısı için çok fazla vampir";
  r.players.forEach((p) => { p.role = "villager"; p.alive = true; });
  shuffle([...r.players]).slice(0, r.vampireCount).forEach((p) => (p.role = "vampire"));
  Object.assign(r, { phase: "discussion", votes: new Map(), elim: undefined, winner: undefined, notice: undefined, chat: [] });
  r.round++;
  return null;
}
function finishVote(r: Room) {
  if (r.phase !== "voting") return;
  if (r.timer) clearTimeout(r.timer);
  const tally = new Map<string, number>();
  r.votes.forEach((t) => tally.set(t, (tally.get(t) || 0) + 1));
  const max = Math.max(0, ...tally.values());
  const top = [...tally.entries()].filter(([, c]) => c === max).map(([id]) => id);
  r.votes = new Map();
  r.phase = "discussion";
  if (max === 0) { r.notice = "Kimse oy kullanmadı. Yeniden oylama yapılabilir."; return push(r); }
  if (top.length > 1) { r.notice = "Oylar eşit çıktı! Yeniden oylama yapılabilir."; return push(r); }
  const dead = r.players.find((p) => p.id === top[0])!;
  dead.alive = false;
  r.elim = { id: ++r.elimN, name: dead.name, role: dead.role! };
  r.notice = undefined;
  const w = winnerOf(r);
  if (w) { r.winner = w; r.phase = "ended"; }
  push(r);
}
function checkAllVoted(r: Room) {
  if (r.phase === "voting" && r.players.filter((p) => p.alive).every((p) => r.votes.has(p.id))) finishVote(r);
}
function resetToLobby(r: Room) {
  if (r.timer) clearTimeout(r.timer);
  r.players.forEach((p) => { p.role = undefined; p.alive = true; });
  Object.assign(r, { phase: "lobby", votes: new Map(), elim: undefined, winner: undefined, notice: undefined, chat: [] });
}

app.prepare().then(() => {
  const server = createServer((req, res) => handle(req, res));
  io = new Server(server);

  io.on("connection", (socket) => {
    const ctx = () => {
      const r = rooms.get(socket.data.code);
      const p = r?.players.find((x) => x.token === socket.data.token);
      return r && p ? { r, p } : null;
    };
    const hostCtx = () => { const c = ctx(); return c && c.p.token === c.r.hostToken ? c : null; };
    const attach = (r: Room, p: Player) => {
      p.sid = socket.id; socket.data = { code: r.code, token: p.token }; socket.join(r.code);
    };
    const mk = (name: string): Player => ({ id: randomUUID().slice(0, 8), token: randomUUID(), name, sid: null, alive: true });
    const cleanName = (n: any) => String(n || "").trim().slice(0, 16);

    socket.on("create", ({ name }, cb) => {
      name = cleanName(name); if (!name) return cb({ error: "İsim gerekli" });
      const p = mk(name);
      const r: Room = { code: newCode(), hostToken: p.token, players: [p], phase: "lobby", vampireCount: 1,
        votes: new Map(), deadline: 0, round: 0, elimN: 0, chat: [], touched: Date.now() };
      rooms.set(r.code, r); attach(r, p); cb({ code: r.code, token: p.token }); push(r);
    });

    socket.on("join", ({ code, name, token }, cb) => {
      const r = rooms.get(String(code || "").toUpperCase());
      if (!r) return cb({ error: "Oda bulunamadı" });
      let p = token ? r.players.find((x) => x.token === token) : undefined;
      if (!p) {
        name = cleanName(name);
        if (!name) return cb({ error: "İsim gerekli" });
        if (r.phase !== "lobby") return cb({ error: "Oyun başlamış, katılamazsın" });
        if (r.players.length >= 15) return cb({ error: "Oda dolu (en fazla 15)" });
        if (r.players.some((x) => x.name.toLowerCase() === name.toLowerCase())) return cb({ error: "Bu isim alınmış" });
        p = mk(name); r.players.push(p);
      }
      attach(r, p); cb({ code: r.code, token: p.token }); push(r);
    });

    socket.on("leave", (_d, cb) => {
      const c = ctx(); if (!c) return cb?.({});
      const { r, p } = c;
      r.players = r.players.filter((x) => x !== p); socket.leave(r.code); socket.data = {};
      if (!r.players.length) { if (r.timer) clearTimeout(r.timer); rooms.delete(r.code); }
      else {
        if (p.token === r.hostToken) r.hostToken = (r.players.find((x) => x.sid) || r.players[0]).token;
        if (r.phase === "discussion" || r.phase === "voting") { const w = winnerOf(r); if (w) { r.winner = w; r.phase = "ended"; } }
        checkAllVoted(r); push(r);
      }
      cb?.({});
    });

    socket.on("disconnect", () => {
      const c = ctx(); if (!c) return;
      if (c.p.sid === socket.id) c.p.sid = null;
      push(c.r);
    });

    socket.on("chat", ({ text }) => {
      const c = ctx(); if (!c) return;
      const { r, p } = c;
      if (!p.alive || (r.phase !== "discussion" && r.phase !== "voting")) return;
      text = String(text || "").trim().slice(0, 200); if (!text) return;
      r.chat = [...r.chat.slice(-49), { name: p.name, text }]; push(r);
    });

    socket.on("vote", ({ targetId }, cb) => {
      const c = ctx(); if (!c) return;
      const { r, p } = c;
      if (r.phase !== "voting" || !p.alive) return cb?.({ error: "Şu an oy veremezsin" });
      if (r.votes.has(p.id)) return cb?.({ error: "Zaten oy kullandın" });
      const t = r.players.find((x) => x.id === targetId);
      if (!t || !t.alive || t.id === p.id) return cb?.({ error: "Geçersiz oy" });
      r.votes.set(p.id, t.id); push(r); checkAllVoted(r);
    });

    socket.on("setVampires", ({ n }, cb) => {
      const c = hostCtx(); if (!c || c.r.phase !== "lobby") return cb?.({ error: "Yetkin yok" });
      c.r.vampireCount = n === 2 ? 2 : 1; push(c.r);
    });
    socket.on("kick", ({ id }, cb) => {
      const c = hostCtx(); if (!c) return cb?.({ error: "Yetkin yok" });
      const { r } = c; const t = r.players.find((x) => x.id === id);
      if (!t || t.token === r.hostToken) return;
      r.players = r.players.filter((x) => x !== t);
      if (t.sid) { io.to(t.sid).emit("kicked"); io.sockets.sockets.get(t.sid)?.leave(r.code); }
      if (r.phase === "discussion" || r.phase === "voting") { const w = winnerOf(r); if (w) { r.winner = w; r.phase = "ended"; } }
      checkAllVoted(r); push(r);
    });
    socket.on("start", (_d, cb) => {
      const c = hostCtx(); if (!c || c.r.phase !== "lobby") return cb?.({ error: "Yetkin yok" });
      const e = startGame(c.r); if (e) return cb?.({ error: e }); push(c.r);
    });
    socket.on("newRound", (_d, cb) => {
      const c = hostCtx(); if (!c) return cb?.({ error: "Yetkin yok" });
      const e = startGame(c.r); if (e) return cb?.({ error: e }); push(c.r);
    });
    socket.on("startVote", (_d, cb) => {
      const c = hostCtx(); if (!c || c.r.phase !== "discussion") return cb?.({ error: "Şu an başlatılamaz" });
      const { r } = c; r.phase = "voting"; r.votes = new Map(); r.notice = undefined;
      r.deadline = Date.now() + VOTE_SECONDS * 1000;
      r.timer = setTimeout(() => finishVote(r), VOTE_SECONDS * 1000); push(r);
    });
    socket.on("endVote", (_d, cb) => {
      const c = hostCtx(); if (!c || c.r.phase !== "voting") return cb?.({ error: "Oylama yok" });
      finishVote(c.r);
    });
    socket.on("reset", (_d, cb) => {
      const c = hostCtx(); if (!c) return cb?.({ error: "Yetkin yok" });
      resetToLobby(c.r); push(c.r);
    });
  });

  setInterval(() => {
    for (const [code, r] of rooms) if (Date.now() - r.touched > 3 * 3600 * 1000 && r.players.every((p) => !p.sid)) rooms.delete(code);
  }, 600000);

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, "0.0.0.0", () => console.log(`Vampir Köylü hazır: http://localhost:${port}`));
});

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

const btn = "rounded-xl px-4 py-3 font-semibold bg-gradient-to-b from-blood to-wine border border-red-900 text-white active:scale-95 disabled:opacity-40 transition";
const btn2 = "rounded-xl px-4 py-3 font-semibold border border-silver/40 text-silver bg-black/30 active:scale-95 disabled:opacity-40 transition";
const card = "rounded-2xl border border-silver/15 bg-black/50 backdrop-blur p-4";

const Sign = () => (
  <div className="mt-8 pb-4 text-center text-[11px] tracking-[0.25em] text-silver/50">
    <div className="text-silver/70">CREATED BY MERT DEDE</div>
    <div className="mt-1 tracking-widest">A Game by MERT DEDE © 2026</div>
  </div>
);

export default function Home() {
  const sock = useRef<Socket | null>(null);
  const [s, setS] = useState<any>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  const [seenRound, setSeenRound] = useState(0);
  const [playing, setPlaying] = useState<any>(null);
  const [peek, setPeek] = useState(false);
  const [text, setText] = useState("");
  const [now, setNow] = useState(Date.now());
  const seenElim = useRef<number | null>(null);

  useEffect(() => {
    const q = (new URLSearchParams(location.search).get("room") || "").toUpperCase();
    setCode(q); setName(localStorage.getItem("vk_name") || "");
    const so = io(); sock.current = so;
    so.on("connect", () => {
      try {
        const ss = JSON.parse(localStorage.getItem("vk_session") || "null");
        if (ss && (!q || q === ss.code)) {
          so.emit("join", { code: ss.code, token: ss.token }, (r: any) => {
            if (r?.error) { localStorage.removeItem("vk_session"); setS(null); }
            setReady(true);
          });
        } else setReady(true);
      } catch { setReady(true); }
    });
    so.on("state", (st: any) => setS({ ...st, _at: Date.now() }));
    so.on("kicked", () => { localStorage.removeItem("vk_session"); setS(null); setErr("Odadan çıkarıldın."); });
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => { so.disconnect(); clearInterval(t); };
  }, []);

  useEffect(() => {
    if (!s) return;
    if (seenElim.current === null) { seenElim.current = s.elim?.id ?? 0; return; }
    if (s.elim && s.elim.id !== seenElim.current) {
      seenElim.current = s.elim.id; setPlaying(s.elim); setTimeout(() => setPlaying(null), 7000);
    }
  }, [s]);

  const emit = (ev: string, data: any = {}) => sock.current?.emit(ev, data, (r: any) => r?.error && setErr(r.error));
  const enter = (ev: string, extra: any) => {
    if (!name.trim()) return setErr("Önce adını yaz");
    localStorage.setItem("vk_name", name.trim());
    sock.current?.emit(ev, { name: name.trim(), ...extra }, (r: any) => {
      if (r.error) return setErr(r.error);
      setErr(""); localStorage.setItem("vk_session", JSON.stringify({ code: r.code, token: r.token }));
      history.replaceState(null, "", "/?room=" + r.code); setCode(r.code);
    });
  };
  const leave = () => { emit("leave"); localStorage.removeItem("vk_session"); setS(null); history.replaceState(null, "", "/"); setCode(""); };
  const link = s ? `${location.origin}/?room=${s.code}` : "";
  const share = async () => {
    try { if (navigator.share) await navigator.share({ title: "Vampir Köylü", text: "Oyuna katıl!", url: link }); else { await navigator.clipboard.writeText(link); setErr("Bağlantı kopyalandı ✓"); } }
    catch {}
  };

  const Shell = useCallback(({ children }: any) => (
    <main className="mx-auto max-w-md min-h-screen px-4 pt-6 flex flex-col">
      <h1 className="text-center text-3xl font-bold tracking-widest text-silver a-glow">🦇 VAMPİR KÖYLÜ 🦇</h1>
      <div className="flex-1 mt-5 space-y-4">{children}</div>
      {err && <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 bg-wine border border-red-700 rounded-xl px-4 py-2 text-sm" onClick={() => setErr("")}>{err}</div>}
      <Sign />
    </main>
  ), [err]);

  if (!ready) return <Shell><p className="text-center text-silver/60 mt-20">Bağlanılıyor…</p></Shell>;

  if (!s) return (
    <Shell>
      <div className={card + " space-y-3 mt-10"}>
        <p className="text-center text-silver/70 text-sm">Köyde vampirler var. Onları bulabilecek misin?</p>
        <input className="w-full rounded-xl bg-black/60 border border-silver/30 px-4 py-3 outline-none" placeholder="Kullanıcı adın" maxLength={16} value={name} onChange={(e) => setName(e.target.value)} />
        {!code && <button className={btn + " w-full"} onClick={() => enter("create", {})}>🏚️ Oda Oluştur</button>}
        <input className="w-full rounded-xl bg-black/60 border border-silver/30 px-4 py-3 outline-none uppercase tracking-[0.4em] text-center" placeholder="ODA KODU" maxLength={5} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <button className={(code ? btn : btn2) + " w-full"} onClick={() => enter("join", { code })}>🚪 Odaya Katıl</button>
      </div>
    </Shell>
  );

  const me = s.me;
  const left = Math.max(0, Math.ceil((s.msLeft - (now - s._at)) / 1000));
  const isVamp = me.role === "vampire";
  const aliveN = s.players.filter((p: any) => p.alive).length;
  const votedN = s.players.filter((p: any) => p.alive && p.voted).length;
  const showRole = (p: any) => p.role && (!me.host || peek || !p.alive || s.phase === "ended" || (isVamp && p.role === "vampire"));
  const roleTag = (p: any) => showRole(p) ? (p.role === "vampire" ? " 🧛" : " 🧑‍🌾") : "";

  if (playing) {
    const vamp = playing.role === "vampire";
    return vamp ? (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center a-red text-center p-6">
        <div className="relative grid text-[9rem] leading-none">
          <span className="stack a-shardL">🧛</span><span className="stack a-shardR">🧛</span>
          {Array.from({ length: 16 }).map((_, i) => { const a = (i / 16) * Math.PI * 2; return (
            <i key={i} className="a-p stack place-self-center w-3 h-3 rounded-full bg-red-600" style={{ ["--x" as any]: Math.cos(a) * 150 + "px", ["--y" as any]: Math.sin(a) * 150 + "px" }} />); })}
        </div>
        <h2 className="mt-8 text-4xl font-bold text-red-500 a-pop a-glow" style={{ animationDelay: "1.2s" }}>VAMPİR ÖLDÜRÜLDÜ!</h2>
        <p className="mt-3 text-xl text-silver a-pop" style={{ animationDelay: "2s" }}><b>{playing.name}</b> bir vampirdi!</p>
      </div>
    ) : (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center a-dark text-center p-6 overflow-hidden">
        <div className="flex items-center gap-2 text-8xl">
          <span className="a-swoop">🧛</span>
          <span className="a-victim">🧑‍🌾</span>
        </div>
        <div className="text-6xl a-pop" style={{ animationDelay: "1.6s" }}>🩸</div>
        <h2 className="mt-6 text-3xl font-bold text-red-600 a-pop a-glow" style={{ animationDelay: "1.8s" }}>VAMPİR KÖYLÜYÜ ÖLDÜRDÜ!</h2>
        <p className="mt-3 text-xl text-silver a-pop" style={{ animationDelay: "2.4s" }}><b>{playing.name}</b> masum bir köylüydü…</p>
      </div>
    );
  }

  if (s.phase !== "lobby" && me.role && seenRound !== s.round) return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black text-center p-6" onClick={() => setSeenRound(s.round)}>
      <p className="text-silver/60 tracking-widest">ROLÜN</p>
      <div className="text-8xl my-4">{isVamp ? "🧛" : "🧑‍🌾"}</div>
      <h2 className={"text-4xl font-bold a-glow " + (isVamp ? "text-red-600" : "text-silver")}>{isVamp ? "VAMPİRSİN" : "KÖYLÜSÜN"}</h2>
      {isVamp && <p className="mt-4 text-silver/80">Diğer vampir: {s.players.filter((p: any) => p.role === "vampire" && p.id !== me.id).map((p: any) => p.name).join(", ") || "yok, tek başınasın"}</p>}
      <p className="mt-6 text-sm text-silver/50">Rolünü kimseye gösterme. Devam etmek için dokun.</p>
    </div>
  );

  if (s.phase === "lobby") return (
    <Shell>
      <div className={card + " text-center"}>
        <p className="text-silver/60 text-sm">ODA KODU</p>
        <p className="text-4xl tracking-[0.4em] font-bold text-red-500">{s.code}</p>
        <button className={btn + " mt-3 w-full"} onClick={share}>🔗 Davet Bağlantısını Paylaş</button>
      </div>
      <div className={card}>
        <p className="mb-2 text-silver/70">Oyuncular ({s.players.length})</p>
        {s.players.map((p: any) => (
          <div key={p.id} className="flex items-center justify-between py-2 border-b border-silver/10 last:border-0">
            <span>{p.host ? "👑 " : ""}{p.name}{p.id === me.id ? " (sen)" : ""} {!p.connected && <em className="text-xs text-silver/40">bağlantı yok</em>}</span>
            {me.host && !p.host && <button className="text-xs text-red-400 border border-red-900 rounded-lg px-2 py-1" onClick={() => emit("kick", { id: p.id })}>Çıkar</button>}
          </div>))}
      </div>
      {me.host ? (
        <div className={card + " space-y-3"}>
          <p className="text-silver/70">Vampir sayısı</p>
          <div className="flex gap-2">{[1, 2].map((n) => <button key={n} className={(s.vampireCount === n ? btn : btn2) + " flex-1"} onClick={() => emit("setVampires", { n })}>{n} Vampir</button>)}</div>
          <button className={btn + " w-full"} disabled={s.players.length < 3} onClick={() => emit("start")}>🌙 Oyunu Başlat {s.players.length < 3 && "(en az 3 kişi)"}</button>
        </div>
      ) : <p className="text-center text-silver/60">Yöneticinin oyunu başlatması bekleniyor…</p>}
      <button className={btn2 + " w-full"} onClick={leave}>Odadan Ayrıl</button>
    </Shell>
  );

  if (s.phase === "ended") {
    const vw = s.winner === "vampire";
    return (
      <Shell>
        <div className={card + " text-center " + (vw ? "border-red-700 bg-red-950/40" : "border-silver/60")}>
          <div className="text-7xl a-pop">{vw ? "🧛" : "🌅"}</div>
          <h2 className={"mt-2 text-3xl font-bold a-glow " + (vw ? "text-red-500" : "text-silver")}>{vw ? "VAMPİRLER KAZANDI!" : "KÖYLÜLER KAZANDI!"}</h2>
          <p className="mt-2 text-silver/70">{vw ? "Köy karanlığa gömüldü…" : "Köy kurtuldu, güneş doğuyor."}</p>
        </div>
        <div className={card}>
          {s.players.map((p: any) => <div key={p.id} className="flex justify-between py-1"><span>{p.name}</span><span>{p.role === "vampire" ? "🧛 Vampir" : "🧑‍🌾 Köylü"}{!p.alive && " ☠️"}</span></div>)}
        </div>
        {me.host ? <div className="flex gap-2"><button className={btn + " flex-1"} onClick={() => emit("newRound")}>Yeni Tur</button><button className={btn2 + " flex-1"} onClick={() => emit("reset")}>Lobiye Dön</button></div>
          : <p className="text-center text-silver/60">Yöneticinin yeni tur başlatması bekleniyor…</p>}
        <button className={btn2 + " w-full"} onClick={leave}>Odadan Ayrıl</button>
      </Shell>
    );
  }

  const voting = s.phase === "voting";
  return (
    <Shell>
      <div className={card + " flex items-center justify-between"}>
        <div>
          <p className="text-xs text-silver/50">ROLÜN</p>
          <p className={"text-xl font-bold " + (isVamp ? "text-red-500" : "text-silver")}>{isVamp ? "🧛 Vampir" : "🧑‍🌾 Köylü"}{!me.alive && " ☠️ (öldün)"}</p>
          {isVamp && <p className="text-xs text-silver/60">Vampirler: {s.players.filter((p: any) => p.role === "vampire").map((p: any) => p.name).join(", ")}</p>}
        </div>
        <div className="text-right">
          <p className="text-sm text-silver/70">{voting ? "🗳️ Oylama" : "💬 Tartışma"}</p>
          {voting && <p className="text-2xl font-bold text-red-500">{left}s</p>}
        </div>
      </div>
      {s.notice && <div className="rounded-xl bg-plum border border-purple-700 p-3 text-center">{s.notice}</div>}
      {voting && <p className="text-center text-sm text-silver/70">{me.voted ? "Oyunu kullandın ✓" : me.alive ? "Şüphelendiğin kişiye oy ver" : "Ölüler oy veremez"} · Oy veren: {votedN}/{aliveN}</p>}

      <div className={card}>
        {s.players.map((p: any) => (
          <div key={p.id} className={"flex items-center justify-between py-2 border-b border-silver/10 last:border-0 " + (!p.alive ? "opacity-40 line-through" : "")}>
            <span>{p.host ? "👑 " : ""}{p.name}{p.id === me.id ? " (sen)" : ""}{roleTag(p)} {!p.connected && <em className="text-xs no-underline">⚡</em>}</span>
            <span className="flex items-center gap-2">
              {voting && p.alive && p.voted && <span className="text-xs text-green-400">oy verdi ✓</span>}
              {me.voted === p.id && <span className="text-xs text-red-400">senin oyun</span>}
              {voting && me.alive && !me.voted && p.alive && p.id !== me.id && <button className="text-sm bg-blood rounded-lg px-3 py-1" onClick={() => emit("vote", { targetId: p.id })}>Oy ver</button>}
            </span>
          </div>))}
      </div>

      <div className={card}>
        <div className="max-h-40 overflow-y-auto space-y-1 text-sm mb-2">
          {s.chat.length === 0 && <p className="text-silver/40">Henüz mesaj yok…</p>}
          {s.chat.map((c: any, i: number) => <p key={i}><b className="text-silver">{c.name}:</b> {c.text}</p>)}
        </div>
        {me.alive && <div className="flex gap-2">
          <input className="flex-1 rounded-xl bg-black/60 border border-silver/30 px-3 py-2 outline-none" placeholder="Mesaj yaz…" value={text} maxLength={200} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) { emit("chat", { text }); setText(""); } }} />
          <button className={btn} onClick={() => { if (text.trim()) { emit("chat", { text }); setText(""); } }}>Gönder</button>
        </div>}
      </div>

      {me.host && (
        <div className={card + " space-y-2 border-red-900"}>
          <p className="text-silver/70">👑 Yönetici Paneli · Hayatta: {aliveN}/{s.players.length} · Vampir: {s.vampireCount}</p>
          <div className="grid grid-cols-2 gap-2">
            <button className={btn} disabled={voting} onClick={() => emit("startVote")}>Oylamayı Başlat</button>
            <button className={btn} disabled={!voting} onClick={() => emit("endVote")}>Oylamayı Bitir</button>
            <button className={btn2} onClick={() => emit("newRound")}>Yeni Tur</button>
            <button className={btn2} onClick={() => emit("reset")}>Oyunu Sıfırla</button>
            <button className={btn2 + " col-span-2"} onClick={() => setPeek(!peek)}>{peek ? "🙈 Rolleri Gizle" : "👁️ Rolleri Göster"}</button>
          </div>
          <p className="text-xs text-silver/50">Oyun sırasında oyuncu çıkarmak için:</p>
          <div className="flex flex-wrap gap-2">{s.players.filter((p: any) => !p.host).map((p: any) => <button key={p.id} className="text-xs border border-red-900 text-red-400 rounded-lg px-2 py-1" onClick={() => confirm(p.name + " çıkarılsın mı?") && emit("kick", { id: p.id })}>✕ {p.name}</button>)}</div>
        </div>
      )}
      <button className={btn2 + " w-full"} onClick={() => confirm("Odadan ayrılmak istiyor musun?") && leave()}>Odadan Ayrıl</button>
    </Shell>
  );
}

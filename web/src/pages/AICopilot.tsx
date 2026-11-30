import { useEffect, useRef, useState } from "react";
import { api, type AIQuota } from "../api";
import { useSearchParams } from "react-router-dom";
import { ShiftReview } from "../ShiftImport";
import MemoryDraft from "../MemoryDraft";
import {
  Button,
  changed,
  ErrorState,
  Icon,
  IconButton,
  messageOf,
} from "../ui";
type Message = {
  role: string;
  content: string;
  image?: string;
  actions?: any[];
};
export default function AICopilot({ active = true }: { active?: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [undoing, setUndoing] = useState<string | null>(null);
  const busy = sending || undoing !== null;
  const sendPending = useRef(false);
  const [loading, setLoading] = useState(true);
  const [convId, setConvId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [imageFile, setImageFile] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stick = useRef(true);
  const [search] = useSearchParams();
  const [undone, setUndone] = useState<string[]>([]);
  const [quota, setQuota] = useState<AIQuota | null>();
  useEffect(() => {
    if (!active || sending) return;

    let controller: AbortController | undefined;
    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const { quota } = await api.aiQuota(request.signal);
        if (!request.signal.aborted) setQuota(quota);
      } catch {
        if (!request.signal.aborted) setQuota(null);
      }
    };

    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [active, sending]);
  useEffect(() => {
    const text = search.get("text");
    if (text) setInput(text);
  }, [search]);
  const loadHistory = async () => {
    setLoading(true);
    setHistoryFailed(false);
    setError("");
    try {
      const r = await api.list("ai_conversations", {
        order_by: "updated_at",
        order_dir: "desc",
        limit: "1",
      });
      const id = r.data?.[0]?.id;
      if (id) {
        const history = await api.listAll("ai_messages", {
          filter_eq_conversation_id: id,
          order_by: "created_at",
          order_dir: "asc",
        });
        setConvId(id);
        setMessages(history.data || []);
        const ids = (history.data || []).flatMap((m: Message) =>
          (m.actions || []).filter((a) => a.action_id).map((a) => a.action_id),
        );
        if (ids.length) {
          const actions = await api.listAll("ai_action_logs", {
            filter_in_id: ids.join(","),
            filter_eq_is_undone: "true",
          });
          setUndone((actions.data || []).map((a: any) => a.id));
        }
      }
    } catch (e) {
      setError(messageOf(e));
      setHistoryFailed(true);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void loadHistory();
  }, []);
  useEffect(() => {
    if (active && stick.current)
      boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight });
  }, [messages, busy, active, loading]);
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = "48px";
    el.style.height = `${Math.min(144, Math.max(48, el.scrollHeight))}px`;
  }, [input, active]);
  const send = async () => {
    const text = input.trim();
    if (
      (!text && !imageFile) ||
      busy ||
      sendPending.current ||
      loading ||
      reading ||
      historyFailed
    )
      return;
    sendPending.current = true;
    setSending(true);
    setError("");
    stick.current = true;
    const image = imageFile;
    const draft = input;
    setInput("");
    setImageFile(null);
    setMessages((m) => [
      ...m,
      { role: "user", content: text || "(Gambar)", image: image || undefined },
    ]);
    try {
      let id = convId;
      if (!id) {
        const conv = await api.create("ai_conversations", {
          title: text.slice(0, 60) || "Gambar",
        });
        id = conv.data.id;
        setConvId(id);
      }
      const r = await api.aiChat(text, id!, image || undefined);
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: r.reply ?? r.message ?? "Permintaan selesai.",
          actions: r.actions || [],
        },
      ]);
      changed();
    } catch (e) {
      setMessages((m) => m.slice(0, -1));
      setInput(draft);
      setImageFile(image);
      setError(
        `${messageOf(e)} Jawaban belum diterima. Draf tetap tersedia untuk dicoba lagi.`,
      );
    } finally {
      sendPending.current = false;
      setSending(false);
      textRef.current?.focus();
    }
  };
  const readFile = (file: File) => {
    if (
      file.size > 3 * 1024 * 1024 ||
      !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
        file.type,
      )
    ) {
      setError("Gunakan gambar PNG, JPEG, WebP, atau GIF maksimal 3 MB.");
      return;
    }
    setReading(true);
    setError("");
    const reader = new FileReader();
    reader.onload = () => {
      setImageFile(String(reader.result));
      setReading(false);
    };
    reader.onerror = () => {
      setError("Gambar tidak dapat dibaca. Coba pilih lagi.");
      setReading(false);
    };
    reader.readAsDataURL(file);
  };
  return (
    <div className="chat-layout">
      <div
        className="messages"
        ref={boxRef}
        role="log"
        aria-label="Percakapan Sela AI"
        aria-busy={loading || busy}
        onScroll={() => {
          const box = boxRef.current!;
          stick.current =
            box.scrollHeight - box.scrollTop - box.clientHeight < 80;
        }}
      >
        {loading && (
          <p role="status" className="meta">
            Memuat percakapan…
          </p>
        )}
        {!loading && !historyFailed && messages.length === 0 && (
          <div className="chat-welcome">
            <Icon name="auto_awesome" />
            <h2>Apa yang perlu diatur hari ini?</h2>
            <p className="muted">Minta ringkasan agenda, catat aktivitas, atau susun prioritas.</p>
            <div className="suggestions">
              {[
                "Berat saya 47 kg, tinggi 165 cm. Bantu simpan profil saya.",
                "Saya tidur 6 jam dan sedang capek. Catat energi saya 2 dari 5.",
                "Tadi makan nasi ayam dan tempe 25 ribu. Catat makanan dan pengeluarannya.",
                "Apa agenda saya hari ini?",
                "Bantu susun prioritas hari ini",
              ].map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => {
                    setInput(s);
                    textRef.current?.focus();
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`bubble ${m.role === "user" ? "user" : "assistant"}`}
            aria-label={m.role === "user" ? "Anda" : "Sela"}
          >
            {m.image && <img src={m.image} alt="Gambar yang dikirim" />}
            {m.content}
            {m.actions?.map((action, n) => (
              <div className="chat-action card" key={action.action_id || n}>
                <strong>{action.message}</strong>
                {action.draft && <ShiftReview draft={action.draft} />}
                {action.memory_draft && <MemoryDraft draft={action.memory_draft} />}
                {action.can_undo && (
                  <Button
                    variant="text"
                    disabled={busy || undone.includes(action.action_id)}
                    onClick={async () => {
                      setUndoing(action.action_id);
                      try {
                        await api.life("undo_life_action", {
                          action_id: action.action_id,
                        });
                        setUndone((ids) => [...ids, action.action_id]);
                        changed();
                      } catch (e) {
                        setError(messageOf(e));
                      } finally {
                        setUndoing(null);
                      }
                    }}
                  >
                    {undoing === action.action_id
                      ? "Membatalkan aksi…"
                      : undone.includes(action.action_id)
                        ? "Aksi dibatalkan"
                        : "Batalkan aksi"}
                  </Button>
                )}
              </div>
            ))}
          </div>
        ))}
        {sending && (
          <div className="bubble assistant chat-processing" role="status">
            <span className="typing-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>Sela sedang menyiapkan jawaban…</span>
          </div>
        )}
      </div>
      <div className="chat-footer">
        <ErrorState
          message={error}
          onRetry={historyFailed ? () => void loadHistory() : undefined}
        />
        {imageFile && (
          <div className="attachment-preview">
            <img src={imageFile} alt="Pratinjau lampiran" />
            <span className="grow meta">Gambar siap dikirim</span>
            <IconButton
              icon="close"
              label="Hapus lampiran"
              disabled={busy}
              onClick={() => setImageFile(null)}
            />
          </div>
        )}
        <div className="chat-composer">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="sr-only"
            tabIndex={-1}
            aria-label="Pilih gambar"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) readFile(file);
              e.target.value = "";
            }}
          />
          <IconButton
            icon="attach_file"
            label="Lampirkan gambar"
            disabled={busy || reading}
            onClick={() => fileRef.current?.click()}
          />
          <textarea
            rows={1}
            ref={textRef}
            aria-label="Pesan untuk Sela"
            placeholder={sending ? "Menunggu jawaban Sela…" : "Tulis pesan…"}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy || loading || historyFailed}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <IconButton
            className="send-button"
            icon="send"
            label="Kirim pesan"
            disabled={
              busy ||
              loading ||
              reading ||
              historyFailed ||
              (!input.trim() && !imageFile)
            }
            onClick={() => void send()}
          />
        </div>
        <div className="chat-caption">
          <span role="status">
            {quota ? (
              <>Kuota hari ini <strong>{quota.remaining}/{quota.limit}</strong> panggilan tersisa</>
            ) : quota === null ? "Kuota AI belum tersedia" : "Memuat kuota AI…"}
          </span>
          <span>
            {reading
              ? "Menyiapkan gambar…"
              : "Sela memakai AI. Periksa kembali informasi penting."}
          </span>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, addDays, todayStr } from "../api";
import {
  SHIFT_TYPES,
  overlapsDay,
  clockInZone,
  localDay,
  validDay,
} from "../../../shared/life";
import {
  Button,
  changed,
  EmptyState,
  ErrorState,
  Fab,
  Field,
  Form,
  IconButton,
  LoadingState,
  messageOf,
  Modal,
  Section,
  Segments,
  useCreatePanel,
  useFeedback,
  usePageLoad,
} from "../ui";
const COLORS = [
  { value: "#3B82F6", label: "Biru" },
  { value: "#16A34A", label: "Hijau" },
  { value: "#F59E0B", label: "Kuning" },
  { value: "#EF4444", label: "Merah" },
  { value: "#A855F7", label: "Ungu" },
];
const DOW = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const weekdayIndex = (date: Date) => (date.getDay() + 6) % 7;
export default function Calendar() {
  const nav = useNavigate();
  const { search } = useLocation();
  const requestedDate = new URLSearchParams(search).get("date");
  const panel = useCreatePanel("/calendar");
  const feedback = useFeedback();
  const [events, setEvents] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"day" | "week" | "month">("day");
  const [selected, setSelected] = useState(() =>
    validDay(requestedDate) ? requestedDate : todayStr(),
  );
  useEffect(() => {
    if (validDay(requestedDate)) {
      setSelected(requestedDate);
      setView("day");
    }
  }, [requestedDate]);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayStr());
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("10:00");
  const [endNextDay, setEndNextDay] = useState(false);
  const [color, setColor] = useState(COLORS[0].value);
  const [method, setMethod] = useState<"manual" | "ai">("manual");
  const [natural, setNatural] = useState("");
  const load = useCallback(async () => {
    try {
      const [r, shiftResult, profile] = await Promise.all([
        api.listAll("events", { order_by: "start_time", order_dir: "asc" }),
        api.listAll("shift_assignments", {
          order_by: "date",
          order_dir: "asc",
        }),
        api.me(),
      ]);
      setEvents(r.data || []);
      setShifts(shiftResult.data || []);
      if (profile.user?.timezone) setTimezone(profile.user.timezone);
      setError("");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setLoading(false);
    }
  }, []);
  usePageLoad("/calendar", load);
  const sel = new Date(`${selected}T12:00:00`);
  const weekStart = addDays(selected, -weekdayIndex(sel));
  const gridStart = new Date(sel.getFullYear(), sel.getMonth(), 1);
  gridStart.setDate(1 - weekdayIndex(gridStart));
  const days =
    view === "month"
      ? Array.from({ length: 42 }, (_, i) => addDays(todayStr(gridStart), i))
      : Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const shiftEvents = shifts
    .filter((s) => s.start_time)
    .map((s) => ({
      ...s,
      id: `shift-${s.id}`,
      title: `Shift ${s.code} · ${SHIFT_TYPES[s.code].label}`,
      description: "Jadwal kerja",
      isShift: true,
    }));
  const allEvents = [...events, ...shiftEvents];
  const onDay = (e: any, day: string) =>
    overlapsDay(e.start_time, e.end_time, day, timezone);
  const agenda = allEvents
    .filter((e) => onDay(e, selected))
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const move = (direction: number) => {
    if (view === "month") {
      const d = new Date(sel);
      d.setDate(1);
      d.setMonth(d.getMonth() + direction);
      setSelected(todayStr(d));
    } else
      setSelected(addDays(selected, direction * (view === "week" ? 7 : 1)));
  };
  const openNew = () => {
    setDate(selected);
    setFormError("");
    nav("/calendar?new=1");
  };
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setFormError("");
    try {
      if (method === "ai") {
        if (!natural.trim())
          throw new Error("Tulis agenda yang ingin ditambahkan.");
        const conv = await api.create("ai_conversations", {
          title: natural.trim(),
        });
        await api.aiChat(natural.trim(), conv.data.id);
        setNatural("");
        feedback.notify(
          "Permintaan diproses. Periksa agenda yang ditambahkan Atlas.",
        );
      } else {
        if (!title.trim()) throw new Error("Isi judul acara.");
        const from = new Date(`${date}T${start}:00`);
        const to = new Date(`${addDays(date, endNextDay ? 1 : 0)}T${end}:00`);
        if (!Number.isFinite(from.getTime()) || to <= from)
          throw new Error("Waktu selesai harus setelah waktu mulai.");
        await api.create("events", {
          title: title.trim(),
          start_time: from.toISOString(),
          end_time: to.toISOString(),
          color,
        });
        setSelected(date);
        setTitle("");
        setEndNextDay(false);
        feedback.notify("Acara ditambahkan");
      }
      panel.close();
      changed();
    } catch (e) {
      setFormError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (event: any) => {
    if (busy || !(await feedback.confirm("Hapus acara ini?"))) return;
    setBusy(true);
    try {
      await api.remove("events", event.id);
      changed();
      feedback.notify("Acara dihapus");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="screen-scroll">
        <div className="content-width calendar-page">
          <div className="calendar-sheet">
            <Segments
              label="Tampilan kalender"
              value={view}
              onChange={setView}
              options={[
                { value: "day", label: "Hari" },
                { value: "week", label: "Minggu" },
                { value: "month", label: "Bulan" },
              ]}
            />
            <div className="calendar-toolbar">
              <IconButton
                icon="chevron_left"
                label="Periode sebelumnya"
                onClick={() => move(-1)}
              />
              <h2>
                {sel.toLocaleDateString("id-ID", {
                  month: "long",
                  year: "numeric",
                })}
              </h2>
              <IconButton
                icon="chevron_right"
                label="Periode berikutnya"
                onClick={() => move(1)}
              />
            </div>
            {view === "month" && (
              <div className="compact-date">
                <Field label="Pilih tanggal">
                  <input
                    type="date"
                    value={selected}
                    onChange={(e) => {
                      if (e.target.value) setSelected(e.target.value);
                    }}
                  />
                </Field>
              </div>
            )}
            {view !== "month" && (
              <div className="compact-week">
                <div className="calendar-grid">
                  {Array.from({ length: 5 }, (_, i) =>
                    addDays(selected, i - 2),
                  ).map((key) => (
                    <div key={key}>
                      <div className="calendar-dow">
                      {DOW[weekdayIndex(new Date(`${key}T12:00:00`))]}
                      </div>
                      <button
                        type="button"
                        className="calendar-day"
                        aria-label={new Date(
                          `${key}T12:00:00`,
                        ).toLocaleDateString("id-ID", {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                        })}
                        aria-pressed={key === selected}
                        onClick={() => setSelected(key)}
                      >
                        {new Date(`${key}T12:00:00`).getDate()}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="calendar-card">
              <div className="calendar-grid">
                {DOW.map((d) => (
                  <span className="calendar-dow" key={d}>
                    {d}
                  </span>
                ))}
                {days.map((key) => {
                  const d = new Date(`${key}T12:00:00`);
                  return (
                    <button
                      type="button"
                      key={key}
                      aria-label={d.toLocaleDateString("id-ID", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                      aria-pressed={key === selected}
                      className={`calendar-day ${key === todayStr() ? "today" : ""} ${d.getMonth() !== sel.getMonth() ? "other" : ""}`}
                      onClick={() => setSelected(key)}
                    >
                      {d.getDate()}
                      {allEvents.some((e) => onDay(e, key)) && (
                        <span className="event-dot" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="calendar-actions">
              <Button
                variant="tonal"
                onClick={() => nav("/shifts", { state: { from: "/calendar" } })}
              >
                Impor & kelola shift
              </Button>
              <Button variant="text" onClick={() => setSelected(todayStr())}>
                Kembali ke hari ini
              </Button>
            </div>
          </div>
          <ErrorState message={error} onRetry={() => void load()} />
          <Section
            title={sel.toLocaleDateString("id-ID", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          >
            {loading ? (
              <LoadingState />
            ) : agenda.length ? (
              <div className="list calendar-agenda">
                {agenda.map((e) => (
                  <div className="list-row" key={e.id}>
                    <span className="event-time">
                      <strong>{clockInZone(e.start_time, timezone)}</strong>
                      <small>{clockInZone(e.end_time, timezone)}</small>
                    </span>
                    <div className="copy">
                      <strong>{e.title}</strong>
                      {e.description && <p>{e.description}</p>}
                      {localDay(e.start_time, timezone) < selected && (
                        <p className="meta">
                          Mulai {localDay(e.start_time, timezone)}
                        </p>
                      )}
                      {localDay(e.end_time, timezone) > selected && (
                        <p className="meta">
                          Selesai {localDay(e.end_time, timezone)}
                        </p>
                      )}
                    </div>
                    {e.isShift ? (
                      <Button
                        variant="text"
                        onClick={() =>
                          nav("/shifts", { state: { from: "/calendar" } })
                        }
                      >
                        Kelola
                      </Button>
                    ) : (
                      <IconButton
                        icon="delete"
                        label={`Hapus ${e.title}`}
                        disabled={busy}
                        onClick={() => void remove(e)}
                      />
                    )}
                  </div>
                ))}
              </div>
            ) : (
              !error && (
                <EmptyState title="Belum ada agenda" icon="event">
                  Tambahkan acara untuk tanggal ini.
                </EmptyState>
              )
            )}
          </Section>
        </div>
      </div>
      <Fab label="Acara baru" onClick={openNew} />
      <Modal
        open={panel.open}
        title="Acara baru"
        onClose={panel.close}
        busy={busy}
      >
        <Segments
          label="Cara menambah acara"
          value={method}
          onChange={setMethod}
          options={[
            { value: "manual", label: "Isi sendiri" },
            { value: "ai", label: "Bantuan AI" },
          ]}
        />
        <Form onSubmit={save}>
          {method === "manual" ? (
            <>
              <Field label="Judul acara">
                <input
                  autoFocus
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <Field label="Tanggal">
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </Field>
              <div className="field-pair">
                <Field label="Mulai">
                  <input
                    type="time"
                    required
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </Field>
                <Field label="Selesai">
                  <input
                    type="time"
                    required
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Selesai keesokan hari">
                <input
                  type="checkbox"
                  checked={endNextDay}
                  onChange={(e) => setEndNextDay(e.target.checked)}
                />
              </Field>
              <fieldset>
                <legend>Warna acara</legend>
                <div className="swatches">
                  {COLORS.map((c) => (
                    <button
                      className="swatch"
                      type="button"
                      key={c.value}
                      aria-label={c.label}
                      aria-pressed={color === c.value}
                      onClick={() => setColor(c.value)}
                    >
                      <span style={{ background: c.value }} />
                    </button>
                  ))}
                </div>
              </fieldset>
            </>
          ) : (
            <Field
              label="Ceritakan agendamu"
              hint="Contoh: Meeting besok jam 9 sampai jam 10."
            >
              <textarea
                autoFocus
                required
                value={natural}
                onChange={(e) => setNatural(e.target.value)}
              />
            </Field>
          )}
          <ErrorState message={formError} />
          <Button type="submit" disabled={busy}>
            {busy
              ? "Menyimpan…"
              : method === "ai"
                ? "Tambahkan dengan AI"
                : "Simpan acara"}
          </Button>
        </Form>
      </Modal>
    </>
  );
}

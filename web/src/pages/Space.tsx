import { useNavigate } from "react-router-dom";
import { Icon, type IconName } from "../ui";

const groups: {
  title: string;
  tone: "schedule" | "wellness" | "personal";
  links: { to: string; title: string; description: string; icon: IconName }[];
}[] = [
  {
    title: "Rencana & jadwal",
    tone: "schedule",
    links: [
      {
        to: "/plan",
        title: "Rencana hari ini",
        description: "Aktivitas yang mengikuti shift dan energimu",
        icon: "schedule",
      },
      {
        to: "/shifts",
        title: "Jadwal shift",
        description: "Impor foto dan atur pergantian shift",
        icon: "calendar_month",
      },
    ],
  },
  {
    title: "Kesehatan & rutinitas",
    tone: "wellness",
    links: [
      {
        to: "/health",
        title: "Kesehatan",
        description: "Makan, berat badan, tidur, dan perkembangan",
        icon: "trending_up",
      },
      {
        to: "/habits",
        title: "Kebiasaan",
        description: "Checklist rutinitas dan pengingat minum air",
        icon: "checklist",
      },
      {
        to: "/workout",
        title: "Workout Program",
        description: "Program latihan dan riwayat aktivitas",
        icon: "fitness_center",
      },
    ],
  },
  {
    title: "Catatan & data pribadi",
    tone: "personal",
    links: [
      {
        to: "/capture",
        title: "Catat cepat",
        description: "Tulis atau ucapkan catatan, termasuk saat offline",
        icon: "edit_note",
      },
      {
        to: "/notes",
        title: "Catatan",
        description: "Simpan dan cari kembali ide",
        icon: "edit_note",
      },
      {
        to: "/personal",
        title: "Pribadi",
        description: "Profil, memori, proyek, dan evaluasi",
        icon: "person",
      },
    ],
  },
];

export default function Space() {
  const nav = useNavigate();
  return (
    <div className="screen-scroll">
      <div className="content-width space-page">
        {groups.map((group) => (
          <section
            className={`space-group space-group--${group.tone}`}
            key={group.title}
            aria-label={group.title}
          >
            <h2>{group.title}</h2>
            <div className="space-grid">
              {group.links.map((item) => (
                <button
                  type="button"
                  className="list-row space-link"
                  key={item.to}
                  onClick={() => nav(item.to, { state: { from: "/space" } })}
                >
                  <span className="list-icon">
                    <Icon name={item.icon} />
                  </span>
                  <span className="copy">
                    <strong>{item.title}</strong>
                    <p>{item.description}</p>
                  </span>
                  <Icon name="chevron_right" />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

// DIYM HQ dashboard settings. Rename a person here; the key (left) never changes. role: "" = no title, name only. img = profile picture; without one the initials show.
window.HQ = {
  owner: "nlightmarecx",
  repo: "diym-hq",
  // Project sections on the board, top to bottom. A project joins one with a "Group: <name>" line.
  groups: ["Company", "Hardware", "Software", "Other"],
  roles: [
    { key: "luka",      name: "Luka",             role: "",      area: "Own to-dos: decisions, approvals, reading",       color: "#334155", img: "avatars/luka.webp" },
    { key: "pm",        name: "Akame",            role: "PM",    area: "Project management, reports, task board",        color: "#257de0", img: "avatars/pm.webp" },
    { key: "smm",       name: "Asuka",            role: "SMM",   area: "Social media, videos, sales on social media and WhatsApp", color: "#f47230", img: "avatars/smm.webp" },
    { key: "3d",        name: "Hinata",           role: "3D",    area: "3D design and concept character art",            color: "#6a4ce2", img: "avatars/3d.webp" },
    { key: "web",       name: "Shoko Makinohara", role: "WEB",   area: "Websites and apps: HQ dashboard, Chessteros app, DIYM website, tourism app", color: "#1b64be", img: "avatars/web.webp" },
    { key: "hw",        name: "Kirua",            role: "HW",    area: "All hardware: PN5180 board and RC522 board (separate projects)", color: "#b23b3b", img: "avatars/hw.webp" },
    { key: "bd",        name: "Makima",           role: "BD",    area: "Funding, grants, partnerships, university, job and contract applications", color: "#0e7490", img: "avatars/bd.webp" },
    { key: "coach",     name: "Sakurajima Mai",   role: "",      area: "Languages, business, investing, training, daily brief", color: "#7c5a3a", img: "avatars/coach.webp" }
  ]
};

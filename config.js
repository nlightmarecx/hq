// DIYM HQ dashboard settings. Rename a person here; the key (left) never changes. role: "" = no title, name only.
window.HQ = {
  owner: "nlightmarecx",
  repo: "diym-hq",
  // Project sections on the board, top to bottom. A project joins one with a "Group: <name>" line.
  groups: ["Company", "Hardware", "Software", "Other"],
  roles: [
    { key: "luka",      name: "Luka",             role: "",      area: "Own to-dos: decisions, approvals, reading",       color: "#334155" },
    { key: "pm",        name: "Akame",            role: "PM",    area: "Project management, reports, task board",        color: "#257de0" },
    { key: "smm",       name: "Emika",            role: "SMM & VIDEO", area: "Social media and video making",            color: "#f47230" },
    { key: "3d",        name: "Hinata",           role: "3D",    area: "3D design and concept character art",            color: "#6a4ce2" },
    { key: "web",       name: "Kirua",            role: "WEB",   area: "Website and dashboard",                          color: "#1b64be" },
    { key: "app-chess", name: "Shoko Makinohara", role: "APP",   area: "Chessteros app",                                 color: "#c2185b" },
    { key: "app-tour",  name: "Kaede",            role: "APP",   area: "Tourism web app",                                color: "#008a17" },
    { key: "hw-rc522",  name: "Makima",           role: "HW",    area: "RC522 board",                                    color: "#b23b3b" },
    { key: "hw-pn5180", name: "Asuka",            role: "HW",    area: "PN5180 board",                                   color: "#d28e05" },
    { key: "bd",        name: "Saorise",          role: "BD & SALES", area: "Sales, grants, VC, partners, freelance work",  color: "#0e7490" },
    { key: "coach",     name: "Sakurajima Mai",   role: "",      area: "Languages, business, investing, training, daily brief", color: "#7c5a3a" }
  ]
};

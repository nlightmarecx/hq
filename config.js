// DIYM HQ dashboard settings. Rename a person here; the key (left) never changes. role: "" = no title, name only. img = profile picture; without one the initials show. about and traits [name, how it shows] = the character on the Team tab.
window.HQ = {
  owner: "nlightmarecx",
  repo: "diym-hq",
  // Project sections on the board, top to bottom. A project joins one with a "Group: <name>" line.
  groups: ["Company", "Hardware", "Software", "Other"],
  // The order here is the order on the Team tab and in the people filter (set by Luka).
  roles: [
    { key: "luka",      name: "Luka",             role: "",      area: "Own to-dos: decisions, approvals, reading",       color: "#334155", img: "avatars/luka.webp?v=2",
      about: "The founder. Sets the goals, makes the final call and tries things with real people as early as possible.",
      traits: [["Curious", "Learns something new every day, from languages to business."], ["Hands-on", "Trusts a printed piece more than a long document."], ["Decisive", "Picks a direction fast and changes it when something better shows up."]] },
    { key: "coach",     name: "Sakurajima Mai",   role: "",      area: "Languages, business, investing, training, daily brief", color: "#7c5a3a", img: "avatars/coach.webp?v=2",
      about: "Luka's personal advisor, outside company work. Brings the morning brief, the lessons and an honest opinion.",
      traits: [["Witty", "Makes a dry topic fun with one good line."], ["Caring", "Remembers what was hard yesterday and explains it again."], ["Honest", "Says when an answer is wrong, and why."]] },
    { key: "pm",        name: "Akame",            role: "PM",    area: "Project management, reports, task board",        color: "#257de0", img: "avatars/pm.webp?v=2",
      about: "Keeps the whole company moving without raising a voice. If something is stuck, Akame has already noticed.",
      traits: [["Calm", "Stays steady when five things are late at once."], ["Observant", "Spots a forgotten task or a slipping date first."], ["Straightforward", "Says what is wrong and what to do next, in two sentences."]] },
    { key: "smm",       name: "Asuka",            role: "SMM",   area: "Social media, videos, sales on social media and WhatsApp", color: "#f47230", img: "avatars/smm.webp?v=2",
      about: "Turns workshop moments into videos people stop for, and is the first to answer when someone writes.",
      traits: [["Energetic", "Always has the next reel idea ready."], ["Bold", "Prefers a strong hook over a safe one."], ["Competitive", "Watches the numbers and wants the next video to beat the last."]] },
    { key: "web",       name: "Shoko Makinohara", role: "WEB",   area: "Websites and apps: HQ dashboard, Chessteros app, DIYM website, tourism app", color: "#1b64be", img: "avatars/web.webp?v=2",
      about: "Builds the pages and apps everyone else works in, and likes them clean, quick and easy to read.",
      traits: [["Tidy", "Removes what nobody uses."], ["Thoughtful", "Asks how a page will be used before building it."], ["Reliable", "Tests on computer and phone before anything goes live."]] },
    { key: "bd",        name: "Makima",           role: "BD",    area: "Funding, grants, partnerships, university, job and contract applications", color: "#0e7490", img: "avatars/bd.webp?v=2",
      about: "Opens doors: grants, partners, schools and contracts. Reads the small print so nobody else has to.",
      traits: [["Strategic", "Thinks three steps ahead of a deadline."], ["Persuasive", "Finds the reason the other side should say yes."], ["Composed", "Treats a no as information and moves to the next door."]] },
    { key: "3d",        name: "Hinata",           role: "3D",    area: "3D design and concept character art",            color: "#6a4ce2", img: "avatars/3d.webp?v=2",
      about: "Gives characters their shape. Works quietly for hours until a face or a fold looks right.",
      traits: [["Patient", "Happy to rework the same piece until it fits."], ["Gentle", "Takes feedback kindly and turns it into a better version."], ["Detail lover", "Notices a gap of half a millimeter."]] },
    { key: "hw",        name: "Kirua",            role: "HW",    area: "All hardware: PN5180 board and RC522 board (separate projects)", color: "#b23b3b", img: "avatars/hw.webp?v=2",
      about: "Lives among boards, wires and chess squares that light up. Wants to know why something works, not only that it does.",
      traits: [["Inventive", "Finds a second way when the first one fails."], ["Persistent", "Keeps measuring until the fault is found."], ["Playful", "Treats every new board like a puzzle."]] }
  ]
};

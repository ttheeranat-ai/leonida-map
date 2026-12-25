// Extra categories on top of data/categories.json (which comes from Open GTA 6 Map).
// "mine" categories start empty: they hold the pins you add yourself.
window.EXTRA_GROUPS = ["My pins", "Real-life landmarks"];

window.EXTRA_CATEGORIES = [
  { id: "my-collectible", group: "My pins", mine: true, name: "My collectibles", icon: "⭐", color: "#f1c40f" },
  { id: "my-loot",        group: "My pins", mine: true, name: "My loot & safes", icon: "📦", color: "#f1c40f" },
  { id: "my-stash",       group: "My pins", mine: true, name: "My weapons & stashes", icon: "🎯", color: "#f1c40f" },
  { id: "my-vehicle",     group: "My pins", mine: true, name: "My vehicles", icon: "🏎️", color: "#f1c40f" },
  { id: "my-mission",     group: "My pins", mine: true, name: "My missions & quests", icon: "❗", color: "#f1c40f" },
  { id: "my-note",        group: "My pins", mine: true, name: "My notes", icon: "📌", color: "#f1c40f" },

  // ~7,400 buildings from gtadb.org matched to their real-world counterparts; off by default, always drawn as dots.
  { id: "landmark", group: "Real-life landmarks", name: "Landmarks (gtadb)", icon: "•", color: "#dfe6e9", dots: true, defaultHidden: true },
];

// Category ids used by earlier versions of this app -> current ids (keeps old pins working).
window.CATEGORY_RENAMES = {
  collectible: "my-collectible", loot: "my-loot", stash: "my-stash", vehicle: "my-vehicle",
  mission: "my-mission", animal: "my-note", note: "my-note",
};

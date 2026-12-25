// Category definitions. Place data refers to these ids.
// "mine: true" categories start empty: they're for pins you add yourself
// (collectibles, loot, stashes...) and are where your 100%-run tracking lives.
window.GROUPS = [
  { id: "important", name: "Important" },
  { id: "vehicles", name: "Vehicles" },
  { id: "services", name: "Services" },
  { id: "shops", name: "Shops" },
  { id: "food", name: "Food & drink" },
  { id: "fun", name: "Activities" },
  { id: "travel", name: "Transport" },
  { id: "mine", name: "My pins" },
  { id: "other", name: "Other" },
];

window.CATEGORIES = [
  { id: "safehouse",   group: "important", name: "Safehouses",        icon: "🏠", color: "#ff5c8a" },
  { id: "garage",      group: "important", name: "Garages",           icon: "🅿️", color: "#ff5c8a" },
  { id: "bank",        group: "important", name: "Banks & loans",     icon: "🏦", color: "#2ecc71" },
  { id: "guns",        group: "important", name: "Gun shops",         icon: "🔫", color: "#e74c3c" },

  { id: "modshop",     group: "vehicles",  name: "Mod shops",         icon: "🔧", color: "#f39c12" },
  { id: "paynspray",   group: "vehicles",  name: "Pay 'n' Spray",     icon: "🎨", color: "#f39c12" },
  { id: "carwash",     group: "vehicles",  name: "Car washes",        icon: "🧽", color: "#f39c12" },
  { id: "gas",         group: "vehicles",  name: "Gas stations",      icon: "⛽", color: "#f39c12" },

  { id: "hospital",    group: "services",  name: "Hospitals",         icon: "🏥", color: "#3498db" },
  { id: "police",      group: "services",  name: "Police & prison",   icon: "🚓", color: "#3498db" },

  { id: "convenience", group: "shops",     name: "Convenience & liquor", icon: "🏪", color: "#9b59b6" },
  { id: "clothes",     group: "shops",     name: "Clothing & shoes",  icon: "👕", color: "#9b59b6" },
  { id: "pawn",        group: "shops",     name: "Pawn shops",        icon: "💰", color: "#9b59b6" },
  { id: "jewels",      group: "shops",     name: "Jewelry",           icon: "💎", color: "#9b59b6" },
  { id: "electronics", group: "shops",     name: "Electronics",       icon: "📱", color: "#9b59b6" },
  { id: "hair",        group: "shops",     name: "Barbers & salons",  icon: "💈", color: "#9b59b6" },
  { id: "tattoos",     group: "shops",     name: "Tattoo parlors",    icon: "🖋️", color: "#9b59b6" },
  { id: "souvenirs",   group: "shops",     name: "Souvenirs",         icon: "🎁", color: "#9b59b6" },

  { id: "bar",         group: "food",      name: "Bars",              icon: "🍹", color: "#e67e22" },
  { id: "restaurant",  group: "food",      name: "Restaurants & cafés", icon: "🍽️", color: "#e67e22" },
  { id: "fastfood",    group: "food",      name: "Fast & street food", icon: "🍔", color: "#e67e22" },

  { id: "nightlife",   group: "fun",       name: "Nightlife",         icon: "🪩", color: "#e84393" },
  { id: "sport",       group: "fun",       name: "Sport & racing",    icon: "🏁", color: "#e84393" },
  { id: "sight",       group: "fun",       name: "Sights & sculptures", icon: "🗿", color: "#e84393" },
  { id: "curiosity",   group: "fun",       name: "Curiosities",       icon: "👀", color: "#e84393" },

  { id: "air",         group: "travel",    name: "Airports & air",    icon: "✈️", color: "#1abc9c" },
  { id: "rail",        group: "travel",    name: "Train & metro",     icon: "🚆", color: "#1abc9c" },

  { id: "collectible", group: "mine", mine: true, name: "Collectibles",   icon: "⭐", color: "#f1c40f" },
  { id: "loot",        group: "mine", mine: true, name: "Loot & safes",   icon: "📦", color: "#f1c40f" },
  { id: "stash",       group: "mine", mine: true, name: "Weapons & stashes", icon: "🎯", color: "#f1c40f" },
  { id: "vehicle",     group: "mine", mine: true, name: "Rare vehicles",  icon: "🏎️", color: "#f1c40f" },
  { id: "mission",     group: "mine", mine: true, name: "Missions & events", icon: "❗", color: "#f1c40f" },
  { id: "animal",      group: "mine", mine: true, name: "Animals",        icon: "🐊", color: "#f1c40f" },
  { id: "note",        group: "mine", mine: true, name: "Notes",          icon: "📌", color: "#f1c40f" },

  // ~6,800 real-world-matched buildings from gtadb; hidden by default, drawn as dots.
  { id: "landmark",    group: "other",     name: "All landmarks (dots)", icon: "•", color: "#dfe6e9", dots: true, defaultHidden: true },
];

export type Song = { slug: string; name: string; fact: string; hear: number; seam: number; turn: number };

export const SONGS: Song[] = [
  { slug: "ten-kilometre-clarinet", name: "Ten-Kilometre Clarinet", fact: "Gulf of Guinea, every 26 seconds", hear: 152, seam: 12, turn: 16 },
  { slug: "thirty-a-second", name: "Thirty a Second", fact: "Redoubt, Alaska, 2009", hear: 100, seam: 8, turn: 16 },
  { slug: "saturated", name: "Saturated", fact: "a neutron star, 2004", hear: 112, seam: 12, turn: 16 },
  { slug: "fourteen-months", name: "Fourteen Months", fact: "Cascadia, every fourteen months", hear: 104, seam: 12, turn: 16 },
  { slug: "seven-passes", name: "Seven Passes", fact: "Hunga Tonga, 2022", hear: 136, seam: 4, turn: 16 },
  { slug: "nine-days", name: "Nine Days", fact: "Dickson Fjord, Greenland, 2023", hear: 120, seam: 12, turn: 16 },
  { slug: "p-prime", name: "P′", fact: "the other side of the Earth, 1936", hear: 136, seam: 12, turn: 16 },
  { slug: "caused-by-dancing", name: "Caused by Dancing", fact: "Finsbury Park, London, 1992", hear: 151, seam: 12, turn: 16 },
  { slug: "twelve-bars-off-mayotte", name: "Twelve Bars Off Mayotte", fact: "Mayotte, 2018", hear: 107, seam: 8, turn: 12 },
  { slug: "two-slips-a-day", name: "Two Slips a Day", fact: "Whillans Ice Stream, Antarctica", hear: 32, seam: 4, turn: 16 },
  { slug: "every-day-sunday", name: "Every Day Sunday", fact: "everywhere, 2020", hear: 131, seam: 7, turn: 16 },
  { slug: "still-ringing", name: "Still Ringing", fact: "everywhere, always", hear: 95, seam: 12, turn: 16 },
];

const STACKED =
  "AgEA/fXo5QEkODkqFeHBrrn/PkYwHP3Ru669/0ZaVTzpsauw1DNbSwXTuKu36096fWwutZafrsDdB01xaBjEr66+zOIIQmZqVwy2pbj0OS7x4RY5SVY3xpGXrtsKKkBNTUIp88/c+gDu1cO7weY4W08wDggUEQHu1snLyMDJ/j9GJe/U2v4kNTIhDwL15uT5Gi81MigV/ubPwMHU/xsd/9rLzdfpBCAzODAiGQ776OT2EyovG+e5rLXP+Cc4MiIRAPn5+wAGB/nh1Nj0Hz9IPSH63NLa7QIODvvfzMveDTdAMRX36O319Ovj5PMMHSEbDPzx7O3z/goWHyAYCfz3";
const RATE = 50;
const wave = Int8Array.from(atob(STACKED), (letter) => letter.charCodeAt(0));

export const CYCLE = 0.19;
export const LONG = (wave.length - 2) / RATE;

export const quake = (since: number) => {
  if (since <= 0 || since >= LONG) return 0;
  const place = since * RATE + 1;
  const low = Math.floor(place);
  const mix = place - low;
  const [a, b, c, d] = [wave[low - 1]!, wave[low]!, wave[low + 1]!, wave[low + 2] ?? 0];
  return (b + 0.5 * mix * (c - a + mix * (2 * a - 5 * b + 4 * c - d + mix * (3 * (b - c) + d - a)))) / 127;
};

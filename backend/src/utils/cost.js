// The number at the start of a text such as "1.60 Yards/Pc"; per dozen ("14.5 Yards/Dzn") is divided by 12.
export function perPiece(value) {
  const number = Number(/^\s*([\d.]+)/.exec(value ?? '')?.[1]);
  if (!Number.isFinite(number)) return null;
  return /dzn|doz/i.test(value) ? number / 12 : number;
}

// material cost of one piece: all fabrics and accessories
export function materialCost(techPack) {
  const lines = [
    ...techPack.fabrics.map((f) => (perPiece(f.consumption) ?? 0) * f.unitPrice),
    ...techPack.accessories.map((a) => (perPiece(a.quantityPerPiece) ?? 0) * a.unitPrice),
  ];
  return Math.round(lines.reduce((a, b) => a + b, 0) * 10000) / 10000;
}

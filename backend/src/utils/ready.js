// A quotation is made from finished tech packs: measurements, fabrics and accessories filled in, and approved.
import { TechPack } from '../models/orders.js';

const PARTS = ['measurements', 'fabrics', 'accessories'];
const code = (style) => style.trim().toUpperCase();

// What every style still needs, by style code. A style that is ordered again uses the tech pack it already has.
// part: the tab of the tech pack where the work is
async function problemsOf(styles) {
  const techPacks = await TechPack.find({ styleCode: { $in: styles.map(code) } })
    .select(['styleCode', 'status', ...PARTS.map((p) => `${p}._id`)].join(' ')).lean();
  const byCode = new Map(techPacks.map((t) => [t.styleCode, t]));
  const problems = new Map();
  for (const style of new Set(styles.map(code))) {
    const techPack = byCode.get(style);
    const part = techPack && PARTS.find((p) => !techPack[p]?.length);
    if (!techPack) problems.set(style, { problem: 'no tech pack' });
    else if (part) problems.set(style, { problem: `no ${part}`, part });
    else if (techPack.status !== 'Approved') problems.set(style, { problem: `not approved (${techPack.status})` });
  }
  return problems;
}

// [{ style, problem, part }] of one requirement; empty when it can be quoted
export async function openStyles(requirement) {
  const problems = await problemsOf(requirement.lines.map((l) => l.styleNo));
  return [...problems].map(([style, p]) => ({ style, ...p }));
}

export async function readyForQuotation(requirements) {
  const problems = await problemsOf(requirements.flatMap((r) => r.lines.map((l) => l.styleNo)));
  return requirements.filter((r) => r.lines.length && !r.lines.some((l) => problems.has(code(l.styleNo))));
}

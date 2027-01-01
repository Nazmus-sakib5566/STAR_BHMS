const PAGE_SIZE = 25;

// A text filter for the Search box: part of any of these fields, capital or small letters.
export function searchFilter(search, fields) {
  const words = typeof search === 'string' ? search.trim().slice(0, 100) : '';
  if (!words) return {};
  const pattern = { $regex: words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  return { $or: fields.map((f) => ({ [f]: pattern })) };
}

export async function listPage(Model, filter, sort, page, populate = []) {
  const total = await Model.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(pages, Math.max(1, Number.parseInt(page, 10) || 1));
  const items = await Model.find(filter).sort(sort).collation({ locale: 'en', strength: 2 })
    .populate(populate)
    .skip((current - 1) * PAGE_SIZE).limit(PAGE_SIZE);
  return { items, total, page: current, pages };
}

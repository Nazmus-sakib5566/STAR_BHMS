// Business dates are stored as midnight UTC of the calendar day; this is today's date in that form.
export function today() {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

// for messages
export const shortDate = (d) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const addDays = (date, days) => new Date(date.getTime() + days * 86400000);

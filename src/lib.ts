import { createClient } from '@supabase/supabase-js';
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = url && key ? createClient(url, key) : null;
export type Wish = { id: string; guest_name: string; message: string; created_at: string };
export function anonymousId() {
  const key = 'wedding-anonymous-id';
  let id = localStorage.getItem(key);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(key, id); }
  return id;
}
export function calendarFile(title: string, dateISO: string) {
  const compact = dateISO.replaceAll('-', '');
  const next = new Date(`${dateISO}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const nextCompact = next.toISOString().slice(0, 10).replaceAll('-', '');
  const body = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Wedding Invitation//EN','BEGIN:VEVENT',`UID:${compact}-wedding@invitation`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,`DTSTART;VALUE=DATE:${compact}`,`DTEND;VALUE=DATE:${nextCompact}`,`SUMMARY:${title}`,'END:VEVENT','END:VCALENDAR'].join('\r\n');
  const href = URL.createObjectURL(new Blob([body], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a'); a.href = href; a.download = 'wedding.ics'; a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

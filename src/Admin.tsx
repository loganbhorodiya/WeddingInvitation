import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, type Wish } from './lib';
import { wedding } from './config';
import './admin.css';

type Day = { day: string; count: number };
type Snapshot = { totalLikes: number; totalWishes: number; totalVisits: number; uniqueVisitors: number; opened: number; curtain: number; todayWishes: number; todayLikes: number; yesterdayLikes: number; last7Likes: number; rsvpResponses: number; dailyLikes: Day[]; dailyVisits: Day[]; likeHistory: string[] };
const sections = ['Dashboard', 'Guest Wishes', 'Likes Analytics', 'Visitors', 'Export Data'] as const;
type Section = typeof sections[number];
const empty: Snapshot = { totalLikes: 0, totalWishes: 0, totalVisits: 0, uniqueVisitors: 0, opened: 0, curtain: 0, todayWishes: 0, todayLikes: 0, yesterdayLikes: 0, last7Likes: 0, rsvpResponses: 0, dailyLikes: [], dailyVisits: [], likeHistory: [] };
const dateFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
const dateText = (value: string) => dateFormat.format(new Date(value));
const timeText = (value: string) => timeFormat.format(new Date(value)).toUpperCase();
const startOfIstDay = (day: string) => new Date(`${day}T00:00:00+05:30`).toISOString();
const nextIstDay = (day: string) => new Date(new Date(`${day}T00:00:00+05:30`).getTime() + 86400000).toISOString();
function AnimatedNumber({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const start = shown, begin = performance.now(), duration = 550;
    let frame = 0;
    const tick = (now: number) => { const progress = Math.min(1, (now - begin) / duration); setShown(Math.round(start + (value - start) * (1 - (1 - progress) ** 3))); if (progress < 1) frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown.toLocaleString('en-IN')}</>;
}
function Chart({ data, label }: { data: Day[]; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map(item => item.count));
  return <div className="admin-chart" role="img" aria-label={`${label}: ${data.map(x => `${x.day} ${x.count}`).join(', ')}`}>
    <div className="chart-bars">{data.map((item, index) => <button key={item.day} className={active === index ? 'chart-bar selected' : 'chart-bar'} onFocus={() => setActive(index)} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)} style={{ height: `${Math.max(5, item.count / max * 100)}%` }} title={`${dateText(item.day + 'T00:00:00+05:30')}: ${item.count}`} aria-label={`${item.day}: ${item.count}`} />)}</div>
    <div className="chart-axis"><span>{data[0]?.day ?? ''}</span><span>{active === null ? 'Last 14 days' : `${data[active]?.day}: ${data[active]?.count}`}</span><span>{data.at(-1)?.day ?? ''}</span></div>
  </div>;
}
function csvCell(value: string | number) { return `"${String(value).replaceAll('"', '""')}"`; }
export default function Admin() {
  const [section, setSection] = useState<Section>('Dashboard');
  const [snapshot, setSnapshot] = useState<Snapshot>(empty);
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [wishCount, setWishCount] = useState(0);
  const [search, setSearch] = useState('');
  const [day, setDay] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(0);
  const [selectedWish, setSelectedWish] = useState<Wish | null>(null);
  const [status, setStatus] = useState(supabase ? 'Connecting to live data…' : 'Supabase is not configured. Add the project URL and anon key to see live data.');
  const [ready, setReady] = useState(false);
  const pageSize = 10;
  const refresh = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.rpc('dashboard_snapshot', { p_invitation_id: wedding.invitationId });
    if (error) setStatus(`Dashboard data unavailable: ${error.message}. Run the admin SQL migration.`);
    else { setSnapshot(data as Snapshot); setStatus('Live database data'); setReady(true); }
  }, []);
  const loadWishes = useCallback(async () => {
    if (!supabase) return;
    let query = supabase.from('dashboard_wishes').select('id,guest_name,message,created_at', { count: 'exact' }).eq('invitation_id', wedding.invitationId);
    if (search.trim()) query = query.ilike('guest_name', `%${search.trim().replaceAll('%', '\\%').replaceAll('_', '\\_')}%`);
    if (day) query = query.gte('created_at', startOfIstDay(day)).lt('created_at', nextIstDay(day));
    const { data, count, error } = await query.order('created_at', { ascending: sort === 'oldest' }).range(page * pageSize, page * pageSize + pageSize - 1);
    if (error) setStatus(`Wishes unavailable: ${error.message}`);
    else { setWishes(data ?? []); setWishCount(count ?? 0); }
  }, [search, day, sort, page]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { void loadWishes(); }, [loadWishes]);
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    const channel = client.channel(`wedding-dashboard:${wedding.invitationId}`).on('broadcast', { event: 'changed' }, () => { void refresh(); void loadWishes(); }).subscribe();
    const poll = window.setInterval(() => { void refresh(); void loadWishes(); }, 15000);
    return () => { clearInterval(poll); void client.removeChannel(channel); };
  }, [refresh, loadWishes]);
  const cards = useMemo(() => [
    ['Total Likes', snapshot.totalLikes, '♥'], ['Total Wishes', snapshot.totalWishes, '✉'], ['Total Visitors', snapshot.totalVisits, '◈'],
    ["Today's Wishes", snapshot.todayWishes, '✦'], ["Today's Likes", snapshot.todayLikes, '♡'], ['Total RSVP Responses', snapshot.rsvpResponses, '❖']
  ] as const, [snapshot]);
  const exportWishes = async () => {
    if (!supabase) return;
    const all: Wish[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('dashboard_wishes').select('id,guest_name,message,created_at').eq('invitation_id', wedding.invitationId).order('created_at', { ascending: false }).range(from, from + 999);
      if (error) { setStatus(`Export failed: ${error.message}`); return; }
      all.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    const lines = [['Serial Number','Guest Name','Wedding Wish','Date (IST)','Time (IST)'].map(csvCell).join(','), ...all.map((w,i) => [i+1,w.guest_name,w.message,dateText(w.created_at),timeText(w.created_at)].map(csvCell).join(','))];
    const blob = new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = 'kunal-bhawana-wishes.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="admin-shell">
    <aside className="admin-sidebar"><div className="admin-mark">K <span>&</span> B</div><p className="admin-eyebrow">Wedding administration</p><nav aria-label="Dashboard navigation">{sections.map(item => <button key={item} className={section === item ? 'active' : ''} onClick={() => setSection(item)}>{item}</button>)}<a href="/">View Invitation ↗</a></nav><p className="admin-sidefoot">11 February 2027<br/>Kunal & Bhawana</p></aside>
    <main className={ready ? 'admin-main ready' : 'admin-main'}><header className="admin-header"><div><p className="admin-eyebrow">Kunal & Bhawana · Wedding invitation</p><h1>{section}</h1></div><span className="live-pill">● {status}</span></header>
      {!ready && <section className="admin-panel setup-panel">{status}</section>}
      {section === 'Dashboard' && <><div className="stats-grid">{cards.map(([name,value,icon]) => <article className="stat-card" key={name}><span className="stat-icon">{icon}</span><p>{name}</p><strong><AnimatedNumber value={value}/></strong></article>)}</div><div className="admin-two"><section className="admin-panel"><div className="panel-title"><h2>Daily likes</h2><span>Last 14 days · IST</span></div><Chart data={snapshot.dailyLikes} label="Daily likes"/></section><section className="admin-panel"><div className="panel-title"><h2>Daily visitors</h2><span>Last 14 days · IST</span></div><Chart data={snapshot.dailyVisits} label="Daily visits"/></section></div></>}
      {section === 'Guest Wishes' && <section className="admin-panel"><div className="panel-title"><div><p className="admin-eyebrow">Messages from your guests</p><h2>Guest wishes <small>({wishCount})</small></h2></div><button className="gold-button" onClick={exportWishes} disabled={!supabase}>Export all CSV</button></div><div className="wish-filters"><label>Search by name<input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} placeholder="Guest name" /></label><label>Filter date<input type="date" value={day} onChange={e => { setDay(e.target.value); setPage(0); }}/></label><label>Sort<select value={sort} onChange={e => { setSort(e.target.value as 'newest'|'oldest'); setPage(0); }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label></div><div className="table-scroll"><table><thead><tr><th>No.</th><th>Guest Name</th><th>Wedding Wish</th><th>Date</th><th>Time</th></tr></thead><tbody>{wishes.map((wish,i) => <tr key={wish.id}><td>{page*pageSize+i+1}</td><td>{wish.guest_name}</td><td><button className="message-link" onClick={() => setSelectedWish(wish)}>{wish.message.length > 85 ? wish.message.slice(0,85)+'…' : wish.message}</button></td><td>{dateText(wish.created_at)}</td><td>{timeText(wish.created_at)}</td></tr>)}</tbody></table>{!wishes.length && <p className="empty-state">No wishes match these filters.</p>}</div><div className="pagination"><span>Page {page+1} of {Math.max(1,Math.ceil(wishCount/pageSize))}</span><div><button onClick={() => setPage(p => Math.max(0,p-1))} disabled={page===0}>Previous</button><button onClick={() => setPage(p => p+1)} disabled={(page+1)*pageSize>=wishCount}>Next</button></div></div></section>}
      {section === 'Likes Analytics' && <><div className="stats-grid four">{[['Total likes',snapshot.totalLikes],['Today',snapshot.todayLikes],['Yesterday',snapshot.yesterdayLikes],['Last 7 days',snapshot.last7Likes]].map(([name,value]) => <article className="stat-card" key={name}><p>{name}</p><strong><AnimatedNumber value={Number(value)}/></strong></article>)}</div><section className="admin-panel"><div className="panel-title"><h2>Daily likes</h2><span>Last 14 days · IST</span></div><Chart data={snapshot.dailyLikes} label="Daily likes"/></section><section className="admin-panel"><div className="panel-title"><h2>Likes history</h2><span>Most recent 100 · timestamps only</span></div><div className="history-grid">{snapshot.likeHistory.map((time,i) => <div key={`${time}-${i}`}><span>#{i+1}</span><strong>{dateText(time)}</strong><span>{timeText(time)}</span></div>)}</div>{!snapshot.likeHistory.length && <p className="empty-state">No active likes yet.</p>}</section></>}
      {section === 'Visitors' && <><div className="stats-grid four">{[['Page visits',snapshot.totalVisits],['Estimated unique visitors',snapshot.uniqueVisitors],['Invitation openings',snapshot.opened],['Curtain interactions',snapshot.curtain]].map(([name,value]) => <article className="stat-card" key={name}><p>{name}</p><strong><AnimatedNumber value={Number(value)}/></strong></article>)}</div><section className="admin-panel"><div className="panel-title"><h2>Daily visitors</h2><span>Last 14 days · IST</span></div><Chart data={snapshot.dailyVisits} label="Daily visits"/></section><p className="privacy-note">Unique visitors are estimated from anonymous browser IDs. No IP addresses or location data are collected by this site.</p></>}
      {section === 'Export Data' && <section className="admin-panel export-panel"><span className="export-symbol">✉</span><h2>Keep every heartfelt message</h2><p>Download all guest wishes as a CSV file with Indian Standard Time dates and times.</p><button className="gold-button" onClick={exportWishes} disabled={!supabase}>Export all wishes to CSV</button><small>{snapshot.totalWishes.toLocaleString('en-IN')} wishes available</small></section>}
    </main>
    {selectedWish && <div className="admin-modal-backdrop" onMouseDown={e => { if (e.target===e.currentTarget) setSelectedWish(null); }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="message-title"><button className="modal-x" onClick={() => setSelectedWish(null)} aria-label="Close message">×</button><p className="admin-eyebrow">Wedding wish</p><h2 id="message-title">From {selectedWish.guest_name}</h2><p>{selectedWish.message}</p><small>{dateText(selectedWish.created_at)} · {timeText(selectedWish.created_at)} IST</small></section></div>}
  </div>;
}

import { FormEvent, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import PearlCurtain from './PearlCurtain';
import { wedding } from './config';
import { anonymousId, calendarFile, supabase, type Wish } from './lib';
import './ornaments.css';

const formatDate = new Intl.DateTimeFormat('en-GB', { timeZone: wedding.timezone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dateParts = formatDate.formatToParts(new Date(`${wedding.dateISO}T06:30:00Z`));
const part = (name: string) => dateParts.find(item => item.type === name)?.value ?? '';
const weddingMoment = new Date(`${wedding.dateISO}T00:00:00+05:30`).getTime();
function countdown() {
  let seconds = Math.max(0, Math.floor((weddingMoment - Date.now()) / 1000));
  const days = Math.floor(seconds / 86400); seconds %= 86400;
  const hours = Math.floor(seconds / 3600); seconds %= 3600;
  const minutes = Math.floor(seconds / 60); seconds %= 60;
  return { days, hours, minutes, seconds };
}
const likedKey = `wedding-liked-${wedding.invitationId}`;
function App() {
  const [open, setOpen] = useState(false);
  const [wishModal, setWishModal] = useState(false);
  const [liked, setLiked] = useState(() => localStorage.getItem(likedKey) === '1');
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [heartCount, setHeartCount] = useState(0);
  const [hearts, setHearts] = useState<number[]>([]);
  const [clock, setClock] = useState(countdown);
  const [notice, setNotice] = useState('');
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(matchMedia('(prefers-reduced-motion: reduce)').matches);
  const audio = useRef<HTMLAudioElement>(null);
  const card = useRef<HTMLElement>(null);
  const hasReacted = useRef(false);
  const visitId = useRef<string | null>(null);
  const visitReady = useRef<PromiseLike<unknown> | null>(null);
  const curtainRecorded = useRef(false);

  useEffect(() => {
    const player = audio.current;
    if (!player) return;
    player.volume = 0.28;
    let started = false;
    const stopRetrying = () => {
      document.removeEventListener('pointerdown', startMusic);
      document.removeEventListener('keydown', startMusic);
    };
    const startMusic = () => {
      if (started) return;
      if (!player.paused) {
        started = true;
        setMusicPlaying(true);
        stopRetrying();
        return;
      }
      void player.play().then(() => {
        started = true;
        setMusicPlaying(true);
        stopRetrying();
      }).catch(() => { /* A first guest interaction can unlock browser playback. */ });
    };
    const onPlay = () => { started = true; setMusicPlaying(true); stopRetrying(); };
    player.addEventListener('play', onPlay);
    startMusic();
    document.addEventListener('pointerdown', startMusic);
    document.addEventListener('keydown', startMusic);
    return () => {
      stopRetrying();
      player.removeEventListener('play', onPlay);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setClock(countdown()), 1000);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const changed = () => setReducedMotion(motion.matches);
    motion.addEventListener('change', changed);
    return () => { clearInterval(timer); motion.removeEventListener('change', changed); };
  }, []);
  useEffect(() => {
    if (!supabase) return;
    const id = crypto.randomUUID();
    visitId.current = id;
    visitReady.current = supabase.from('visitors').insert({ id, invitation_id: wedding.invitationId, anonymous_id: anonymousId() }).then(result => result);
  }, []);
  const markVisit = (event: 'curtain' | 'opened') => {
    if (!supabase || !visitId.current) return;
    const id = visitId.current, client = supabase;
    void visitReady.current?.then(() => client.rpc('mark_visitor_event', { p_visit_id: id, p_anonymous_id: anonymousId(), p_event: event }));
  };
  useEffect(() => {
    if (!supabase) {
      try { setWishes(JSON.parse(localStorage.getItem('wedding-wishes') || '[]')); setHeartCount(Number(localStorage.getItem('wedding-hearts') || 0)); } catch { /* Ignore corrupt preview data. */ }
      return;
    }
    void supabase.from('wishes').select('id,guest_name,message,created_at').eq('invitation_id', wedding.invitationId).order('created_at', { ascending: false }).limit(50).then(({ data }) => { if (data) setWishes(data); });
    void supabase.rpc('dashboard_snapshot', { p_invitation_id: wedding.invitationId }).then(({ data }) => setHeartCount(Number(data?.totalLikes ?? 0)));
    void supabase.rpc('has_liked', { p_invitation_id: wedding.invitationId, p_anonymous_id: anonymousId() }).then(({ data }) => {
      setLiked(Boolean(data)); localStorage.setItem(likedKey, data ? '1' : '0');
    });
    const client = supabase;
    const channel = client.channel(`wedding-dashboard:${wedding.invitationId}`).on('broadcast', { event: 'changed' }, () => {
      void client.rpc('dashboard_snapshot', { p_invitation_id: wedding.invitationId }).then(({ data }) => setHeartCount(Number(data?.totalLikes ?? 0)));
    }).subscribe();
    return () => { void client.removeChannel(channel); };
  }, []);
  useEffect(() => {
    if (!open || !card.current) return;
    const elements = card.current.querySelectorAll('[data-reveal]');
    gsap.fromTo(elements, { opacity: 0, y: reducedMotion ? 0 : 18 }, { opacity: 1, y: 0, duration: reducedMotion ? 0 : .8, stagger: reducedMotion ? 0 : .13, delay: reducedMotion ? 0 : .55, ease: 'power2.out' });
  }, [open, reducedMotion]);

  const showNotice = (message: string) => { setNotice(message); setTimeout(() => setNotice(''), 4500); };
  const openCard = () => {
    setOpen(true); markVisit('opened');
    if (audio.current) { audio.current.volume = 0.28; void audio.current.play().then(() => setMusicPlaying(true)).catch(() => {}); }
    setTimeout(() => document.getElementById('invite-heading')?.focus(), 1350);
  };
  const replay = () => { setOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const sendWish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const guest_name = String(data.get('name') || '').trim().slice(0, 80);
    const message = String(data.get('message') || '').trim().slice(0, 500);
    if (!guest_name || !message) return;
    if (supabase) {
      const result = await supabase.from('wishes').insert({ invitation_id: wedding.invitationId, guest_name, message }).select('id,guest_name,message,created_at').single();
      if (result.error) { showNotice('Wish could not be sent. Please try again.'); return; }
      setWishes(current => [result.data, ...current]);
      showNotice('Thankyou for your warm wish');
    } else {
      const next = [{ id: crypto.randomUUID(), guest_name, message, created_at: new Date().toISOString() }, ...wishes];
      setWishes(next); localStorage.setItem('wedding-wishes', JSON.stringify(next));
      showNotice('Thankyou for your warm wish');
    }
    form.reset();
  };
  const react = async () => {
    if (hasReacted.current) return;
    hasReacted.current = true;
    if (supabase) {
      const { data, error } = await supabase.rpc('set_like', { p_invitation_id: wedding.invitationId, p_anonymous_id: anonymousId(), p_active: !liked });
      if (error) { showNotice('Like could not be saved.'); hasReacted.current = false; return; }
      setLiked(Boolean(data));
    } else {
      localStorage.setItem('wedding-hearts', String(Math.max(0, heartCount + (liked ? -1 : 1))));
      setLiked(!liked);
    }
    setHeartCount(current => Math.max(0, current + (liked ? -1 : 1)));
    localStorage.setItem(likedKey, liked ? '0' : '1');
    if (!liked) { const id = Date.now(); setHearts(current => [...current, id]); setTimeout(() => setHearts(current => current.filter(value => value !== id)), 1600); }
    hasReacted.current = false;
  };
  const share = async () => {
    const data = { title: wedding.title, text: `You are invited to ${wedding.title} on ${formatDate.format(new Date(`${wedding.dateISO}T06:30:00Z`))}.`, url: location.href };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(`${data.text} ${data.url}`); showNotice('Invitation link copied.'); } } catch { /* Share canceled. */ }
  };
  const toggleMusic = async () => {
    if (!audio.current) return;
    if (musicPlaying) { audio.current.pause(); setMusicPlaying(false); }
    else { try { audio.current.volume = 0.28; await audio.current.play(); setMusicPlaying(true); } catch { showNotice('Music could not be played.'); } }
  };

  return <main className={open ? 'experience opened' : 'experience'}>
    <div className="palace" aria-hidden="true" />
    <div className="gold-dust" aria-hidden="true" />
    <div className="intro-copy" aria-hidden={open}>
      <p className="overline">You are invited</p>
      <h1>{wedding.groom}<span>Weds</span>{wedding.bride}</h1>
    </div>
    <PearlCurtain open={open} reducedMotion={reducedMotion} onInteract={() => { if (!curtainRecorded.current) { curtainRecorded.current = true; markVisit('curtain'); } }} />
    {!open && <div className="opening-controls"><p>Let the pearls dance with your touch</p><button className="royal-button" onClick={openCard}>Swipe, then tap to open</button></div>}
    <section className="invitation-content" aria-hidden={!open}>
      <div className="bell bell-left" aria-hidden="true">🔔</div><div className="bell bell-right" aria-hidden="true">🔔</div>
      <article className="royal-card" ref={card}>
        <div className="card-border">
          <div className="lotus" data-reveal>✿</div>
          <p className="ganesh" data-reveal>॥ श्री गणेशाय नमः ॥</p>
          <p className="save-date" data-reveal>Save the Date</p>
          <h2 id="invite-heading" tabIndex={-1} data-reveal>{wedding.groom}<em>Weds</em>{wedding.bride}</h2>
          <p className="card-script" data-reveal>Two hearts, one beautiful journey.</p>
          <p className="invitation-verse" data-reveal>Together with our families,<br/>we joyfully invite you to celebrate<br/>the beginning of our forever.</p>
          <div className="date-rule" data-reveal><span>{part('month').toUpperCase()}</span><div><small>{part('weekday').toUpperCase()}</small><strong>{part('day')}</strong><small>{part('year')}</small></div></div>
          <p className="invitation-verse" data-reveal>Your presence and blessings<br/>will make our celebration complete.</p>
          <p className="signature" data-reveal>With Love,<br/><b>{wedding.groom} &amp; {wedding.bride}</b></p>
          <div className="peacocks" aria-hidden="true"><img src={`${import.meta.env.BASE_URL}assets/peacock-small.png`} alt=""/><img src={`${import.meta.env.BASE_URL}assets/peacock-small.png`} alt=""/></div>
        </div>
      </article>
      <div className="rose-petals" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <span key={i} style={{ '--i': i } as React.CSSProperties}>❧</span>)}</div>
      <div className="countdown" aria-label="Wedding countdown"><p>Until we say forever</p><div>{Object.entries(clock).map(([label, value]) => <div key={label}><strong>{String(value).padStart(2, '0')}</strong><small>{label}</small></div>)}</div></div>
      <div className="guest-actions">
        <button onClick={() => setWishModal(true)}>✉ <span>Send a wish</span></button>
        <button className="heart-button" onClick={react} aria-pressed={liked} aria-label={`${liked ? 'Remove your like' : 'Like this invitation'}. ${heartCount} likes`}>♥ <span>{heartCount}{liked ? ' · Liked' : ''}</span></button>
        <button onClick={() => calendarFile(wedding.title, wedding.dateISO)}>▣ <span>Calendar</span></button>
        <button onClick={share}>↗ <span>Share</span></button>
        <button onClick={replay}>↶ <span>Replay</span></button>
        {wedding.musicUrl && <button onClick={toggleMusic}>{musicPlaying ? '♫ Pause' : '♫ Music'}</button>}
      </div>
      {wedding.venue && <section className="venue"><h3>The celebration</h3><p>{wedding.venue.name}<br/>{wedding.venue.address}</p><a href={wedding.venue.mapsUrl} target="_blank" rel="noreferrer">Get directions</a></section>}
      <footer>{wedding.title} · {part('day')} {part('month')} {part('year')}</footer>
    </section>
    {hearts.map(id => <span className="floating-heart" key={id} aria-hidden="true">♥</span>)}
    {notice && <div className="toast" role="status">{notice}</div>}
    {wedding.musicUrl && <audio ref={audio} src={wedding.musicUrl} loop preload="auto" autoPlay />}
    {wishModal && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setWishModal(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="wish-title"><button className="modal-close" onClick={() => setWishModal(false)} aria-label="Close">×</button><div className="lotus">✿</div><h2 id="wish-title">Your wishes</h2><form onSubmit={sendWish}><label>Your name<input name="name" maxLength={80} required /></label><label>Your wedding wish<textarea name="message" maxLength={500} rows={3} required /></label><button className="royal-button">Send your wish</button></form><div className="wish-list">{wishes.length ? wishes.map(wish => <blockquote key={wish.id}><p>{wish.message}</p><cite>— {wish.guest_name}</cite></blockquote>) : <p>Be the first to leave a wish.</p>}</div></section></div>}
  </main>;
}
export default App;

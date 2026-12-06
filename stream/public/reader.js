const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

for (const note of document.querySelectorAll('.voice-note')) {
  const audio = note.querySelector('audio'), player = note.querySelector('.audio-player');
  const button = player.querySelector('.audio-play'), seek = player.querySelector('.audio-seek'), time = player.querySelector('.audio-clock');
  player.hidden = false; audio.controls = false;
  const update = () => {
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.value = duration ? audio.currentTime / duration * 1000 : 0;
    time.textContent = `${clock(audio.currentTime)} / ${duration ? clock(duration) : '—'}`;
  };
  button.addEventListener('click', async () => {
    if (!audio.paused) return audio.pause();
    document.querySelectorAll('.voice-note audio').forEach(other => { if (other !== audio) other.pause(); });
    try { await audio.play(); } catch { time.textContent = 'Cannot play'; }
  });
  audio.addEventListener('play', () => { button.textContent = 'Ⅱ'; button.setAttribute('aria-label', 'Pause audio'); });
  audio.addEventListener('pause', () => { button.textContent = '▶'; button.setAttribute('aria-label', 'Play audio'); });
  audio.addEventListener('loadedmetadata', update); audio.addEventListener('timeupdate', update);
  seek.addEventListener('input', () => { if (Number.isFinite(audio.duration)) audio.currentTime = seek.value / 1000 * audio.duration; });
  update();
}

function scatterConfetti(line) {
  const anchor = document.createElement('span');
  anchor.className = 'geometry-confetti';
  anchor.setAttribute('aria-hidden', 'true');
  line.append(anchor);

  const colours = ['var(--link)', 'var(--muted)', 'var(--ink)'];
  const count = 9;
  const flights = [];
  for (let i = 0; i < count; i++) {
    const fleck = document.createElement('i');
    anchor.append(fleck);
    const angle = (-155 + i * 17) * Math.PI / 180;
    const radius = 16 + (i * 7) % 13;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    const spin = (i % 2 ? 1 : -1) * (50 + i * 13);
    const colour = colours[i % colours.length];
    const flight = fleck.animate([
      { transform: 'scale(.35)', opacity: 0, backgroundColor: colour },
      { opacity: 0.85, offset: 0.12 },
      { transform: `translate(${x}px, ${y}px) rotate(${spin}deg)`, opacity: 0.8, offset: 0.62 },
      { transform: `translate(${x * 1.22}px, ${y + 9}px) rotate(${spin * 1.65}deg)`, opacity: 0, backgroundColor: colour }
    ], { duration: 820 + (i % 3) * 60, easing: 'ease-out' });
    flights.push(flight.finished);
  }
  Promise.allSettled(flights).then(() => anchor.remove());
}

const milestone = document.querySelector('#entry-20261206-1153 .message');
if (milestone && 'IntersectionObserver' in window) {
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const line = entry.target;
      observer.unobserve(line);
      if (!motion.matches) continue;
      scatterConfetti(line);
    }
  }, { threshold: 0.9 });
  for (const line of [milestone.firstElementChild, milestone.lastElementChild]) {
    if (line?.matches('p')) observer.observe(line);
  }
}

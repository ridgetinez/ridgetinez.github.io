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

const milestone = document.querySelector('#entry-20261206-1153 .message');
if (milestone && 'IntersectionObserver' in window) {
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const line = entry.target;
      observer.unobserve(line);
      if (!motion.matches) continue;
      const opening = line === milestone.firstElementChild;
      line.animate([
        { transform: opening ? 'translateY(3px)' : 'translateX(-3px)', opacity: 0.76 },
        { transform: opening ? 'translateY(-1px)' : 'translateX(0)', opacity: 1, offset: 0.7 },
        { transform: 'none', opacity: 1 }
      ], { duration: opening ? 780 : 650, easing: 'ease-out' });
    }
  }, { threshold: 0.9 });
  for (const line of [milestone.firstElementChild, milestone.lastElementChild]) {
    if (line?.matches('p')) observer.observe(line);
  }
}

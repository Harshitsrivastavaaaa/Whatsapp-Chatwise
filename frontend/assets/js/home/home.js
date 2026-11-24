// Home page behaviour. Every effect is optional: without it the page still reads top to bottom.
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

document.getElementById('footerYear').textContent = new Date().getFullYear();
if (window.lucide) lucide.createIcons();

// --- Mobile menu ---
const menuBtn = document.getElementById('homeMenuBtn');
const mobileMenu = document.getElementById('homeMobileMenu');

function setMenu(open) {
  mobileMenu.classList.toggle('open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
}

menuBtn.addEventListener('click', () => setMenu(!mobileMenu.classList.contains('open')));
mobileMenu.addEventListener('click', (e) => {
  if (e.target.closest('a')) setMenu(false);
});

// --- Navbar: logo ring shows page progress, the lamp shows where you are ---
const nav = document.querySelector('.site-nav');
const siteLinks = document.getElementById('siteLinks');
const lamp = document.getElementById('navLamp');
const navLinks = [...siteLinks.querySelectorAll('a')];

function moveLamp(link) {
  lamp.classList.toggle('on', Boolean(link));
  if (!link) return;
  lamp.style.width = `${link.offsetWidth}px`;
  lamp.style.transform = `translateX(${link.offsetLeft}px)`;
}

const activeLink = () => navLinks.find((link) => link.classList.contains('active'));

function setActive(link) {
  navLinks.forEach((item) => item.classList.toggle('active', item === link));
  if (!siteLinks.matches(':hover')) moveLamp(link);
}

function onScroll() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  nav.style.setProperty('--progress', `${max > 0 ? (window.scrollY / max) * 100 : 0}%`);
  nav.classList.toggle('scrolled', window.scrollY > 40);
  if (window.scrollY < 200) setActive(null);
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

navLinks.forEach((link) => link.addEventListener('pointerenter', () => moveLamp(link)));
siteLinks.addEventListener('pointerleave', () => moveLamp(activeLink()));
// The capsule changes width as it shrinks, so the lamp has to be measured again
nav.addEventListener('transitionend', () => moveLamp(activeLink()));
window.addEventListener('resize', () => moveLamp(activeLink()));

const spy = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      setActive(navLinks.find((link) => link.getAttribute('href') === `#${entry.target.id}`) || null);
    }
  },
  { rootMargin: '-45% 0px -50% 0px' }
);
document.querySelectorAll('main section').forEach((section) => spy.observe(section));

// --- Reveal on scroll ---
const revealTargets = document.querySelectorAll('.section-head, .feature, .steps li, .privacy > *, .faq, .playground, .cta-inner');
if (reduceMotion) {
  revealTargets.forEach((el) => el.classList.add('in'));
} else {
  const reveal = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in');
        reveal.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px' }
  );
  revealTargets.forEach((el, index) => {
    el.classList.add('reveal');
    el.style.setProperty('--delay', `${(index % 3) * 70}ms`);
    reveal.observe(el);
  });
}

// --- Feature cards follow the pointer ---
document.querySelectorAll('.feature').forEach((card) => {
  card.addEventListener('pointermove', (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    card.style.setProperty('--my', `${e.clientY - rect.top}px`);
  });
});

// --- Hero mockup leans gently toward the pointer ---
const heroStage = document.getElementById('heroStage');
if (!reduceMotion && window.matchMedia('(hover: hover)').matches) {
  document.querySelector('.hero').addEventListener('pointermove', (e) => {
    const x = e.clientX / window.innerWidth - 0.5;
    const y = e.clientY / window.innerHeight - 0.5;
    heroStage.style.setProperty('--rx', `${(-y * 3).toFixed(2)}deg`);
    heroStage.style.setProperty('--ry', `${(x * 4).toFixed(2)}deg`);
  });
}

// --- Chat helpers ---
function addBubble(chat, side, text, note, draft) {
  const bubble = document.createElement('div');
  bubble.className = `demo-msg ${side}${draft ? ' draft' : ''} pop`;
  bubble.textContent = text;
  if (note) {
    const small = document.createElement('small');
    small.textContent = note;
    bubble.append(small);
  }
  chat.append(bubble);
  chat.scrollTop = chat.scrollHeight;
  return bubble;
}

function addTyping(chat) {
  const typing = document.createElement('div');
  typing.className = 'demo-msg out typing pop';
  typing.innerHTML = '<span class="typing-dots" aria-label="Typing"><i></i><i></i><i></i></span>';
  chat.append(typing);
  chat.scrollTop = chat.scrollHeight;
  return typing;
}

// --- Hero: the example chat plays itself, only while it's on screen ---
const heroChat = document.getElementById('heroChat');
const heroScript = [...heroChat.querySelectorAll('.demo-msg')].map((el) => ({
  side: el.classList.contains('in') ? 'in' : 'out',
  draft: el.classList.contains('draft'),
  text: el.firstChild.textContent,
  note: el.querySelector('small')?.textContent
}));

let heroVisible = true;
new IntersectionObserver(([entry]) => {
  heroVisible = entry.isIntersecting;
}).observe(heroChat);

async function playHero() {
  heroChat.style.minHeight = `${heroChat.offsetHeight}px`;
  while (true) {
    heroChat.replaceChildren();
    for (const step of heroScript) {
      while (!heroVisible) await wait(400);
      if (step.side === 'in') {
        await wait(900);
        addBubble(heroChat, 'in', step.text);
      } else {
        await wait(350);
        const typing = addTyping(heroChat);
        await wait(step.note?.startsWith('Keyword') ? 500 : 1300);
        typing.remove();
        addBubble(heroChat, 'out', step.text, step.note, step.draft);
      }
    }
    await wait(4500);
  }
}
if (!reduceMotion) playHero();

// --- Playground: a pretend version of the tool's decision path ---
const playChat = document.getElementById('playChat');
const playSteps = [...document.querySelectorAll('#playSteps li')];
const playInput = document.getElementById('playInput');
const HINGLISH = /\b(hai|hoon|kya|kab|kaise|kal|aaj|bhai|yaar|nahi|haan|tum|aap|milne|sakta|karna|paise)\b/i;
let playRun = 0;

function decide(raw) {
  const text = raw.trim().toLowerCase();
  if (/^(hi|hello|hey)[!. ]*$/.test(text)) {
    return { path: 'rule', reply: 'Hey there! How can I help you today?', note: 'Keyword rule · instant' };
  }
  if (HINGLISH.test(text)) {
    return { path: 'draft', reply: 'Haan, thodi der mein confirm karke batata hoon.', note: 'Offline AI · draft for your approval' };
  }
  if (/\b(open|hours|time|timing|when)\b/.test(text)) {
    return { path: 'ai', reply: "We're open 10am to 6pm, Monday to Friday.", note: 'Offline AI · from your facts' };
  }
  if (/\b(price|cost|discount|rate|charge)\b/.test(text)) {
    return { path: 'draft', reply: "Thanks for asking! I'll check and get back to you soon.", note: 'Offline AI · draft for your approval' };
  }
  return { path: 'ai', reply: "Thanks for your message! I'll get back to you soon.", note: 'Offline AI · no matching fact, so it stays general' };
}

function setStep(name, state) {
  const step = playSteps.find((el) => el.dataset.step === name);
  step.classList.remove('active', 'done', 'skipped');
  if (state) step.classList.add(state);
}

async function runPlayground(text) {
  const run = ++playRun;
  const stale = () => run !== playRun;
  const pause = (ms) => wait(reduceMotion ? 0 : ms);
  const result = decide(text);

  playChat.querySelector('.play-empty')?.remove();
  playSteps.forEach((el) => el.classList.remove('active', 'done', 'skipped'));
  addBubble(playChat, 'in', text);

  setStep('filter', 'active');
  await pause(450);
  if (stale()) return;
  setStep('filter', 'done');
  setStep('rule', 'active');
  await pause(500);
  if (stale()) return;

  if (result.path === 'rule') {
    setStep('rule', 'done');
    setStep('ai', 'skipped');
  } else {
    setStep('rule', 'skipped');
    setStep('ai', 'active');
    const typing = addTyping(playChat);
    await pause(1400);
    typing.remove();
    if (stale()) return;
    setStep('ai', 'done');
  }

  setStep('send', 'active');
  await pause(300);
  if (stale()) return;
  addBubble(playChat, 'out', result.reply, result.note, result.path === 'draft');
  setStep('send', 'done');
}

document.getElementById('playChips').addEventListener('click', (e) => {
  const chip = e.target.closest('.play-chip');
  if (chip) runPlayground(chip.textContent);
});

document.getElementById('playForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = playInput.value.trim();
  if (!text) return;
  playInput.value = '';
  runPlayground(text);
});

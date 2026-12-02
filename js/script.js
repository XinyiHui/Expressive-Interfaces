// ==========================================
// 01. Dessert menu data
// ==========================================

const menu = [
  ['Strawberry Roll Cake', 9,
    'Strawberries & whipped cream'],

  ['Chocolate Roll Cake', 9,
    'Chocolate sponge & cream'],

  ['Caramel Pudding', 8,
    'Custard, caramel & raspberry'],

  ['Matcha Strawberry Mochi', 10,
    'Chocolate, matcha & strawberry'],

  ['Raspberry Chocolate Cake', 11,
    'Dark chocolate & berries'],

  ['Cookies & Cream Cake', 12,
    'Cookie crumbs & vanilla cream'],

  ['Strawberry Parfait', 10,
    'Berries, macarons & cream'],

  ['Mango Parfait', 10,
    'Mango & whipped cream'],

  ['Strawberry Croissant', 8,
    'Butter pastry & strawberry cream'],

  ['Vanilla Sundae', 7,
    'Vanilla & rainbow sprinkles'],

  ['Cookies & Cream Sundae', 8,
    'Cookie ice cream & chocolate sauce']

].map(([name, price, note], i) => ({
  id: `D${i + 1}`,
  name,
  price,
  note
}));


// ==========================================
// 02. Global variables
// ==========================================

const MIN = 3;
const MAX = 9;

const app = document.querySelector('#app');

const $ = id => document.getElementById(id);

const food = id => menu.find(d => d.id === id);

const money = n => `$${n.toFixed(2)}`;

const formatLikes = n => n.toLocaleString('en-US');

const randomInt = (min, max) =>
  Math.floor(Math.random() * (max - min + 1)) + min;

const remaining = () =>
  state.order.filter(d => d.status === 'active');

const total = () =>
  state.order.reduce(
    (n, d) => n + food(d.id).price,
    0
  );

let state;

let timer;
let finishTimer;
let toastTimer;

let holdTimer;
let holdFrame;
let holdButton;

let muted = false;

let commentTimer = null;
let lockTimer = null;
let reachTimer = null;

let lockAudioAttempt = 0;


// ==========================================
// 03. Audio system
// ==========================================

// sound1: Ordering desserts
// sound2: Comments and notifications
// sound3: Camera shutter
// sound4: Locked exit

const sounds = Object.fromEntries(
  [1, 2, 3].map(n => {

    const audio = new Audio(
      `./sound/sound${n}.mp3`
    );

    audio.preload = 'auto';

    audio.addEventListener('error', () => {

      if (audio.dataset.retry) return;

      audio.dataset.retry = '1';

      audio.src = `./sound/sound${n}.MP3`;

      audio.load();

    });

    return [
      n,
      {
        audio,
        buffer: null,
        loading: null
      }
    ];

  })
);

let audioContext;

const activeSounds = new Set();


// Enable audio after the user interacts.

function unlockAudio() {

  if (muted) return;

  const AudioContextClass =
    window.AudioContext ||
    window.webkitAudioContext;

  if (!AudioContextClass) return;

  try {

    audioContext ??= new AudioContextClass();

    if (audioContext.state === 'suspended') {

      audioContext.resume().catch(() => {});

    }

    for (const [n, clip] of Object.entries(sounds)) {

      if (
        !clip.loading &&
        location.protocol !== 'file:'
      ) {

        clip.loading = fetch(`./sound/sound${n}.mp3`)

          .then(response =>
            response.ok
              ? response
              : fetch(`./sound/sound${n}.MP3`)
          )

          .then(response => {

            if (!response.ok) {

              throw Error('Audio not found');

            }

            return response.arrayBuffer();

          })

          .then(data =>
            audioContext.decodeAudioData(data)
          )

          .then(buffer => {

            clip.buffer = buffer;

          })

          .catch(() => {});

      }

    }

  } catch {}

}


// Play an individual sound effect.

function playEffect(n) {

  if (muted) return;

  const clip = sounds[n];

  try {

    if (
      clip.buffer &&
      audioContext?.state === 'running'
    ) {

      const source =
        audioContext.createBufferSource();

      source.buffer = clip.buffer;

      source.connect(audioContext.destination);

      activeSounds.add(source);

      source.onended = () =>
        activeSounds.delete(source);

      source.start();

    } else {

      clip.audio.currentTime = 0;

      clip.audio.play().catch(error => {

        console.warn(
          `sound${n}.mp3:`,
          error.message
        );

      });

    }

  } catch (error) {

    console.warn(error);

  }

}


// Stop all sounds.

function stopAudio() {

  for (const source of activeSounds) {

    try {
      source.stop();
    } catch {}

  }

  activeSounds.clear();

  stopLockAudio();

  for (const { audio } of Object.values(sounds)) {

    try {

      audio.pause();

      audio.currentTime = 0;

    } catch {}

  }

}


// ==========================================
// 04. Independent horror audio
// ==========================================

function stopLockAudio() {

  lockAudioAttempt++;

  const audio = $('lockAudio');

  audio.pause();

  try {

    audio.currentTime = 0;

  } catch {}

}


function lockAudioStatus(text, failed = false) {

  state.lockSoundError = failed;

  const status = $('lockAudioStatus');

  if (status) {

    status.textContent = text;

  }

  const retry = $('retryLockSound');

  if (retry) {

    retry.hidden = !failed;

  }

}


function playLockAudio() {

  if (muted) {

    lockAudioStatus('Sound is off.');

    return;

  }

  const audio = $('lockAudio');

  const attempt = ++lockAudioAttempt;

  audio.muted = false;
  audio.volume = 1;

  try {

    audio.currentTime = 0;

  } catch {}

  if (audio.error) {

    audio.load();

  }

  lockAudioStatus('');

  const fail = error => {

    if (
      attempt !== lockAudioAttempt ||
      state.stage !== 5
    ) {

      return;

    }

    console.warn('sound4 playback:', error);

    lockAudioStatus(
      'Sound unavailable. Check sound/sound4.mp3, or retry.',
      true
    );

  };

  try {

    audio.play()

      .then(() => {

        if (
          attempt === lockAudioAttempt &&
          state.stage === 5
        ) {

          lockAudioStatus('');

        }

      })

      .catch(fail);

  } catch (error) {

    fail(error);

  }

}


$('lockAudio').addEventListener('error', () => {

  if (
    state?.stage === 5 &&
    !muted
  ) {

    lockAudioStatus(
      'Cannot load sound4. Check the file name and format.',
      true
    );

  }

});


// ==========================================
// 05. Comment and notification queue
// ==========================================

function stopComments() {

  clearTimeout(commentTimer);

  commentTimer = null;

  if (state) {

    state.feedbackQueue = [];

  }

}


function enqueueFeedback(
  text,
  isComment = false,
  start = true
) {

  state.feedbackQueue.push({
    text,
    isComment
  });

  if (
    start &&
    commentTimer === null
  ) {

    deliverComment();

  }

}


function deliverComment() {

  commentTimer = null;

  if (
    state.stage !== 4 ||
    !state.feedbackQueue.length
  ) {

    return;

  }

  const entry = state.feedbackQueue.shift();

  if (entry.isComment) {

    state.comments++;

  }

  note(entry.text);

  const element = $('liveNotices');

  if (element) {

    element.innerHTML = notices();

  }

  const count = $('commentTotal');

  if (count) {

    count.textContent = state.comments;

  }

  // Play sound2 once for every incoming message.

  playEffect(2);

  const duration =
    sounds[2].buffer?.duration ||
    sounds[2].audio.duration ||
    .5;

  commentTimer = setTimeout(
    deliverComment,
    Math.max(
      800,
      Number.isFinite(duration)
        ? duration * 1000 + 100
        : 800,
      1800 - state.infection * 10
    )
  );

}


// ==========================================
// 06. Social media messages
// ==========================================

const nudges = [
  'A little more colour would look lovely on your feed!',
  'A fuller table makes a beautiful photo.',
  'Your followers love variety. Try something new!',
  'One more dessert could complete the shot.'
];

const corrupt = [
  'MORE CONTENT REQUIRED.',
  'YOUR FOLLOWERS ARE WAITING.',
  'APPETITE NOT FOUND.',
  'KEEP POSTING.',
  'PHONE_EATS_FIRST.exe is running.'
];

const comments = [
  'So cute! ♡',
  'This belongs on my feed!',
  'We need another photo!',
  'More desserts, please!',
  'Don’t stop posting.'
];


// ==========================================
// 07. Image settings
// ==========================================

const backgroundNames = {
  1: 'background',
  3: 'background1',
  4: 'background1',
  5: 'background1',
  6: 'background2'
};

const backgroundUrls = {};


// Generate dessert images.

function img(id) {

  const smallerDesserts = [
    'D1',
    'D7',
    'D8',
    'D10',
    'D11'
  ];

  return `
    <img
      class="${
        smallerDesserts.includes(id)
          ? 'dessert-small'
          : ''
      }"
      src="./img/${id}.PNG"
      alt="${food(id).name}"
      draggable="false"
      onerror="
        if (!this.dataset.retry) {
          this.dataset.retry = '1';
          this.src = './img/${id}.png';
        } else {
          this.onerror = null;
        }
      "
    >
  `;

}


// Load background images.

function loadBackground(name) {

  return new Promise(resolve => {

    const image = new Image();

    image.onload = () =>
      resolve(image.src);

    image.onerror = () => {

      image.onerror = () => resolve('');

      image.src = `./img/${name}.PNG`;

    };

    image.src = `./img/${name}.png`;

  });

}


// Preload background images.

Object.values(backgroundNames)

  .filter(
    (value, index, array) =>
      array.indexOf(value) === index
  )

  .forEach(async name => {

    backgroundUrls[name] =
      await loadBackground(name);

    if (
      backgroundNames[state?.stage] === name
    ) {

      setBackground();

    }

  });


function setBackground() {

  const name = backgroundNames[state.stage];

  $('backdrop').style.backgroundImage =
    name && backgroundUrls[name]
      ? `url("${backgroundUrls[name]}")`
      : '';

}


// ==========================================
// 08. Application state
// ==========================================

// Store all information about the current experience.

function fresh() {

  return {

    stage: 1,

    order: [],
    next: 1,
    photos: [],

    posts: 0,
    likes: 0,
    followers: 120,
    comments: 0,

    extra: 0,
    peak: 0,
    infection: 0,
    atExit: 0,

    // Camera settings.

    angle: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
    brightness: 100,

    // Notifications and eating.

    notices: [],
    feedbackQueue: [],
    scheduledComments: 0,
    selected: null,
    message: '',
    completed: false,

    // Recommendation algorithm.

    reach: 100,
    lastPostedCount: 0,
    lastPostLikes: 0,
    lastPostFollowers: 0,
    lastPrediction: null,

    initialOrder: 0,
    lockSoundError: false

  };

}


// Reset the experience.

function reset() {

  stopAudio();

  stopComments();

  clearInterval(timer);

  clearInterval(reachTimer);

  clearTimeout(finishTimer);

  cancelHold();

  state = fresh();

  go(1);

}


// ==========================================
// 09. Toast notifications
// ==========================================

function toast(text) {

  clearTimeout(toastTimer);

  $('toast').textContent = text;

  $('toast').classList.add('show');

  toastTimer = setTimeout(() => {

    $('toast').classList.remove('show');

  }, 2300);

}


// ==========================================
// 10. Virus infection
// ==========================================

function effects() {

  const n = state.infection;

  document.documentElement.style.setProperty(
    '--virus',
    n / 100
  );

  document.documentElement.style.setProperty(
    '--shade',
    state.stage === 5
      ? Math.max(.65, n / 100)
      : n / 100
  );

  document.body.classList.toggle(
    'infected',
    n >= 20
  );

  document.body.classList.toggle(
    'severe',
    n >= 65
  );

  const signal = $('creatorSignal');

  if (signal) {

    signal.textContent = `${n}%`;

  }

  const bar = $('creatorSignalBar');

  if (bar) {

    bar.style.width = `${n}%`;

  }

}


// Calculate the infection level.

function updateInfection() {

  state.infection = state.photos.length

    ? Math.min(
        100,
        10 +
        state.photos.length * 7 +
        state.posts * 12 +
        state.extra * 8
      )

    : 0;

  state.peak = Math.max(
    state.peak,
    state.infection
  );

  effects();

}


// ==========================================
// 11. Update the header
// ==========================================

function updateHeader() {

  document.body.dataset.stage = state.stage;

  $('topbar').hidden = state.stage === 1;

  effects();

  setBackground();

}


// ==========================================
// 12. Creator Performance Dashboard
// ==========================================

function updateCreatorDashboard() {

  const severe = state.infection >= 65;

  $('creatorTitle').textContent = severe

    ? 'SYSTEM // KEEP POSTING'

    : '✧ YOUR CREATOR PERFORMANCE ✧';

  $('creatorLikes').textContent =
    formatLikes(state.likes);

  $('creatorFollowers').textContent =
    formatLikes(state.followers);

  $('likesGain').textContent = state.posts

    ? `↑ +${formatLikes(state.lastPostLikes)} last post`

    : 'Your viral moment awaits';

  $('followersGain').textContent = state.posts

    ? `↑ +${formatLikes(state.lastPostFollowers)} last post`

    : 'Build your audience';

  $('creatorPosts').textContent =
    String(state.posts).padStart(2, '0');

  $('creatorSignal').textContent =
    `${state.infection}%`;

  $('creatorSignalBar').style.width =
    `${state.infection}%`;

}


// ==========================================
// 13. Animated social rewards
// ==========================================

function animateNumber(
  id,
  from,
  to,
  duration = 950,
  prefix = ''
) {

  const element = $(id);

  if (!element) return;

  if (
    window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
  ) {

    element.textContent =
      prefix + formatLikes(to);

    return;

  }

  const start = performance.now();

  element.textContent =
    prefix + formatLikes(from);

  function tick(now) {

    if (!element.isConnected) return;

    const progress = Math.min(
      1,
      (now - start) / duration
    );

    const value = Math.round(
      from +
      (to - from) *
      (1 - Math.pow(1 - progress, 3))
    );

    element.textContent =
      prefix + formatLikes(value);

    if (progress < 1) {

      requestAnimationFrame(tick);

    }

  }

  requestAnimationFrame(tick);

}


function animateCreatorReward(likes, followers) {

  const dashboard = app.querySelector(
    '.creator-dashboard'
  );

  dashboard?.classList.add(
    'creator-reward-pop'
  );

  animateNumber(
    'creatorLikes',
    state.likes - likes,
    state.likes
  );

  animateNumber(
    'creatorFollowers',
    state.followers - followers,
    state.followers
  );

}


// ==========================================
// 14. Automatic notifications
// ==========================================

function note(text) {

  state.notices.unshift(text);

  state.notices = state.notices.slice(0, 5);

}


function notices() {

  return state.notices.map(text => `
    <div class="notice">
      ${text}
    </div>
  `).join('');

}


function startNotifications() {

  clearInterval(timer);

  if (
    state.stage !== 4 ||
    !state.infection ||
    !state.posts
  ) {

    return;

  }

  timer = setInterval(() => {

    if (state.stage !== 4) return;

    const pool = state.infection >= 65

      ? corrupt

      : nudges;

    if (state.feedbackQueue.length < 6) {

      enqueueFeedback(
        pool[
          Math.floor(Math.random() * pool.length)
        ]
      );

    }

  }, Math.max(
    1000,
    6300 - state.infection * 50
  ));

}


// ==========================================
// 15. Recommendation algorithm
// ==========================================

// First publication: 12,000–25,000 likes.
// Later predictions: previous reward × 2.2.
// Actual rewards: 45%–55% of the prediction.

function projectedLikes(
  count,
  reach = state.reach
) {

  if (!state.posts) return null;

  const novelty = Math.max(
    0,
    count - state.lastPostedCount
  );

  const noveltyBoost =
    1 + novelty * .65;

  const reachFactor =
    .35 + .65 * reach / 100;

  return Math.round(
    state.lastPostLikes *
    2.2 *
    noveltyBoost *
    reachFactor
  );

}


function calculateReward(photo) {

  // The first publication always goes viral.

  if (!state.posts) {

    return {
      prediction: null,
      likes: randomInt(12000, 25000)
    };

  }

  // Later publications provide fewer likes
  // than the platform originally predicted.

  const prediction = projectedLikes(
    photo.items.length
  );

  const delivery =
    .45 + Math.random() * .10;

  return {
    prediction,
    likes: Math.round(prediction * delivery)
  };

}


// ==========================================
// 16. Live Feedback algorithm panel
// ==========================================

function updateDashboardPrediction() {

  if (!$('algorithm')) return;

  const canAdd = state.order.length < MAX;

  const current = projectedLikes(
    state.order.length
  );

  const boosted = canAdd
    ? projectedLikes(state.order.length + 1)
    : current;

  $('algorithmReach').textContent =
    `Reach ${state.reach}%`;

  $('algorithmMeter').style.width =
    `${state.reach}%`;

  $('firstPrediction').hidden =
    state.posts > 0;

  $('laterPrediction').hidden =
    !state.posts;

  $('algorithmBoostCard').hidden =
    !canAdd;

  if (state.posts) {

    $('algorithmCurrent').textContent =
      `♡ ${formatLikes(current)}`;

    $('algorithmBoost').textContent =
      `♡ ${formatLikes(boosted)}`;

    $('algorithmBonus').textContent =
      `+${formatLikes(boosted - current)} potential likes`;

  }

  $('algorithmHint').textContent =
    !state.posts

      ? 'Publish your first photo to unlock creator insights.'

      : state.reach < 45

        ? 'Your reach is slipping. Post again to recover visibility.'

        : state.order.length > state.lastPostedCount

          ? 'New content detected. Your next post gets a visibility boost.'

          : 'Fresh content could unlock even more engagement.';

}


function updateAlgorithm() {

  updateDashboardPrediction();

  if ($('forecastDialog').open) {

    updateForecast();

  }

}


// ==========================================
// 17. Creator forecast popup
// ==========================================

function updateForecast() {

  const count = state.order.length;

  const canAdd = count < MAX;

  const current = projectedLikes(count);

  const boosted = canAdd

    ? projectedLikes(count + 1)

    : current;

  const lost =
    projectedLikes(count, 100) - current;

  const isLow = state.reach <= 45;

  $('forecastReach').textContent =
    `${state.reach}%`;

  $('forecastFill').style.width =
    `${state.reach}%`;

  $('forecastMeter').classList.toggle(
    'reach-low',
    isLow
  );

  $('forecastUrgency').classList.toggle(
    'reach-low',
    isLow
  );

  $('urgencyTitle').textContent =
    state.reach === 15

      ? 'Exposure at minimum'

      : isLow

        ? '⚠ YOUR BOOST IS FADING'

        : '⚡ TRENDING WINDOW · ACT NOW';

  $('urgencyLoss').textContent = lost

    ? `−${formatLikes(lost)} potential likes lost while waiting`

    : 'Your next-post estimate is already ticking down.';

  $('forecastCurrent').textContent =
    `♡ ${formatLikes(current)}`;

  $('forecastBoostCard').hidden =
    !canAdd;

  $('forecastBoost').textContent =
    `♡ ${formatLikes(boosted)}`;

  $('forecastBonus').textContent =
    `+${formatLikes(boosted - current)} potential likes`;

  $('forecastHint').textContent =

    (
      canAdd

        ? 'The algorithm favours fresh content. Add another dessert to unlock a higher estimated reward.'

        : 'Your table is full. You can keep posting or leave.'
    )

    + ' The platform reduces your visibility while you decide.';

  $('forecastDialog').querySelector(
    '[data-forecast="extra"]'
  ).hidden = !canAdd;

}


// ==========================================
// 18. Open and close forecast
// ==========================================

function openForecast(likes, followers) {

  $('forecastTitle').textContent =
    state.posts === 1

      ? "You're going viral!"

      : 'Your next breakthrough is waiting!';

  const predicted = state.lastPrediction;

  $('firstPostReward').hidden =
    predicted !== null;

  $('previousReward').hidden =
    predicted === null;

  if (predicted !== null) {

    $('previousEstimate').textContent =
      formatLikes(predicted);

    $('actualResult').textContent =
      formatLikes(likes);

    $('deliveryPercent').textContent =
      Math.round(likes / predicted * 100);

  }

  updateForecast();

  $('forecastDialog').showModal();

  animateNumber(
    'forecastActualLikes',
    0,
    likes,
    950,
    '+'
  );

  animateNumber(
    'forecastActualFollowers',
    0,
    followers,
    950,
    '+'
  );

}


function closeForecast() {

  if ($('forecastDialog').open) {

    $('forecastDialog').close();

  }

}


// Handle choices inside the forecast popup.

$('forecastDialog').addEventListener(
  'click',
  event => {

    const button = event.target.closest(
      '[data-forecast]'
    );

    if (!button || button.disabled) return;

    unlockAudio();

    closeForecast();

    if (button.dataset.forecast === 'extra') {

      openExtraMenu();

    } else if (
      button.dataset.forecast === 'leave'
    ) {

      leave();

    } else {

      $('cameraView')?.scrollIntoView({
        block: 'nearest'
      });

    }

  }
);


// ==========================================
// 19. Accelerated reach decay
// ==========================================

// Normal camera:
// -5 percentage points every 2.5 seconds.

// Forecast popup:
// -4 percentage points every 0.5 seconds.

function startReachClock() {

  clearInterval(reachTimer);

  let normalTicks = 0;

  reachTimer = setInterval(() => {

    if (
      state.stage !== 4 ||
      !state.posts
    ) {

      return;

    }

    const deciding =
      $('forecastDialog').open;

    if (deciding) {

      normalTicks = 0;

    } else if (++normalTicks < 5) {

      return;

    } else {

      normalTicks = 0;

    }

    const old = state.reach;

    state.reach = Math.max(
      15,
      old - (deciding ? 4 : 5)
    );

    if (old === state.reach) return;

    updateAlgorithm();

    if (
      old > 45 &&
      state.reach <= 45
    ) {

      enqueueFeedback(
        'Creator alert: your reach is dropping. Share something new!'
      );

    }

  }, 500);

}


// ==========================================
// 20. Stage navigation
// ==========================================

function go(stage) {

  closeForecast();

  closeExtraMenu(false);

  clearLockEffect();

  if (stage !== 4) {

    stopComments();

  }

  clearInterval(timer);

  clearInterval(reachTimer);

  cancelHold();

  state.stage = stage;

  if (stage === 3) {

    state.initialOrder = state.order.length;

  }

  if (stage === 6) {

    state.selected =
      remaining()[0]?.uid ?? null;

    state.message =
      'Finish the virtual desserts to leave Star Sugar.';

  }

  render();

  window.scrollTo(0, 0);

  startNotifications();

  if (stage === 4) {

    startReachClock();

  }

  if (stage === 5) {

    triggerLockEffect();

  }

}


// ==========================================
// 21. Add and remove desserts
// ==========================================

function add(id, extra = false) {

  if (
    state.order.length >= MAX ||
    !food(id)
  ) {

    return;

  }

  state.order.push({
    id,
    uid: state.next++,
    status: 'active'
  });

  if (extra) {

    state.extra++;

    if (state.posts) {

      enqueueFeedback(
        'One more dessert. One more opportunity to go viral!'
      );

    } else {

      note(
        'One more dessert. One more opportunity to go viral!'
      );

    }

    updateInfection();

  }

  if (
    state.stage === 2 ||
    extra
  ) {

    playEffect(1);

  }

  render();

  startNotifications();

}


function remove(uid) {

  if (state.stage !== 2) return;

  state.order = state.order.filter(
    item => item.uid !== uid
  );

  render();

}


// ==========================================
// 22. Reusable menu items
// ==========================================

// Use the menu item template from index.html.

function menuItems(action = 'add') {

  return menu.map(dessert => {

    const card =
      $('menuItemTemplate')
        .content
        .firstElementChild
        .cloneNode(true);

    card.dataset.action = action;

    card.dataset.id = dessert.id;

    card.disabled =
      state.order.length >= MAX;

    card.querySelector('.menu-photo').innerHTML =
      img(dessert.id);

    card.querySelector('h2').textContent =
      dessert.name;

    card.querySelector('p').textContent =
      dessert.note;

    card.querySelector('.item-price').textContent =
      money(dessert.price);

    return card.outerHTML;

  }).join('');

}


// ==========================================
// 23. Floating extra dessert menu
// ==========================================

function syncExtraMenu() {

  const dialog = $('extraMenu');

  if (!dialog.open) return;

  $('extraCount').textContent =
    `${state.order.length} / ${MAX} desserts selected`;

  dialog.querySelectorAll(
    '[data-action="extra-add"]'
  ).forEach(button => {

    button.disabled =
      state.order.length >= MAX;

  });

}


function openExtraMenu() {

  if (
    state.stage !== 4 ||
    state.order.length >= MAX
  ) {

    return;

  }

  $('extraItems').innerHTML =
    menuItems('extra-add');

  $('extraMenu').showModal();

  syncExtraMenu();

}


function closeExtraMenu(restoreFocus = true) {

  const dialog = $('extraMenu');

  if (!dialog.open) return;

  dialog.close();

  if (restoreFocus) {

    app.querySelector(
      '[data-action="extra"]:not(:disabled)'
    )?.focus();

  }

}


$('extraMenu').addEventListener(
  'click',
  event => {

    if (event.target === $('extraMenu')) {

      closeExtraMenu();

      return;

    }

    const button = event.target.closest(
      '[data-action]'
    );

    if (!button || button.disabled) return;

    if (button.dataset.action === 'extra-close') {

      closeExtraMenu();

    }

    if (
      button.dataset.action === 'extra-add' &&
      state.stage === 4
    ) {

      unlockAudio();

      add(button.dataset.id, true);

      syncExtraMenu();

    }

  }
);


$('extraMenu').addEventListener(
  'cancel',
  event => {

    event.preventDefault();

    closeExtraMenu();

  }
);


// ==========================================
// 24. HTML template rendering
// ==========================================

// All six main page structures are in index.html.
// JavaScript displays the appropriate template.

function showTemplate(id) {

  app.replaceChildren(
    $(id).content.cloneNode(true)
  );

}


// ==========================================
// 25. Stage 1 — Welcome
// ==========================================

function welcome() {

  showTemplate('welcomeTemplate');

}


// ==========================================
// 26. Stage 2 — Dessert menu
// ==========================================

function menuScene() {

  showTemplate('menuTemplate');

  $('mainMenuItems').innerHTML =
    menuItems();

  $('orderCount').textContent =
    `${state.order.length} / ${MAX} desserts selected`;

  $('orderItems').innerHTML = state.order.length

    ? state.order.map(item => `

        <div class="order-item">

          ${img(item.id)}

          <div>
            <b>${food(item.id).name}</b>
            ${money(food(item.id).price)}
          </div>

          <button
            class="remove"
            data-action="remove"
            data-uid="${item.uid}"
            aria-label="Remove ${food(item.id).name}"
          >
            ×
          </button>

        </div>

      `).join('')

    : '<p class="empty">Choose something sweet to start.</p>';

  $('orderTotal').textContent =
    money(total());

  $('orderNudge').textContent =
    `♡ ${nudges[state.order.length % nudges.length]}`;

  $('beginTasting').hidden =
    state.order.length < MIN;

  $('orderMinimum').hidden =
    state.order.length >= MIN;

  $('orderMinimum').textContent =
    `Choose ${MIN - state.order.length} more to begin.`;

}


// ==========================================
// 27. Dynamic plate layout
// ==========================================

// Plate2 is the large central plate.
// Plate is the individual dessert plate.

function table(
  items = state.order,
  mode = 'view'
) {

  const n = items.length;

  const radius =
    n <= 4 ? 17 :
    n <= 6 ? 19.5 :
    20.5;

  const size =
    n <= 4 ? 17 :
    n <= 6 ? 15 :
    12.5;

  const mini = mode === 'mini';

  return `

    <div class="table ${mini ? 'mini' : ''}">

      <img
        class="table-art"
        src="./img/Plate2.PNG"
        alt=""
        draggable="false"
        onerror="
          if (!this.dataset.retry) {
            this.dataset.retry = '1';
            this.src = './img/Plate2.png';
          } else {
            this.hidden = true;
            this.parentElement.classList.add('table-fallback');
          }
        "
      >

      ${items.map((item, index) => {

        // Calculate circular positions.

        const angle =
          2 * Math.PI * index /
          Math.max(n, 1) -
          Math.PI / 2;

        const x =
          50 + Math.cos(angle) * radius;

        const y =
          50 + Math.sin(angle) * radius;

        const style = `
          --x:${x}%;
          --y:${y}%;
          --size:${size}%;
        `;

        const active =
          item.status === 'active';

        const interactive =
          mode === 'cleanup' && active;

        const focusable =
          mode === 'focus' && active;

        const tag =
          interactive || focusable
            ? 'button'
            : 'div';

        return `

          <${tag}
            class="plate
              ${item.status === 'eaten' ? 'empty-plate' : ''}
              ${
                interactive &&
                state.selected === item.uid
                  ? 'selected'
                  : ''
              }
            "
            style="${style}"
            ${
              interactive

                ? `
                  data-action="select"
                  data-uid="${item.uid}"
                  aria-label="Select ${food(item.id).name}"
                `

                : focusable

                  ? `
                    data-action="focus-dessert"
                    data-uid="${item.uid}"
                    aria-label="Focus on ${food(item.id).name}"
                  `

                  : ''
            }
          >

            <img
              class="plate-art"
              src="./img/Plate.PNG"
              alt=""
              draggable="false"
              onerror="
                if (!this.dataset.retry) {
                  this.dataset.retry = '1';
                  this.src = './img/Plate.png';
                } else {
                  this.hidden = true;
                  this.parentElement.classList.add('plate-fallback');
                }
              "
            >

            ${
              active

                ? `
                  <div class="plate-food">
                    ${img(item.id)}
                  </div>
                `

                : ''
            }

          </${tag}>

        `;

      }).join('')}

    </div>

  `;

}


// ==========================================
// 28. Stage 3 — Dining table
// ==========================================

function tableScene() {

  showTemplate('diningTemplate');

  $('diningTable').innerHTML = table();

}


// ==========================================
// 29. Camera composition
// ==========================================

function frameStyle(photo) {

  return `

    transform:
      rotate(${photo.angle}deg)
      scale(${photo.zoom})
      translate(
        ${-(photo.panX || 0)}%,
        ${-(photo.panY || 0)}%
      );

    filter:
      brightness(${photo.brightness}%);

  `;

}


function refreshCamera() {

  const element = $('cameraView')
    ?.querySelector('.camera-composition');

  if (element) {

    element.style.cssText =
      frameStyle(state);

  }

  const units = {
    angle: '°',
    zoom: '×',
    brightness: '%'
  };

  for (const [key, unit] of Object.entries(units)) {

    if ($(key)) {

      $(key).value = state[key];

    }

    if ($(key + 'Value')) {

      $(key + 'Value').textContent =
        state[key] + unit;

    }

  }

  updateAlgorithm();

}


// ==========================================
// 30. Autofocus on individual desserts
// ==========================================

function focusDessert(uid) {

  const n = state.order.length;

  const index = state.order.findIndex(
    item => item.uid === uid
  );

  if (index < 0) return;

  const radius =
    n <= 4 ? 17 :
    n <= 6 ? 19.5 :
    20.5;

  const size =
    n <= 4 ? 17 :
    n <= 6 ? 15 :
    12.5;

  const angle =
    2 * Math.PI * index / n -
    Math.PI / 2;

  state.panX =
    Math.cos(angle) * radius;

  state.panY =
    Math.sin(angle) * radius;

  state.zoom = Math.round(
    100 * .84 / (.92 * size) * 10
  ) / 10;

  refreshCamera();

}


// Reset to the full dining table.

function resetFraming() {

  state.panX = 0;
  state.panY = 0;
  state.zoom = 1;
  state.angle = 0;

  refreshCamera();

}


function composition(items, photo) {

  return `
    <div
      class="camera-composition"
      style="${frameStyle(photo)}"
    >
      ${table(items, 'mini')}
    </div>
  `;

}


// ==========================================
// 31. Photo gallery
// ==========================================

function gallery(all = false) {

  const photos = all

    ? state.photos

    : state.photos.slice(-6);

  return photos.map((photo, index) => `

    <div
      class="snapshot"
      title="${
        photo.published
          ? 'Published'
          : 'Captured'
      } table photo ${index + 1}"
    >

      ${composition(photo.items, photo)}

    </div>

  `).join('');

}


// ==========================================
// 32. Stage 4 — Camera and Live Feedback
// ==========================================

function cameraScene() {

  showTemplate('cameraTemplate');

  const severe = state.infection >= 65;

  $('cameraTag').textContent = severe

    ? 'SYSTEM INTERRUPTION'

    : 'CAPTURE THE MOMENT';

  $('cameraTitle').textContent = severe

    ? 'Your Audience Needs More.'

    : 'Phone Eats First.';

  $('phoneStatus').textContent =
    severe ? 'ERROR' : '●';

  updateCreatorDashboard();

  $('cameraTable').innerHTML =
    table(state.order, 'focus');

  $('cameraView').innerHTML =
    composition(state.order, state);

  $('captureButton').disabled =
    state.photos.length >= 30;

  $('publishButton').disabled =
    !state.photos.some(photo => !photo.published);

  $('cameraGallery').innerHTML =
    gallery();

  $('commentTotal').textContent =
    state.comments;

  $('cameraMessage').textContent =

    state.message ||

    'Your followers are waiting for your first post.';

  $('addExtraButton').disabled =
    state.order.length >= MAX;

  $('liveNotices').innerHTML =
    notices();

  refreshCamera();

}


// ==========================================
// 33. Capture photo
// ==========================================

function capture() {

  if (state.photos.length >= 30) return;

  playEffect(3);

  state.photos.push({

    items: state.order.map(
      item => ({ ...item })
    ),

    angle: state.angle,

    zoom: state.zoom,

    panX: state.panX,

    panY: state.panY,

    brightness: state.brightness,

    published: false

  });

  state.message =
    'Beautiful shot! Ready to share?';

  updateInfection();

  render();

  $('cameraView')?.classList.add('flash');

  startNotifications();

}


// ==========================================
// 34. Publish photo and receive rewards
// ==========================================

function publish() {

  const photo = [...state.photos]
    .reverse()
    .find(photo => !photo.published);

  if (!photo) return;

  photo.published = true;

  const {
    prediction,
    likes
  } = calculateReward(photo);

  const followers = Math.max(
    1,
    Math.round(
      likes * (.035 + Math.random() * .03)
    )
  );

  // Record the latest publication.

  photo.prediction = prediction;

  photo.likes = likes;

  state.lastPrediction = prediction;

  state.lastPostLikes = likes;

  state.lastPostFollowers = followers;

  state.lastPostedCount =
    photo.items.length;

  // Restore reach after publishing.

  state.reach = 100;

  state.posts++;

  state.likes += likes;

  state.followers += followers;

  // Limit the number of simulated comments.

  const count = Math.min(
    7,
    3 + Math.floor(likes / 10000)
  );

  const usernames = [
    'berrydiary',
    'sweetlover',
    'cafecloud',
    'pinkbites',
    'dessertdaily'
  ];

  for (let n = 0; n < count; n++) {

    const index = state.scheduledComments++;

    const username =
      usernames[index % usernames.length];

    const comment =
      comments[index % comments.length];

    enqueueFeedback(
      `<b>@${username}</b>: ${comment}`,
      true,
      false
    );

  }

  state.message = state.posts === 1

    ? 'Your first post went viral!'

    : 'Your post is live. Your next breakthrough could be bigger.';

  enqueueFeedback(
    `♡ +${formatLikes(likes)} likes · +${formatLikes(followers)} followers`,
    false,
    false
  );

  if (state.posts >= 2) {

    enqueueFeedback(
      'Creator tip: not reaching your estimate? Try fresh content for another boost.',
      false,
      false
    );

  }

  updateInfection();

  render();

  animateCreatorReward(
    likes,
    followers
  );

  if (commentTimer === null) {

    deliverComment();

  }

  // Floating heart animation.

  const heart = document.createElement('span');

  heart.className = 'heart';

  heart.textContent = '♡';

  heart.style.left = '75%';

  heart.style.top = '65%';

  document.body.append(heart);

  setTimeout(
    () => heart.remove(),
    1000
  );

  startNotifications();

  startReachClock();

  openForecast(likes, followers);

}


// ==========================================
// 35. Locked exit horror effect
// ==========================================

function clearLockEffect() {

  clearTimeout(lockTimer);

  document.body.classList.remove(
    'lock-glitch'
  );

  app.inert = false;

}


function triggerLockEffect() {

  if (
    window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
  ) {

    return;

  }

  document.body.classList.add(
    'lock-glitch'
  );

  // Simulate an unresponsive interface.

  app.inert = true;

  lockTimer = setTimeout(
    clearLockEffect,
    2400
  );

}


// ==========================================
// 36. Attempt to leave
// ==========================================

function leave() {

  state.atExit = remaining().length;

  stopAudio();

  go(5);

  // Play sound4 immediately.

  playLockAudio();

}


// ==========================================
// 37. Stage 5 — Locked exit
// ==========================================

function lockScene() {

  showTemplate('lockTemplate');

  $('lockSubtitle').textContent =

    state.photos.length

      ? 'Your phone has finished eating. But you haven’t.'

      : 'Your desserts are still waiting.';

  $('lockedTable').innerHTML =
    table();

  $('exitLikes').textContent =
    formatLikes(state.likes);

  $('exitFollowers').textContent =
    formatLikes(state.followers - 120);

  $('exitDesserts').textContent =
    state.atExit;

  $('initialDesserts').textContent =
    state.initialOrder;

  $('extraDesserts').textContent =
    state.extra;

  $('extraTime').textContent =
    (state.extra * 1.6).toFixed(1);

  $('lockGallery').innerHTML =
    gallery(true);

  $('lockMessage').textContent =

    state.posts

      ? 'Your audience got its content. Your food is still here.'

      : 'Your food is still here. Finish it before leaving.';

}


// ==========================================
// 38. Stage 6 — Eating desserts
// ==========================================

function cleanupScene() {

  showTemplate('cleanupTemplate');

  const left = remaining().length;

  const done = state.order.length - left;

  const selected = remaining().find(
    item => item.uid === state.selected
  );

  $('cleanupTag').textContent = left

    ? 'BACK TO REALITY'

    : 'EXIT UNLOCKED';

  $('cleanupTitle').textContent = left

    ? (
        state.photos.length

          ? 'Attention Cannot Eat For You.'

          : 'Enjoy Your Desserts.'
      )

    : 'The Table Is Clear.';

  $('cleanupSubtitle').textContent = left

    ? 'Select a dessert and hold to eat. Finish every dessert to unlock the exit.'

    : 'When did food stop being something we eat and become something we perform?';

  $('cleanupTable').innerHTML =
    table(state.order, 'cleanup');

  $('remainingTitle').textContent =
    `${left} Desserts Remaining`;

  $('eatenMeter').style.width =
    `${done / state.order.length * 100}%`;

  $('eatenCount').textContent =
    done;

  $('selectedPreview').innerHTML = selected

    ? img(selected.id)

    : '<span class="done">✓ All done</span>';

  $('selectedName').textContent = selected

    ? food(selected.id).name

    : 'You can leave now.';

  $('eatButton').disabled =
    !left;

  $('cleanupMessage').textContent =

    state.message ||

    'Finish the virtual desserts to leave Star Sugar.';

  $('virusLabel').hidden =
    !state.photos.length;

  $('virusMeter').hidden =
    !state.photos.length;

  $('cleanupNotices').hidden =
    !state.photos.length;

  $('virusPercent').textContent =
    `${state.infection}%`;

  $('virusFill').style.width =
    `${state.infection}%`;

  $('cleanupNotices').innerHTML =
    notices();

  $('returnMessage').hidden =
    !!left;

}


// ==========================================
// 39. Eat a dessert
// ==========================================

function process(uid) {

  if (
    state.stage !== 6 ||
    state.completed
  ) {

    return;

  }

  const item = remaining().find(
    dessert => dessert.uid === uid
  );

  if (!item) return;

  cancelHold();

  // Remove the dessert but keep its plate.

  item.status = 'eaten';

  state.selected =
    remaining()[0]?.uid ?? null;

  const ratio =
    remaining().length /
    state.order.length;

  // Reduce the infection as food is eaten.

  state.infection = Math.round(
    state.peak * ratio
  );

  state.notices = state.notices.slice(
    0,
    Math.ceil(ratio * 5)
  );

  state.message =
    `${food(item.id).name} finished.`;

  // Return to the welcome page when finished.

  if (!remaining().length) {

    state.completed = true;

    state.message =
      'The exit is unlocked.';

    render();

    finishTimer = setTimeout(
      reset,
      2400
    );

  } else {

    render();

  }

}


// ==========================================
// 40. Main render function
// ==========================================

// Choose the correct scene based on state.stage.

function render() {

  updateHeader();

  const views = [
    welcome,
    menuScene,
    tableScene,
    cameraScene,
    lockScene,
    cleanupScene
  ];

  views[state.stage - 1]();

}


// ==========================================
// 41. Main click interactions
// ==========================================

app.addEventListener('click', event => {

  const button = event.target.closest(
    '[data-action]'
  );

  if (
    !button ||
    button.disabled
  ) {

    return;

  }

  unlockAudio();

  const uid = Number(
    button.dataset.uid
  );

  switch (button.dataset.action) {

    case 'enter':
      go(2);
      break;

    case 'add':
      add(button.dataset.id);
      break;

    case 'remove':
      remove(uid);
      break;

    case 'dine':
      if (state.order.length >= MIN) {
        go(3);
      }
      break;

    case 'camera':
      go(4);
      break;

    case 'photo':
      capture();
      break;

    case 'focus-dessert':
      focusDessert(uid);
      break;

    case 'reset-framing':
      resetFraming();
      break;

    case 'publish':
      publish();
      break;

    case 'extra':
      openExtraMenu();
      break;

    case 'leave':
      leave();
      break;

    case 'cleanup':
      stopLockAudio();
      go(6);
      break;

    case 'retry-sound':
      playLockAudio();
      break;

    case 'select':
      state.selected = uid;
      render();
      break;

    case 'hold':

      // Allow keyboard interaction.

      if (event.detail === 0) {

        process(state.selected);

      }

      break;

  }

});


// ==========================================
// 42. Camera slider interactions
// ==========================================

app.addEventListener('input', event => {

  const key = event.target.dataset.camera;

  if (!key) return;

  state[key] = Number(
    event.target.value
  );

  refreshCamera();

});


// ==========================================
// 43. Draggable camera
// ==========================================

let cameraDrag = null;


function moveCamera(dx, dy) {

  const view = $('cameraView');

  if (!view) return;

  const width =
    view.clientWidth * .92 * state.zoom;

  if (!width) return;

  const angle =
    -state.angle * Math.PI / 180;

  const limit = 45;

  state.panX = Math.max(

    -limit,

    Math.min(

      limit,

      state.panX -

      (
        dx * Math.cos(angle) -
        dy * Math.sin(angle)
      ) * 100 / width

    )

  );

  state.panY = Math.max(

    -limit,

    Math.min(

      limit,

      state.panY -

      (
        dx * Math.sin(angle) +
        dy * Math.cos(angle)
      ) * 100 / width

    )

  );

  refreshCamera();

}


// Start dragging.

app.addEventListener('pointerdown', event => {

  const view = event.target.closest(
    '#cameraView'
  );

  if (
    !view ||
    event.button !== 0
  ) {

    return;

  }

  cameraDrag = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY
  };

  view.setPointerCapture(
    event.pointerId
  );

  view.classList.add('dragging');

});


// Move the camera.

app.addEventListener('pointermove', event => {

  if (
    !cameraDrag ||
    cameraDrag.id !== event.pointerId
  ) {

    return;

  }

  moveCamera(
    event.clientX - cameraDrag.x,
    event.clientY - cameraDrag.y
  );

  cameraDrag.x = event.clientX;

  cameraDrag.y = event.clientY;

});


// Stop dragging.

function endCameraDrag() {

  cameraDrag = null;

  $('cameraView')?.classList.remove(
    'dragging'
  );

}


[
  'pointerup',
  'pointercancel',
  'blur'
].forEach(type => {

  window.addEventListener(
    type,
    endCameraDrag
  );

});


app.addEventListener(
  'lostpointercapture',
  endCameraDrag
);


// Keyboard camera controls.

app.addEventListener('keydown', event => {

  if (event.target.id !== 'cameraView') return;

  const directions = {
    ArrowLeft: [-12, 0],
    ArrowRight: [12, 0],
    ArrowUp: [0, -12],
    ArrowDown: [0, 12]
  };

  if (directions[event.key]) {

    event.preventDefault();

    moveCamera(
      ...directions[event.key]
    );

  }

});


// ==========================================
// 44. Press and hold to eat
// ==========================================

function cancelHold() {

  clearTimeout(holdTimer);

  cancelAnimationFrame(holdFrame);

  if (holdButton) {

    const fill = holdButton.querySelector(
      '.fill'
    );

    if (fill) {

      fill.style.width = '0%';

    }

  }

  holdButton = null;

}


app.addEventListener('pointerdown', event => {

  const button = event.target.closest(
    '[data-action="hold"]'
  );

  if (
    !button ||
    button.disabled ||
    event.button !== 0
  ) {

    return;

  }

  cancelHold();

  holdButton = button;

  const uid = state.selected;

  const start = performance.now();

  const duration = 1600;

  button.setPointerCapture?.(
    event.pointerId
  );

  const tick = now => {

    if (!holdButton) return;

    const progress = Math.min(
      100,
      (now - start) / duration * 100
    );

    button.querySelector('.fill').style.width =
      `${progress}%`;

    holdFrame = requestAnimationFrame(tick);

  };

  holdFrame = requestAnimationFrame(tick);

  holdTimer = setTimeout(() => {

    cancelHold();

    process(uid);

  }, duration);

});


[
  'pointerup',
  'pointercancel',
  'blur'
].forEach(type => {

  window.addEventListener(
    type,
    cancelHold
  );

});


app.addEventListener(
  'lostpointercapture',
  cancelHold
);


// ==========================================
// 45. Sound toggle
// ==========================================

$('soundToggle').addEventListener(
  'click',
  () => {

    muted = !muted;

    if (muted) {

      stopAudio();

    } else {

      unlockAudio();

      if (state.stage === 5) {

        playLockAudio();

      }

    }

    $('soundToggle').textContent =
      `Sound: ${muted ? 'off' : 'on'}`;

    $('soundToggle').setAttribute(
      'aria-pressed',
      String(muted)
    );

  }
);


// ==========================================
// 46. Initialize website
// ==========================================

reset();
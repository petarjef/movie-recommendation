// Plays the sounds from sounds.js. Browsers allow sound only after the first click or key press,
// so everything starts then. The button in the corner turns it off, and that is remembered.
const audio = (() => {
  const button = document.getElementById("sound");
  let on = localStorage.getItem("sound") !== "off";
  let context, lobby, clack, register, door, pops;
  let level = 0; // how much of the moving lobby is on the screen, set by animations.js

  function play(samples, { volume, side = 0, speed = 1, loop = false, delay = 0, to = context.destination }) {
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, samples.length, context.sampleRate);
    source.buffer.copyToChannel(samples, 0);
    source.playbackRate.value = speed;
    source.loop = loop;
    source.connect(new GainNode(context, { gain: volume })).connect(new StereoPannerNode(context, { pan: side })).connect(to);
    source.start(context.currentTime + delay);
  }

  function start() {
    context = new AudioContext();
    lobby = new GainNode(context, { gain: level });
    lobby.connect(context.destination);
    clack = clackSound(context.sampleRate);
    register = registerSound(context.sampleRate);
    door = doorSound(context.sampleRate);
    pops = Array.from({ length: 8 }, () => popSound(context.sampleRate));
    play(projectorSound(context.sampleRate), { volume: 0.09, side: 0.4, loop: true, to: lobby });
  }

  function update() {
    if (context) on && !document.hidden ? context.resume() : context.suspend();
    const playing = Boolean(on && context);
    button.setAttribute("aria-pressed", String(playing));
    button.title = playing ? "Turn the sound off" : "Turn the sound on";
  }

  // the sound button is left out, because its own click decides what happens
  function wake(e) {
    if (!on || button.contains(e.target)) return;
    if (!context) start();
    update();
  }
  document.addEventListener("click", wake, true);
  document.addEventListener("keydown", wake, true);
  document.addEventListener("visibilitychange", update);

  button.addEventListener("click", () => {
    on = !(on && context);
    localStorage.setItem("sound", on ? "on" : "off");
    if (on && !context) start();
    update();
  });
  update();

  return {
    pop() {
      if (!on || !context || level === 0) return;
      const samples = pops[Math.floor(Math.random() * pops.length)];
      play(samples, { volume: 0.027 + Math.random() * 0.09, side: -0.4, speed: 0.8 + Math.random() * 0.5, to: lobby });
    },
    clack(delay) {
      if (on && context) play(clack, { volume: 0.16, delay });
    },
    register() {
      if (on && context) play(register, { volume: 0.25 });
    },
    door() {
      if (on && context) play(door, { volume: 0.45, side: 0.5 });
    },
    setLevel(share) {
      level = share;
      if (context) lobby.gain.setTargetAtTime(share, context.currentTime, 0.1);
    },
  };
})();

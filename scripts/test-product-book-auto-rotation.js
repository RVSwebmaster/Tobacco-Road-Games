const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function testMotionControls() {
  const auto = bookHarness();
  assert.equal(auto.button.textContent, "Pause rotation");
  auto.frame(0);
  auto.frame(1000);
  assert.ok(Math.abs(auto.angle() - 12) < 0.3, "Automatic motion takes about 30 seconds per revolution.");
  auto.frame(1800, 400);
  assert.ok(Math.abs(auto.angle() - 21.6) < 0.3, "Slow frames maintain the same rotation speed.");
  auto.button.dispatch("click");
  const paused = auto.angle();
  auto.frame(2000);
  assert.equal(auto.angle(), paused, "Pause preserves the exact angle.");
  auto.button.dispatch("click");
  auto.frame(2000);
  auto.frame(3000);
  assert.ok(auto.angle() > paused && auto.angle() < paused + 13, "Resume continues from the paused angle.");
  auto.slider.dispatch("pointerdown");
  auto.slider.value = "180";
  auto.slider.dispatch("input");
  assert.equal(auto.angle(), 180);
  assert.equal(auto.button.textContent, "Resume rotation");
  auto.frame(4000);
  assert.equal(auto.angle(), 180, "Manual slider interaction stops automatic motion.");
  auto.button.dispatch("click");
  auto.slider.dispatch("keydown");
  assert.equal(auto.button.textContent, "Resume rotation", "Keyboard interaction stops automatic motion.");
  auto.button.dispatch("click");
  auto.document.hidden = true;
  auto.document.dispatch("visibilitychange");
  const backgroundAngle = auto.angle();
  auto.frame(5000);
  assert.equal(auto.angle(), backgroundAngle);
  auto.document.hidden = false;
  auto.document.dispatch("visibilitychange");
  auto.frame(6000);
  assert.ok(auto.angle() > backgroundAngle, "Automatic rotation resumes in a visible tab.");
  auto.slider.dispatch("pointerdown");
  auto.document.hidden = true;
  auto.document.dispatch("visibilitychange");
  auto.document.hidden = false;
  auto.document.dispatch("visibilitychange");
  const selected = auto.angle();
  auto.frame(7000);
  assert.equal(auto.angle(), selected, "Returning to a tab preserves the manual pause.");

  const background = bookHarness({ hidden: true });
  background.frame(1000);
  assert.equal(background.angle(), 0);
  background.document.hidden = false;
  background.document.dispatch("visibilitychange");
  background.frame(2000);
  assert.ok(background.angle() > 10, "A background profile starts turning when first viewed.");
}

function bookHarness({ hidden = false } = {}) {
  class Element {
    constructor(tag = "div") {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.attributes = {};
      this.style = { values: {}, setProperty(key, value) { this.values[key] = value; } };
      this.classList = { values: new Set(), add(value) { this.values.add(value); }, toggle(value, active) { active ? this.values.add(value) : this.values.delete(value); } };
      this.clientWidth = 680;
      this.clientHeight = 400;
    }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    addEventListener(name, listener) { this.listeners[name] = listener; }
    dispatch(name) { this.listeners[name]?.({}); }
    setAttribute(name, value) { this.attributes[name] = value; }
  }
  const cover = new Element("img");
  cover.naturalWidth = 900;
  cover.naturalHeight = 1200;
  const media = new Element();
  media.dataset = { pageCount: "122", spineCredit: "Fixture" };
  media.querySelector = selector => selector === ".product-cover" ? cover : null;
  media.closest = () => ({ querySelector: () => ({ textContent: "Fixture book" }) });
  const document = {
    hidden,
    readyState: "complete",
    listeners: {},
    createElement: tag => new Element(tag),
    querySelectorAll: () => [media],
    addEventListener(name, listener) { this.listeners[name] = listener; },
    dispatch(name) { this.listeners[name]?.({}); }
  };
  let now = 0, nextFrame = 0;
  const frames = new Map();
  const window = {
    innerWidth: 1280,
    performance: { now: () => now },
    requestAnimationFrame(callback) { const id = ++nextFrame; frames.set(id, callback); return id; },
    cancelAnimationFrame(id) { frames.delete(id); },
    addEventListener() {}
  };
  const source = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "product-book.js"), "utf8");
  vm.runInNewContext(source, {
    document, window,
    getComputedStyle: () => ({ paddingLeft: "80", paddingRight: "80", paddingTop: "24", paddingBottom: "24" })
  });
  const stage = media.children[0], control = media.children[1];
  const book = stage.children[0];
  return {
    document,
    slider: control.children[1],
    button: control.children[2] || null,
    angle: () => Number.parseFloat(book.style.values["--book-angle"]),
    frame(time, interval = 16) {
      while (now < time) {
        now = Math.min(time, now + interval);
        const callbacks = [...frames.values()];
        frames.clear();
        callbacks.forEach(callback => callback(now));
      }
    }
  };
}

testMotionControls();
console.log("Product book rotation tests passed.");

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('js/site-tracking.js', 'utf8');

function setup(file) {
  const html = fs.readFileSync('blog/' + file + '.html', 'utf8');
  const listeners = {};
  const events = [];
  const location = new URL('https://www.skytraveljm.com/' + file);
  const context = {
    URL, URLSearchParams, Uint8Array,
    sessionStorage: { getItem: () => null, setItem: () => {} },
    window: { location, gtag: (...args) => events.push(args) },
    document: {
      documentElement: { lang: /<html lang="([^"]+)"/.exec(html)[1] },
      title: /<title>(.*?)<\/title>/.exec(html)[1],
      referrer: '',
      addEventListener: (name, handler) => {
        assert.equal(listeners[name], undefined, 'only one listener per activation type');
        listeners[name] = handler;
      }
    }
  };
  vm.runInNewContext(source, context);
  vm.runInNewContext(source, context); // Shared loader must not duplicate tracking.
  return {
    html, events,
    activate(link, options = {}) {
      const event = { type: 'click', button: 0, target: { closest: () => link }, ...options };
      listeners[event.type](event);
    }
  };
}

function link(href, section) {
  return { href, dataset: { section }, classList: { contains: () => false } };
}

for (const file of ['peregrinaciones-para-parroquias-es', 'pilgrimages-for-parishes',
  'viajes-en-grupo-a-medida-es', 'tailor-made-group-travel']) {
  test(file + ': both proposal messages survive all supported activations', () => {
    const state = setup(file);
    const buttons = [...state.html.matchAll(/<a\b[^>]*data-section="group-proposal"[^>]*>/g)];
    assert.equal(buttons.length, 2);
    for (const [markup] of buttons) {
      const href = /href="([^"]+)"/.exec(markup)[1];
      assert.ok(new URL(href).searchParams.get('text').includes('\n'));
      const button = link(href, 'group-proposal');
      for (const options of [{}, { detail: 0 }, { ctrlKey: true }, { metaKey: true }, { type: 'auxclick', button: 1 }]) {
        const before = state.events.length;
        state.activate(button, options);
        assert.equal(button.href, href, 'preserve the entire original URL and quote fields');
        assert.equal(state.events.length, before + 1);
        const [kind, name, params] = state.events.at(-1);
        assert.equal(kind, 'event');
        assert.equal(name, 'whatsapp_click');
        assert.equal(params.section, 'group-proposal');
        assert.equal(params.page_path, '/' + file);
      }
    }
  });
}

test('general links and empty proposal messages keep the automatic greeting', () => {
  const state = setup('viajes-en-grupo-a-medida-es');
  for (const section of ['footer', 'group-proposal']) {
    const button = link('https://wa.me/13056452625?text=', section);
    state.activate(button);
    assert.ok(new URL(button.href).searchParams.get('text').includes('Sky Travel J&M'));
  }
  assert.equal(state.events.length, 2);
});

test('share links, other numbers and right clicks are not contact leads', () => {
  const state = setup('pilgrimages-for-parishes');
  for (const href of ['https://wa.me/?text=Share', 'https://wa.me/15555555555?text=Hello']) {
    const button = link(href, 'group-proposal');
    state.activate(button);
    assert.equal(button.href, href);
  }
  state.activate(link('https://wa.me/13056452625?text=Hello', 'group-proposal'), { type: 'auxclick', button: 2 });
  assert.equal(state.events.length, 0);
});

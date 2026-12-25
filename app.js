'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const stage = $('#stage');
const popup = $('#popup');
const popupTitle = $('#popup-title');
const popupContent = $('#popup-content');
const music = $('#music');
const intro = $('#intro');
const rollover = $('#rollover');
const sections = Object.fromEntries($$('#stage > section').map(section => [section.id, section]));
const parser = new DOMParser();
const xml = Object.fromEntries(Object.entries(STELA_XML).map(([key, source]) => [
  key, parser.parseFromString(source, 'application/xml').documentElement
]));
const value = (node, key) => node?.querySelector(key)?.textContent.trim() || '';
const mp4 = path => path.replace(/\.(f4v|flv)$/i, '.mp4');
const clips = key => [...xml[key].children].map(node => ({
  image: value(node, 'url'),
  title: value(node, 'info'),
  source: mp4(value(node, 'video_url'))
}));
const films = { silence: clips('picsSilence'), matrix: clips('picsMatrix') };
const pulp = clips('pulpFiction');
const art = name => STELA_ART[name];
const part = (root, name) => $(`[data-part="${name}"]`, root);

function group(content, options = '') {
  return `<g ${options}>${content}</g>`;
}

function bind(node, label, action) {
  if (!node) return;
  node.setAttribute('role', 'button');
  node.setAttribute('tabindex', '0');
  node.setAttribute('aria-label', label);
  if (node instanceof SVGElement) {
    const bounds = node.getBBox();
    if (bounds.width && bounds.height) {
      const hit = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      hit.setAttribute('x', bounds.x);
      hit.setAttribute('y', bounds.y);
      hit.setAttribute('width', bounds.width);
      hit.setAttribute('height', bounds.height);
      hit.setAttribute('fill', 'transparent');
      node.prepend(hit);
    }
  }
  node.addEventListener('click', action);
  node.addEventListener('keydown', event => {
    if (event.target === node && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      action(event);
    }
  });
}

function showModule(name) {
  if (popup.open) popup.close();
  for (const section of Object.values(sections)) section.hidden = section.id !== name;
  if (name === 'starter') {
    playIntro();
  } else {
    intro.pause();
    music.pause();
  }
  if (name === 'linear' && !linearReady) initLinear();
  if (name === 'archetypes' && !archetypesReady) initArchetypes();
  if (name === 'nonlinear') initNonlinear();
}

function fitStage() {
  stage.style.setProperty('--scale', Math.min(document.documentElement.clientWidth / 1280, document.documentElement.clientHeight / 800));
}
window.addEventListener('resize', fitStage);
fitStage();

function openPopup(title, type) {
  popup.className = type;
  popupTitle.textContent = title;
  popupContent.replaceChildren();
  if (!popup.open) popup.showModal();
}

const proseTags = new Set(['br', 'b', 'strong', 'i', 'em', 'u', 'a']);

function appendProseMarkup(parent, source) {
  for (const node of source.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.append(document.createTextNode(node.data));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = node.localName;
    if (['script', 'style', 'template'].includes(tag)) continue;
    if (!proseTags.has(tag)) {
      appendProseMarkup(parent, node);
      continue;
    }
    const element = document.createElement(tag);
    if (tag === 'a') {
      const href = node.getAttribute('href')?.trim();
      if (href && /^https?:\/\//i.test(href)) {
        element.href = href;
        element.target = '_blank';
        element.rel = 'noopener noreferrer';
      }
    }
    appendProseMarkup(element, node);
    parent.append(element);
  }
}

function prose(text, className = '') {
  const element = document.createElement('div');
  element.className = `prose ${className}`;
  element.tabIndex = 0;
  if (/<(?:br|b|strong|i|em|u|a)(?=[\s/>])/i.test(text)) {
    const template = document.createElement('template');
    template.innerHTML = text.replace(/\n[ \t]*(?=<br\s*\/?>)/gi, '');
    appendProseMarkup(element, template.content);
  } else {
    element.textContent = text;
  }
  return element;
}

function openText(node) {
  if (!node) return;
  openPopup(value(node, 'headline') || value(node, 'name'), 'text-popup');
  const topic = value(node, 'topic');
  if (topic) {
    const subtitle = document.createElement('p');
    subtitle.textContent = topic;
    popupContent.append(subtitle);
  }
  popupContent.append(prose(value(node, 'description')));
}

function openClip(clip, description, playlist, index) {
  openPopup(value(description, 'name') || value(description, 'headline') || clip.title, 'clip-popup');
  const video = document.createElement('video');
  video.controls = true;
  video.autoplay = true;
  video.playsInline = true;
  if (clip.image) video.poster = clip.image;
  const status = document.createElement('p');
  status.hidden = true;
  status.setAttribute('role', 'status');
  status.textContent = 'This video could not be played.';
  video.addEventListener('error', () => { status.hidden = false; });
  video.src = clip.source;
  popupContent.append(video, status);
  const transport = document.createElement('div');
  transport.className = 'transport';
  const control = (label, action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', action);
    transport.append(button);
    return button;
  };
  const playNeighbor = delta => {
    const next = index + delta;
    if (playlist === pulp) openClip(pulp[next], null, pulp, next);
    else openLinearClip(next);
  };
  if (playlist) control('Previous', () => playNeighbor(-1)).disabled = index === 0;
  control('Stop', () => { video.pause(); if (video.readyState) video.currentTime = 0; });
  if (playlist) control('Next', () => playNeighbor(1)).disabled = index === playlist.length - 1;
  popupContent.append(transport);
  if (description) popupContent.append(prose(value(description, 'description'), 'video-description'));
}

$('#close-popup').addEventListener('click', () => popup.close());
popup.addEventListener('close', () => {
  if (popup.open) return;
  $('video', popupContent)?.pause();
  popupContent.replaceChildren();
});
popup.addEventListener('click', event => {
  if (event.target === popup) {
    const { left, right, top, bottom } = popup.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) popup.close();
  }
});

const logo = art('logo').replace('-37.35 64.9)', '-37.35 73.9)');
const starterMark = $('#starter-mark');
starterMark.innerHTML = group(logo, 'transform="translate(619 345) scale(1.65) translate(-72.3 -22.15)"');
const enter = $('#enter');
enter.addEventListener('click', () => showModule('linear'));
function playIntro() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (intro.readyState) intro.currentTime = 0;
  intro.play().catch(() => {});
}
intro.addEventListener('playing', () => intro.classList.add('playing'));
for (const event of ['ended', 'error', 'pause']) {
  intro.addEventListener(event, () => intro.classList.remove('playing'));
}
playIntro();
enter.addEventListener('pointerenter', () => {
  music.pause();
  rollover.currentTime = 0;
  rollover.play().catch(() => {});
});
$('#starter').addEventListener('pointerdown', event => {
  if (!event.target.closest('[role="button"]')) music.play().catch(() => {});
});
music.play().catch(() => {});

const modelLabels = {
  field: 'Syd Field', vogler: 'Christoph Vogler', campbell: 'Joseph Campbell',
  aristotle: 'Aristotle', freytag: 'Gustav Freytag', kruetzen: 'Michaela Krützen'
};
const structureParts = {
  field: 'fieldStructure_mc', vogler: 'voglerStructure_mc', campbell: 'campbellStructure_mc',
  aristotle: 'aristotleStructure_mc', freytag: 'freytagStructure_mc'
};
const biography = {
  field: ['SydField', 'about'], aristotle: ['Aristotle', 'about'], freytag: ['Freytag', 'about'],
  kruetzen: ['Kruetzen', 'about'], campbell: ['VoglerCampbell', 'aboutCampbell'],
  vogler: ['VoglerCampbell', 'aboutVogler']
};
const acts = {
  SydField: ['setup', 'confrontation', 'resolution'],
  Aristotle: ['prolog', 'epeisodion', 'exodos', 'peripetie', 'anagnorisis'],
  VoglerCampbell: ['campbellDeparture', 'campbellDescent', 'campbellReturn', 'voglerIsolation', 'voglerDescent', 'voglerReturn'],
  Freytag: ['expositionFreytag:exposition', 'risingAction', 'climaxFreytag:climax', 'fallingAction', 'resolutionFreytag:resolution']
};
let linearReady = false;
let selection = 'silence';
let strip;
let graph;
let offset = [0, 0];
let zoom = 1;

function clipDescription(index) {
  if (index < 18) return xml.VoglerCampbell.querySelector(`station${index + 1}`);
  if (index < 20) return xml.SydField.querySelector(`plotPoint${index - 17}`);
  return xml.Kruetzen.querySelector('backstorywound');
}

function openLinearClip(index) {
  const list = films[selection];
  openClip(list[index], clipDescription(index), list, index);
}

function setFilm(film) {
  selection = film;
  $('#film-picker').value = film;
  strip.replaceChildren();
  films[film].forEach((clip, index) => {
    const button = document.createElement('button');
    const image = new Image();
    const caption = document.createElement('span');
    image.src = clip.image;
    image.alt = '';
    button.type = 'button';
    button.setAttribute('aria-label', clip.title);
    caption.textContent = clip.title;
    button.append(image, caption);
    button.addEventListener('click', () => openLinearClip(index));
    button.addEventListener('pointerenter', () => highlightStation(index, true));
    button.addEventListener('pointerleave', () => highlightStation(index, false));
    strip.append(button);
  });
  strip.scrollLeft = 0;
}

function highlightStation(index, on) {
  $$('[data-clip]', graph).filter(node => Number(node.dataset.clip) === index).forEach(node => {
    node.classList.toggle('highlight', on);
    const label = part(node.closest('[data-model]'), node.dataset.part.replace('_btn', '_txt'));
    if (label) {
      const text = $('text', label);
      if (text) text.textContent = on ? films[selection][index].title : '';
    }
  });
}

function bindClipPoint(node, index) {
  if (!node) return;
  node.dataset.clip = index;
  if (/^station\d+_btn$/.test(node.dataset.part)) {
    node.removeAttribute('opacity');
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    marker.setAttribute('r', node.dataset.symbol.endsWith('Vogler') ? '5.5' : '5');
    marker.setAttribute('class', 'station-marker');
    node.replaceChildren(marker);
  }
  bind(node, value(clipDescription(index), 'name') || films.silence[index].title, () => openLinearClip(index));
  for (const [event, on] of [['pointerenter', true], ['pointerleave', false], ['focus', true], ['blur', false]]) {
    node.addEventListener(event, () => {
      highlightStation(index, on);
      strip.children[index]?.classList.toggle('highlight', on);
    });
  }
}

function moveGraph() {
  graph.setAttribute('transform', `translate(${640 + offset[0]} ${400 + offset[1]}) scale(${zoom}) translate(-410 50)`);
}

function draggable(node, changed) {
  let point;
  node.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('[role="button"]')) return;
    point = [event.clientX, event.clientY];
    node.setPointerCapture(event.pointerId);
    node.classList.add('dragging');
  });
  node.addEventListener('pointermove', event => {
    if (!point) return;
    const scale = stage.getBoundingClientRect().width / 1280;
    changed((event.clientX - point[0]) / scale, (event.clientY - point[1]) / scale);
    point = [event.clientX, event.clientY];
  });
  node.addEventListener('lostpointercapture', () => {
    point = null;
    node.classList.remove('dragging');
  });
}

function openAbout() {
  openPopup('About STELA', 'about-popup');
  const original = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  original.innerHTML = art('about');
  const branding = document.createElement('div');
  branding.className = 'about-branding';
  branding.innerHTML = `<svg viewBox="-40 -16 160 105" role="img" aria-label="STELA">${logo}</svg>`;
  const university = new Image();
  university.src = $('image', original).getAttribute('href');
  university.alt = 'Hochschule Darmstadt';
  branding.append(university);
  popupContent.append(branding);

  const lines = $$('text', original).map(node => node.textContent.trim()).filter(Boolean);
  const project = lines.filter(line => /^(STELA is|The project formed|the help of)/.test(line));
  const credits = lines.slice(lines.findIndex(line => line.startsWith('The movies')), lines.indexOf('ABOUT STELA'));
  const append = (tag, content) => {
    const element = document.createElement(tag);
    element.textContent = content;
    popupContent.append(element);
  };
  append('p', project[0]);
  append('p', project.slice(1).join(' '));
  append('h2', 'Credits');
  append('p', credits[0]);
  const list = document.createElement('ul');
  for (const line of credits.slice(1, 4)) {
    const item = document.createElement('li');
    item.textContent = line;
    list.append(item);
  }
  popupContent.append(list);
  append('p', credits.slice(4).join(' ').replace(/^Ido /, 'I do '));
  append('p', lines.find(line => line.startsWith('Intro music')));
}

function alignTheoryGuides() {
  const layer = (model, name) => $(`[data-model="${model}"] > [data-layer="${name}"]`, graph);

  const minuteTicks = [[106, 10], [180, 20], [250, 30], [431, 60], [619, 90], [729, 105], [830, 120]];
  layer('field', 'lines').innerHTML = minuteTicks.map(([x]) =>
    `<path class="theory-guide" d="M${x} 0 V247"/>`).join('');
  layer('field', 'minutes').innerHTML =
    '<text class="theory-label" x="27" y="263">minutes</text>' +
    minuteTicks.map(([x, minute]) =>
      `<text class="theory-label" x="${x}" y="263" text-anchor="middle">${minute}</text>`).join('');
  layer('field', 'backstory').innerHTML =
    '<path class="theory-guide" d="M180 65 H28 m5 -3 -5 3 5 3"/>' +
    '<text class="theory-label" x="36" y="59">Back Story</text>';

  const actStarts = [22.5, 154.55, 361.6, 588.65, 710.65];
  layer('freytag', 'dash').innerHTML = actStarts.map((x, index) =>
    `<path class="theory-guide act-guide" d="M${x} -285 V0"/>` +
    `<text class="theory-label act-label" x="${x + 12}" y="-266">${index + 1}. Act</text>`).join('');
  for (const label of $$('text', layer('freytag', 'desc'))) {
    if (/^[1-5]\. Act$/.test(label.textContent.trim())) label.remove();
  }

  for (const [word, line, x, direction] of [
    ['periWord', 'linePeri', 561.25, -1], ['anaWord', 'lineAna', 669.25, 1]
  ]) {
    const caption = layer('aristotle', word);
    const name = $('text', caption).textContent.trim();
    caption.innerHTML = `<text class="aristotle-label" x="${x + direction * 40}" y="-24" ` +
      `text-anchor="${direction < 0 ? 'end' : 'start'}">${name}</text>`;
    layer('aristotle', line).innerHTML =
      `<path class="aristotle-guide" d="M${x + direction * 13} -5 L${x + direction * 37} -20"/>`;
  }
}

function initLinear() {
  const svg = $('#linear .art');
  const models = Object.keys(modelLabels);
  const diagrams = models.map(model => group(art(model), `data-model="${model}" hidden`)).join('');
  svg.innerHTML = group(
    '<rect class="drag-surface" x="-1400" y="-1000" width="4000" height="2200" fill="transparent"/>' +
    group(art('timeline'), 'id="timeline"') +
    '<g class="time-axis" aria-label="Time increases to the right"><path d="M27 0 H825 M819 -3 L825 0 L819 3"/><text x="825" y="15" text-anchor="end">time</text></g>' +
    diagrams,
    'id="diagram"'
  ) + group(art('compass'), 'id="compass" transform="translate(640 400) scale(.73)"') + group(logo, 'transform="translate(100 50)"') +
    group(art('table'), 'id="table" transform="translate(250 10) scale(.94 1)"') +
    group(art('menu'), 'id="menu" transform="translate(1210 250)"');
  graph = $('#diagram', svg);
  moveGraph();
  const voglerLayers = $('[data-model="vogler"]', graph);
  for (const [layer, y] of [['ordinaryW', -163], ['specialW', 163]]) {
    const decoration = $(`[data-layer="${layer}"]`, voglerLayers);
    const label = $('text', decoration).textContent.trim();
    decoration.innerHTML = `<text class="world-label" x="425" y="${y}" text-anchor="middle" dominant-baseline="central">${label}</text>`;
  }
  const compass = $('#compass', svg);
  const panGraph = (dx, dy) => {
    offset[0] += dx;
    offset[1] += dy;
    moveGraph();
  };
  draggable(graph, panGraph);
  draggable(compass, panGraph);
  compass.addEventListener('lostpointercapture', () => compass.setAttribute('hidden', ''));
  strip = $('#films');
  setFilm(selection);

  const table = $('#table', svg);
  const tableTitle = $('[data-layer="DramaStructure"]', table);
  tableTitle.innerHTML = '<text x="508.5" y="86" text-anchor="middle" ' +
    'dominant-baseline="central" font-size="89" opacity=".05078125">Drama Structure</text>';
  const archetypeButton = part(table, 'arch_btn');
  archetypeButton.setAttribute('transform', 'translate(951.6 111) scale(1.063829787 1)');
  bind(archetypeButton, 'View archetypes', () => showModule('archetypes'));
  archetypeButton.setAttribute('hidden', '');
  for (const model of models) {
    const diagram = $(`[data-model="${model}"]`, graph);
    // These FLA symbols start transparent and fade in on the Flash timeline.
    // Reveal their outer instances while preserving opacity inside the artwork.
    if (['aristotle', 'field', 'freytag'].includes(model)) {
      for (const layer of diagram.children) {
        for (const instance of layer.children) {
          if (instance.getAttribute('opacity') === '0') instance.removeAttribute('opacity');
        }
      }
    }
    const structure = part(table, structureParts[model]);
    if (structure) structure.setAttribute('hidden', '');
    const toggle = part(table, `${model}_btn`);
    toggle?.setAttribute('aria-pressed', 'false');
    if (toggle) {
      const label = $('text', toggle);
      label.textContent = label.textContent.trim().replace(/\s+/g, ' ');
      const matrix = label.getCTM();
      const rootMatrix = svg.getCTM();
      if (matrix && rootMatrix) {
        const localScale = Math.abs(rootMatrix.inverse().multiply(matrix).d);
        if (localScale) label.style.fontSize = `${11 / localScale}px`;
      }
    }
    bind(toggle, modelLabels[model], () => {
      const visible = diagram.hasAttribute('hidden');
      toggle.setAttribute('aria-pressed', String(visible));
      diagram.toggleAttribute('hidden', !visible);
      structure?.toggleAttribute('hidden', !visible);
      if (model === 'vogler') archetypeButton.toggleAttribute('hidden', !visible);
    });
    const [book, chapter] = biography[model];
    const buttonName = `about${model[0].toUpperCase()}${model.slice(1)}_btn`;
    bind(part(table, buttonName), `About ${modelLabels[model]}`, () => openText(xml[book].querySelector(chapter)));
  }
  for (const [book, keys] of Object.entries(acts)) {
    keys.forEach(key => {
      const [name, tag = name] = key.split(':');
      const info = xml[book].querySelector(tag);
      bind(part(table, `${name}_btn`), value(info, 'headline'), () => openText(info));
      if (book === 'Aristotle' && ['peripetie', 'anagnorisis'].includes(name)) {
        bind($(`[data-model="aristotle"] [data-layer="${name}"]`, graph), value(info, 'headline'), () => openText(info));
      }
    });
  }
  for (const [model, stations] of Object.entries(STELA_STATIONS)) {
    const diagram = $(`[data-model="${model}"]`, graph);
    for (const [name, index] of Object.entries(stations)) bindClipPoint(part(diagram, name), index);
  }
  alignTheoryGuides();
  bindClipPoint(part(graph, 'plotPoint1_btn'), 18);
  bindClipPoint(part(graph, 'plotPoint2_btn'), 19);
  const kruetzen = $('[data-model="kruetzen"]', graph);
  const backstory = part(kruetzen, 'backstoryWound_btn');
  backstory.removeAttribute('opacity');
  backstory.setAttribute('transform', 'translate(-74 0)');
  backstory.innerHTML = '<circle class="backstory-bubble" r="44"/>' +
    '<text text-anchor="middle"><tspan x="0" y="-5">Michaela Krützen</tspan>' +
    '<tspan x="0" y="10">Backstory Wound</tspan></text>';
  part(kruetzen, 'Arrow_24').remove();
  $('[data-layer="line"]', kruetzen).innerHTML =
    '<path class="backstory-arrow" d="M27 0 H-30 M-118 0 H-144 M-138 -3 L-144 0 L-138 3"/>';
  bindClipPoint(backstory, 20);
  const tableLayers = $$(':scope > g', table).filter(layer => layer.dataset.layer !== 'hideTable');
  bind(part(table, 'showTable_btn'), 'Show or hide drama structure', () => {
    const hidden = tableLayers[0].hasAttribute('hidden');
    tableLayers.forEach(layer => layer.toggleAttribute('hidden', !hidden));
  });
  const aboutHint = part(table, 'about_mc');
  aboutHint?.setAttribute('hidden', '');
  for (const node of $$('[data-part^="about"][role="button"]', table)) {
    node.addEventListener('pointerenter', () => aboutHint?.removeAttribute('hidden'));
    node.addEventListener('pointerleave', () => aboutHint?.setAttribute('hidden', ''));
  }

  const menu = $('#menu', svg);
  let menuOffset = [1210, 250];
  draggable(menu, (dx, dy) => {
    menuOffset = [menuOffset[0] + dx, menuOffset[1] + dy];
    menu.setAttribute('transform', `translate(${menuOffset.join(' ')})`);
  });
  const zoomLevels = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  function stepZoom(direction) {
    const next = zoomLevels.indexOf(zoom) + direction;
    if (next < 0 || next >= zoomLevels.length) return;
    const ratio = zoomLevels[next] / zoom;
    offset = offset.map(distance => distance * ratio);
    zoom = zoomLevels[next];
    moveGraph();
  }
  bind(part(menu, 'zoomIn_btn'), 'Zoom in', () => stepZoom(1));
  bind(part(menu, 'zoomOut_btn'), 'Zoom out', () => stepZoom(-1));
  bind(part(menu, 'fullscreen_mc'), 'Fullscreen', () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  });
  bind(part(menu, 'help_btn'), 'Help', () => openClip({ title: 'Help', source: 'video/Help.mp4' }));
  bind(part(menu, 'about_btn'), 'About', openAbout);
  $('#film-picker').addEventListener('change', event => {
    const film = event.target.value;
    if (film === 'pulp') {
      event.target.value = selection;
      showModule('nonlinear');
    } else {
      setFilm(film);
    }
  });
  linearReady = true;
}

// Line drawings of the roles' narrative functions, on a shared 48 × 48 grid.
const archetypeIllustrations = {
  hero: '<path d="M24 5 39 11v13c0 8-7 14-15 19C16 38 9 32 9 24V11z"/><path d="m24 13 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/>',
  allie: '<circle cx="15" cy="13" r="5"/><circle cx="33" cy="13" r="5"/><path d="M6 35V27a6 6 0 0 1 6-6h6l6 6 6-6h6a6 6 0 0 1 6 6v8M13 36v-8l7 6 4-3 4 3 7-6v8"/>',
  shadow: '<path d="M24 6C12 6 6 14 6 24s6 18 18 18 18-8 18-18S36 6 24 6Z"/><path d="M24 6v36c12 0 18-8 18-18S36 6 24 6Z" fill="currentColor"/><path d="m11 20 9 3"/><path d="m28 23 9-3" stroke="var(--motif-paper,white)"/>',
  shapeshifter: '<path d="M21 9C11 6 5 12 5 21c0 8 4 13 11 17l5-5M27 39c10 3 16-3 16-12 0-8-4-13-11-17l-5 5M11 20l6 2m14 4 6 2M22 20l5 4-5 4m4-13 1 5 5-1m-10 14-1-5-5 1"/>',
  trickster: '<path d="M11 29c-7-5-7-15 1-19l2 6 10 5 10-5 2-6c8 4 8 14 1 19l-5 9H16zM16 27l4 2m8 0 4-2m-12 6q4 4 8 0"/><circle cx="11" cy="8" r="2"/><circle cx="37" cy="8" r="2"/>',
  herald: '<path d="m7 20 10 1 17-11v28L17 27l-10 1zM14 28l3 11h6l-2-9m17-12 5-3m-5 9h6m-6 6 5 3"/>',
  threshold: '<path d="M8 41h32M12 40V20a12 12 0 0 1 24 0v20M18 40V22a6 6 0 0 1 12 0v18M16 30h16m-9-6 5 6-5 6"/>',
  mentor: '<path d="M8 31 24 26l16 5v10l-16-4-16 4zM24 27v10M18 13a6 6 0 1 1 9 5l-3 4-3-4a6 6 0 0 1-3-5zM24 3v2m-12 2 2 2m20 0 2-2"/>'
};

function archetypeDrawing(role) {
  return `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" ` +
    `stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${archetypeIllustrations[role]}</svg>`;
}

const archetypes = ['hero', 'allie', 'shadow', 'shapeshifter', 'trickster', 'herald', 'threshold', 'mentor'];
let archetypesReady = false;
function initArchetypes() {
  const svg = $('#archetypes .art');
  svg.innerHTML = group(art('archetypes'), 'transform="translate(640 400)"');
  const wheel = part(svg, 'buttons_mc');
  part(svg, 'hint_mc')?.setAttribute('hidden', '');
  const heading = $('#archetype-heading');
  const description = $('#archetype-description');
  const portrait = $('#archetype-illustration');
  const choices = $('#archetype-choices');
  const buttons = archetypes.map((key, index) => part(wheel, `button${index + 1}_mc`));
  const initial = buttons.map(button => button.getAttribute('transform'));
  const roles = archetypes.map(key => xml.Archetypes.querySelector(key));
  const labels = roles.map(node => value(node, 'headline'));
  const chips = labels.map((label, index) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.innerHTML = archetypeDrawing(archetypes[index]);
    chip.append(document.createTextNode(label));
    choices.append(chip);
    return chip;
  });

  const ringTones = ['#e0d8dc', '#e9e1e4', '#d2c8cf', '#e2dadf', '#ece5e8', '#d9cfd5', '#ddd3d8', '#e6dce1'];
  const badges = buttons.map((button, index) => {
    button.classList.add('archetype-segment');
    button.style.setProperty('--segment-tone', ringTones[index]);
    const segment = $('path', button);
    segment.classList.add('archetype-segment-fill');
    const box = button.getBBox();
    const { e: x, f: y } = button.transform.baseVal.getItem(0).matrix;
    const centerX = x + box.x + box.width / 2;
    const centerY = y + box.y + box.height / 2;
    const radius = 284 / Math.hypot(centerX, centerY);
    const badge = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    badge.setAttribute('class', 'archetype-wheel-badge');
    badge.setAttribute('transform', `translate(${centerX * radius - x} ${centerY * radius - y})`);
    badge.innerHTML = '<circle r="30"/><g class="archetype-wheel-drawing">' +
      archetypeDrawing(archetypes[index]).replace('<svg ', '<svg x="-21" y="-21" width="42" height="42" ') + '</g>';
    button.append(badge);
    return $('.archetype-wheel-drawing', badge);
  });
  badges.forEach(badge => badge.setAttribute('transform', 'rotate(23)'));

  function selectRole(index) {
    const angle = [-90, -135, -180, 135, 90, 45, 0, -45][index];
    wheel.setAttribute('transform', `translate(-358.1 20.15) rotate(${angle}) scale(.4972)`);
    buttons.forEach((button, i) => {
      button.setAttribute('transform', initial[i] + (i === index ? ' scale(1.1)' : ''));
      for (const control of [button, chips[i]]) control.setAttribute('aria-pressed', String(i === index));
    });
    badges.forEach(badge => badge.setAttribute('transform', `rotate(${-angle})`));
    heading.textContent = labels[index];
    portrait.innerHTML = archetypeDrawing(archetypes[index]);
    $('#archetype-selection').hidden = false;
    description.replaceChildren();
    for (const line of value(roles[index], 'description').split(/\n/).map(line => line.trim()).filter(Boolean)) {
      const isHeading = line.length < 65 && /[A-Z]/.test(line) && line === line.toUpperCase();
      const element = document.createElement(isHeading ? 'h3' : 'p');
      element.textContent = line;
      description.append(element);
    }
    description.hidden = false;
    description.scrollTop = 0;
  }

  buttons.forEach((button, index) => {
    button.setAttribute('aria-pressed', 'false');
    chips[index].setAttribute('aria-pressed', 'false');
    bind(button, labels[index], () => selectRole(index));
    chips[index].addEventListener('click', () => selectRole(index));
  });
  bind(part(svg, 'back_btn'), 'Back to Linear Storytelling', () => showModule('linear'));
  part(svg, 'closeHint_mc')?.setAttribute('hidden', '');
  archetypesReady = true;
}

const chronologicalOrder = [4, 1, 2, 7, 0, 8, 3, 5, 6];
const filmOrder = [0, 1, 2, 3, 4, 5, 6, 7, 8];
// Coordinates are relative to the stage center, as in MainNL.
const chronology = [[-246,40],[-545,50],[-484,-60],[80,0],[-605,130],[272,140],[490,-90],[-360,-60],[-165,130]];
const storyReturn = [[-246,-130],[-545,0],[-484,110],[80,-70],[-605,80],[272,0],[490,-50],[-360,110],[-165,-150]];
const plot = [[-607,130],[-545,0],[-485,160],[-280,-70],[-60,80],[-30,0],[160,-50],[435,110],[590,-150]];
const sceneBands = ['prologue_mc','preludeVM_mc','preludeBS_mc','vincentMia_mc','preludeGW1_mc','preludeGW2_mc','goldWatch_mc','bonnieSituation_mc','epilogue_mc'];
const chronologyBands = [-269,-581,-513,-110,-629,267,278,-363,-225];
const plotBands = [-629,-585,-517,-461,-84,-36,-25,430,524];
function initNonlinear() {
  const svg = $('#nonlinear .art');
  svg.innerHTML = group(art('dashes') + art('rectangles') +
    '<polyline id="sequence-line" fill="none" stroke="#ccc"/>' +
    pulp.map((clip, index) => group(
      `<circle r="${[3,6,7].includes(index) ? 18 : 10}" class="hit-area"/>` +
      group(art('dot'), [3,6,7].includes(index) ? '' : 'transform="scale(.3)"'),
      `class="nonlinear-node" data-scene="${index}"`
    )).join(''), 'transform="translate(640 400)"') +
    group(art('plot'), 'id="plot-toggle" transform="translate(80.25 240.45)"') +
    group(art('story'), 'id="story-toggle" transform="translate(80.25 240.45)"') +
    group(art('nonlinearClose'), 'transform="translate(1220 30)"');
  const plotToggle = $('#plot-toggle', svg);
  const storyToggle = $('#story-toggle', svg);
  const nodes = $$('.nonlinear-node', svg);
  const bands = sceneBands.map(name => part(svg, name));
  const line = $('#sequence-line', svg);
  let animation;
  const layout = (positions, order, isPlot, animate) => {
    cancelAnimationFrame(animation);
    const from = nodes.map(node => (node.getAttribute('transform') || 'translate(0 0)').match(/-?[\d.]+/g).map(Number));
    const start = performance.now();
    const paintFrame = now => {
      let complete = true;
      const points = positions.map(([x, y], index) => {
        const progress = animate ? Math.max(0, Math.min(1, (now - start - order.indexOf(index) * 45) / 300)) : 1;
        if (progress < 1) complete = false;
        const ease = 1 - (1 - progress) ** 3;
        const xy = [from[index][0] + (x - from[index][0]) * ease, from[index][1] + (y - from[index][1]) * ease];
        nodes[index].setAttribute('transform', `translate(${xy.join(' ')})`);
        return xy;
      });
      line.setAttribute('points', order.map(index => points[index].join(',')).join(' '));
      if (!complete) animation = requestAnimationFrame(paintFrame);
    };
    paintFrame(start);
    bands.forEach((node, index) => {
      node.transform.baseVal.getItem(0).matrix.e = (isPlot ? plotBands : chronologyBands)[index];
      node.style.opacity = '0';
    });
    part(svg, 'time_mc')?.toggleAttribute('hidden', !isPlot);
    plotToggle.toggleAttribute('hidden', isPlot);
    storyToggle.toggleAttribute('hidden', !isPlot);
  };
  layout(chronology, chronologicalOrder, false, false);
  nodes.forEach((node, index) => {
    bind(node, pulp[index].title, () => openClip(pulp[index], null, pulp, index));
    for (const [event, on] of [['pointerenter', true], ['pointerleave', false], ['focus', true], ['blur', false]]) {
      node.addEventListener(event, () => { bands[index].style.opacity = on ? '1' : '0'; });
    }
  });
  bind(plotToggle, 'Plot', () => layout(plot, filmOrder, true, true));
  bind(storyToggle, 'Story', () => layout(storyReturn, chronologicalOrder, false, true));
  bind(part(svg, 'back_btn'), 'Back to Linear Storytelling', () => {
    cancelAnimationFrame(animation);
    showModule('linear');
  });
}

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || popup.open || event.defaultPrevented) return;
  if (!sections.nonlinear.hidden || !sections.archetypes.hidden) showModule('linear');
  else if (!sections.linear.hidden) showModule('starter');
});

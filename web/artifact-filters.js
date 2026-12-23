(() => {
  'use strict';

  // 아티팩트 효과 조건 (1~3개, 조건 사이마다 AND / OR)
  const MAX_CONDITIONS = 3;
  const TARGETS = [['any', '대상 전체'], ['self', '자신'], ['all', '모든 용병'], ['enemy', '적']];
  const ACTIVATIONS = [
    ['any', '발동 조건 전체'], ['plain', '조건 없는 효과'],
    ['conditional', '장착·세트 조건 효과'], ['sub', '보조옵션'],
  ];
  const TARGET_PREFIX = { all: '모든 용병의 ', enemy: '적들의 ' };
  // 같은 효과인데 글이 다른 것 (띄어쓰기 뺀 글 기준)
  const SAME_EFFECT = {
    즉사확률: '즉사 공격 확률', 축복확률: '축복 공격 확률', 저주확률: '저주 공격 확률',
    오브확률: '뿔레 오브 획득 확률', 조각획득확률: '뿔레조각 획득 확률',
    정수획득확률: '뿔레정수 획득 확률', 토큰획득확률: '뿔레 토큰 획득 확률',
    입자확률: '뿔레 입자 획득 확률', 아티팩트드랍확률: '아티팩트 획득 확률',
    소울번확률: '소울번', 데미지중첩: '같은 대상 일반 공격시 데미지 중첩',
    '행배증폭/나비화': '행운 배수 증폭', 행배증폭: '행운 배수 증폭', 치배증폭: '치명타 배수 증폭',
    '절대명중/용변신': '절대명중 확률', '공속+기본공격쿨다운X': '공격 속도 +기본 공격 쿨다운 X',
  };
  // 유저 약어 → 효과 이름
  const ALIASES = {
    뎀: '데미지', 베뎀: '베이스 데미지', 추뎀: '추가 데미지', 신뎀: '신성 데미지', 최뎀: '최종 데미지',
    성뎀: '성장 데미지', 클뎀: '클릭 데미지', 연뎀: '연타 데미지', 뎀증: '데미지 증폭', 뎀중첩: '같은 대상 일반 공격시 데미지 중첩',
    체감: '최대 체력 감소', 공속: '공격 속도', 물깎: '물리 저항력 감소', 마깎: '마법 저항력 감소', 클깎: '클릭 저항력 감소',
    카취: '카오스 취약성', 소클확: '소울 클릭 확률', 소클배: '소울 클릭 배수', 소클배증: '소울 클릭 배수 증폭',
    자클속: '자동 클릭 속도', 자클확: '자동 클릭 확률', 자클뎀: '자동 클릭 데미지',
    추클확: '추가 클릭 확률', 추클뎀: '추가 클릭 데미지', 추클뎀증: '추가 클릭 데미지 증폭',
    크배: '클릭 크리티컬 배수', 크확: '클릭 크리티컬 확률', 강배: '강타 배수', 강확: '강타 확률', 강배증: '강타 배수 증폭',
    연확: '연타 확률', 행확: '행운 확률', 행배: '행운 배수', 행배증: '행운 배수 증폭',
    치확: '치명타 확률', 치배: '치명타 배수', 치배증: '치명타 배수 증폭', 치딜감: '치명타 딜레이 감소',
    집공: '집중 공격 확률', 선공: '선제 공격 확률', 골저: '골드 저장량', 골획: '골드 획득량',
    아획: '아이템 획득 확률', 정수획: '뿔레정수 획득 확률', 조각확: '뿔레조각 획득 확률', 오브확: '뿔레 오브 획득 확률',
    토큰확: '뿔레 토큰 획득 확률', 입자확: '뿔레 입자 획득 확률', 아티확: '아티팩트 획득 확률',
    피지감: '피격 지속시간 감소', 피확: '피격 회피 확률', 피뎀증: '피격시 데미지 증가', 회감: '회피 확률 감소',
    공확: '공포 극복 확률', 무관: '공격 무효화 관통', 면제: '피해 면제 효과 감소', 절명: '절대명중 확률',
    더블: '더블 어택 확률', 봉무: '봉인 무효화 확률', 즉공속: '즉시 공격 속도', 즉공확: '즉시 공격 확률', 즉공뎀: '즉시 공격 데미지',
  };

  let conditions = [];
  let catalogue = [];           // {key, label, search, count}
  let kinds = new Map();        // key → catalogue 항목
  let changed = () => {};
  let nextId = 1;
  const parsed = new WeakMap(); // 효과 → {key, target, conditional, sub, penalty, search}

  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
  ));
  const compact = value => String(value ?? '').replace(/\s/g, '');
  const normalize = value => compact(value).toLocaleLowerCase();

  function parseEffect(effect) {
    const description = effect.description || '';
    const [, prefix, body] = description.match(/^((?:\([^)]*\)|\[[^\]]*\])\s*)?(.*)$/s);
    // 끝에 붙은 수치 (+5%, 0.99%, +0.6) 떼기
    let name = body.replace(/\s*[+-]?\s*\d[\d.,]*\s*%?\s*$/, '').trim();
    let target = 'self';
    const start = compact(name);
    if (/^모든용병의/.test(start)) { target = 'all'; name = name.replace(/^모\s*든\s*용\s*병\s*의\s*/, ''); }
    else if (/^모용/.test(start)) { target = 'all'; name = name.replace(/^모용\s*/, ''); }
    else if (/^적들의/.test(start)) { target = 'enemy'; name = name.replace(/^적들의\s*/, ''); }
    else if (start === '적둔화감소') { target = 'enemy'; name = '둔화 효과 감소'; }
    name = SAME_EFFECT[compact(name)] || name;
    return {
      name, target, key: normalize(name), conditional: Boolean(prefix), sub: Boolean(effect.is_sub),
      penalty: /-\s*\d[\d.,]*\s*%?\s*$/.test(body), // '강타 확률 -3.2%' 처럼 깎이는 효과
      search: normalize(description) + '|' + normalize((TARGET_PREFIX[target] || '') + name),
    };
  }

  function build(rows) {
    const found = new Map();
    rows.forEach(artifact => {
      const seen = new Set();
      (artifact.effects_resolved || []).forEach(effect => {
        const info = parseEffect(effect);
        parsed.set(effect, info);
        if (!info.key || info.penalty) return;
        if (!found.has(info.key)) found.set(info.key, { spellings: new Map(), targets: new Set(), count: 0 });
        const item = found.get(info.key);
        // 게임 글이 줄바꿈 자리에서 띄어진 것이 있어 가장 많이 나온 글을 이름으로 씀
        item.spellings.set(info.name, (item.spellings.get(info.name) || 0) + 1);
        item.targets.add(info.target);
        if (!seen.has(info.key)) { seen.add(info.key); item.count += 1; }
      });
    });
    const aliasOf = new Map();
    Object.entries(ALIASES).forEach(([alias, label]) => {
      const key = normalize(label);
      aliasOf.set(key, [...(aliasOf.get(key) || []), normalize(alias)]);
    });
    catalogue = [...found].map(([key, item]) => {
      const label = [...item.spellings].sort((a, b) => b[1] - a[1])[0][0];
      const only = item.targets.size === 1 ? TARGET_PREFIX[[...item.targets][0]] || '' : '';
      return { key, label: only + label, aliases: aliasOf.get(key) || [], count: item.count };
    }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));
    kinds = new Map(catalogue.map(item => [item.key, item]));
  }

  // 검색 글 → {target, text, key}. '모용 강확' 처럼 앞에 대상을 적으면 대상까지 읽음
  function readQuery(query) {
    let text = normalize(query);
    let target = null;
    for (const [prefix, value] of [['모든용병의', 'all'], ['모용', 'all'], ['적들의', 'enemy']]) {
      if (text.startsWith(prefix) && text.length > prefix.length) {
        text = text.slice(prefix.length);
        target = value;
        break;
      }
    }
    const item = kinds.get(text) || catalogue.find(entry => entry.aliases.includes(text));
    return { target, text, key: item ? item.key : '' };
  }

  function setQuery(condition, query) {
    condition.query = query.trim();
    condition.read = condition.query ? readQuery(condition.query) : null;
  }

  const labelFor = (item, target) => (
    target === 'all' && !item.label.startsWith(TARGET_PREFIX.all) ? TARGET_PREFIX.all : ''
  ) + item.label;

  const isActive = condition => Boolean(condition.query) || condition.target !== 'any' || condition.activation !== 'any';
  const activeConditions = () => conditions.filter(isActive);

  function effectMatches(effect, condition) {
    const info = parsed.get(effect);
    if (!info) return false;
    const { read } = condition;
    if (condition.target !== 'any' && info.target !== condition.target) return false;
    if (read) {
      if (read.target && info.target !== read.target) return false;
      if (read.key ? info.key !== read.key || info.penalty : !info.search.includes(read.text)) return false;
    }
    if (condition.activation === 'plain') return !info.conditional && !info.sub;
    if (condition.activation === 'conditional') return info.conditional;
    if (condition.activation === 'sub') return info.sub;
    return true;
  }

  // 위에서부터 차례로 묶음: (1 ○ 2) ○ 3
  function matches(artifact) {
    const effects = artifact.effects_resolved || [];
    return activeConditions().reduce((result, condition, index) => {
      const hit = effects.some(effect => effectMatches(effect, condition));
      if (index === 0) return hit;
      return condition.join === 'or' ? result || hit : result && hit;
    }, true);
  }

  const isHit = effect => activeConditions().some(condition => effectMatches(effect, condition));

  function describe(condition) {
    const parts = [];
    if (condition.target !== 'any') parts.push(TARGETS.find(([value]) => value === condition.target)[1]);
    if (condition.read) {
      const item = kinds.get(condition.read.key);
      parts.push(item ? labelFor(item, condition.read.target) : `'${condition.query}' 들어간 효과`);
    }
    if (condition.activation !== 'any') parts.push(ACTIVATIONS.find(([value]) => value === condition.activation)[1]);
    return parts.join(' · ');
  }

  function renderSummary() {
    const active = activeConditions();
    const summary = document.getElementById('af-summary');
    summary.hidden = active.length < 2;
    summary.innerHTML = active.reduce((text, condition, index) => {
      if (index === 0) return escape(describe(condition));
      const left = index === 2 && active[1].join !== condition.join ? `(${text})` : text;
      return `${left} <b>${condition.join === 'or' ? 'OR' : 'AND'}</b> ${escape(describe(condition))}`;
    }, '');
    document.getElementById('af-reset').hidden = !active.length && conditions.length < 2;
  }

  function update() {
    renderSummary();
    changed();
  }

  function closeSuggestions(input) {
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    input.nextElementSibling.hidden = true;
  }

  function choose(condition, input, key) {
    const { target } = condition.query ? readQuery(condition.query) : { target: null };
    input.value = labelFor(kinds.get(key), target);
    setQuery(condition, input.value);
    closeSuggestions(input);
    update();
  }

  function showSuggestions(condition, input) {
    const text = condition.read ? condition.read.text : '';
    const wanted = condition.read?.target;
    const items = catalogue.filter(item => (
      !text || normalize(item.label).includes(text) || item.aliases.some(alias => alias.includes(text))
    ));
    // 정확히 맞는 효과를 맨 위로
    if (condition.read?.key) items.sort((a, b) => (b.key === condition.read.key) - (a.key === condition.read.key));
    const list = input.nextElementSibling;
    list.innerHTML = items.length ? items.map((item, index) => (
      `<button type="button" role="option" tabindex="-1" id="af-option-${condition.id}-${index}" data-key="${escape(item.key)}" aria-selected="false">
        <span>${escape(labelFor(item, wanted))}</span>${wanted ? '' : `<small>${item.count}개</small>`}</button>`
    )).join('') : '<div class="mf-suggestion-empty">목록에 없는 말은 효과 글에서 그대로 찾습니다.</div>';
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    list.querySelectorAll('button').forEach(button => {
      button.addEventListener('pointerdown', event => event.preventDefault());
      button.addEventListener('click', () => choose(condition, input, button.dataset.key));
    });
  }

  function bindInput(condition, input) {
    let timer;
    input.addEventListener('focus', () => showSuggestions(condition, input));
    input.addEventListener('click', () => { if (input.nextElementSibling.hidden) showSuggestions(condition, input); });
    input.addEventListener('input', () => {
      setQuery(condition, input.value);
      showSuggestions(condition, input);
      clearTimeout(timer);
      timer = setTimeout(update, 200);
    });
    input.addEventListener('blur', () => closeSuggestions(input));
    input.addEventListener('keydown', event => {
      if (event.isComposing) return;
      const list = input.nextElementSibling;
      const options = [...list.querySelectorAll('button')];
      const selected = options.findIndex(option => option.getAttribute('aria-selected') === 'true');
      if (event.key === 'Escape') closeSuggestions(input);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (list.hidden) { showSuggestions(condition, input); return; }
        const index = Math.max(0, Math.min(options.length - 1, selected + (event.key === 'ArrowDown' ? 1 : -1)));
        options.forEach((option, position) => option.setAttribute('aria-selected', String(position === index)));
        if (options[index]) {
          input.setAttribute('aria-activedescendant', options[index].id);
          options[index].scrollIntoView({ block: 'nearest' });
        }
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!list.hidden && selected >= 0) choose(condition, input, options[selected].dataset.key);
        else closeSuggestions(input);
      }
    });
  }

  const optionsHTML = (list, current) => list.map(([value, label]) => (
    `<option value="${value}"${value === current ? ' selected' : ''}>${label}</option>`
  )).join('');

  function render(focusId = null) {
    const host = document.getElementById('af-list');
    host.innerHTML = conditions.map((condition, index) => `<div class="af-row" data-id="${condition.id}">
      ${index ? `<select class="af-join" aria-label="${index}번과 ${index + 1}번 조건 묶는 방법">
        ${optionsHTML([['and', 'AND (그리고)'], ['or', 'OR (또는)']], condition.join)}</select>`
    : '<span class="af-first">조건</span>'}
      <div class="mf-effect-picker">
        <input class="af-input" type="text" role="combobox" aria-autocomplete="list" autocomplete="off"
          aria-label="${index + 1}번 조건 효과" aria-expanded="false" aria-controls="af-options-${condition.id}"
          placeholder="효과 선택 또는 입력 (예: 강타 확률, 모용 행배)" value="${escape(condition.query)}">
        <div class="mf-suggestions" id="af-options-${condition.id}" role="listbox" aria-label="효과 목록" hidden></div>
      </div>
      <select class="af-target" aria-label="${index + 1}번 조건 대상">${optionsHTML(TARGETS, condition.target)}</select>
      <select class="af-activation" aria-label="${index + 1}번 조건 발동 조건">${optionsHTML(ACTIVATIONS, condition.activation)}</select>
      ${conditions.length > 1 ? `<button type="button" class="af-remove" aria-label="${index + 1}번 조건 삭제">삭제</button>` : ''}
    </div>`).join('');
    host.querySelectorAll('.af-row').forEach(row => {
      const condition = conditions.find(item => item.id === Number(row.dataset.id));
      bindInput(condition, row.querySelector('.af-input'));
      for (const field of ['join', 'target', 'activation']) {
        row.querySelector('.af-' + field)?.addEventListener('change', event => {
          condition[field] = event.target.value;
          update();
        });
      }
      row.querySelector('.af-remove')?.addEventListener('click', () => {
        conditions = conditions.filter(item => item !== condition);
        render();
        update();
      });
    });
    document.getElementById('af-add').disabled = conditions.length >= MAX_CONDITIONS;
    if (focusId !== null) host.querySelector(`[data-id="${focusId}"] .af-input`)?.focus();
  }

  const newCondition = () => ({ id: nextId++, join: 'and', query: '', read: null, target: 'any', activation: 'any' });

  function init(rows, onChange) {
    changed = onChange;
    build(rows);
    conditions = [newCondition()];
    document.getElementById('art-explorer').innerHTML = `<div class="af-heading"><h3>효과 조건</h3>
        <span>최대 ${MAX_CONDITIONS}개</span>
        <button type="button" id="af-add">+ 조건 추가</button>
        <button type="button" id="af-reset" hidden>조건 지우기</button></div>
      <div id="af-list"></div>
      <p id="af-summary" aria-live="polite" hidden></p>`;
    document.getElementById('af-add').addEventListener('click', () => {
      if (conditions.length >= MAX_CONDITIONS) return;
      const condition = newCondition();
      conditions.push(condition);
      render(condition.id);
      renderSummary();
    });
    document.getElementById('af-reset').addEventListener('click', () => {
      conditions = [newCondition()];
      render();
      update();
    });
    render();
  }

  window.ArtifactFilter = { init, matches, isHit };
})();

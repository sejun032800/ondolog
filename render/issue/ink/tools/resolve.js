/* 슬롯 계약 해석기 — 미리보기 전용(배포 HTML에는 JS가 없다).
   렌더 코드가 할 일을 그대로 흉내 낸다:
   1) data-variant 그룹에서 하나만 남김  2) data-repeat 전개  3) 빈 data-optional 제거 */
window.__resolve = (cfg) => {
  // 1. variant — 같은 부모 아래 변형끼리 한 그룹, 하나만 남긴다
  const groups = new Map();
  document.querySelectorAll("[data-variant]").forEach(el => {
    const p = el.parentElement;
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(el);
  });
  groups.forEach(list => {
    // v2.0.0 — 한 지면에 변형 묶음이 여럿이면 cfg.variants(배열)에서 그 묶음의 이름을 찾는다
    const want = [cfg.variant, ...(cfg.variants || [])];
    const keep = list.find(e => want.includes(e.dataset.variant)) || list[0];
    list.forEach(e => { if (e !== keep) e.remove(); });
  });

  // 2. repeat — 첫 자식이 틀, 나머지 견본은 지우고 n개로 전개.
  //    v2.0.1 — **겹친 반복**(columns > entries · rounds > questions > answers)도 펼친다: 바깥부터 하나씩 처리하고,
  //    복제로 새로 생긴 안쪽 반복을 다시 찾는다(처리한 상자는 표시했다가 끝에 지운다). 렌더러가 하는 순서와 같다
  const doneMark = "data-rx";
  let box;
  while ((box = document.querySelector(`[data-repeat]:not([${doneMark}])`))) {
    box.setAttribute(doneMark, "");
    const path = box.dataset.repeat;
    if ((cfg.keep || []).includes(path)) continue;   // 미리보기 — 견본 항목을 그대로 둔다(달력처럼 견본이 곧 정답인 칸)
    // v2.1.0 — 글자 목록(값이 글자 하나인 배열 · `@note.notUsed` 등)은 cfg.lists로 항목 글자를 그대로 넣는다(렌더러 slot_fill과 같음)
    const list = cfg.lists?.[path];
    const n = Array.isArray(list) ? list.length : (cfg.repeat?.[path] ?? cfg.repeat?.["*"] ?? 3);
    const tpl = box.firstElementChild;
    if (!tpl) continue;
    while (box.children.length > 1) box.lastElementChild.remove();
    if (Array.isArray(list) && list.length) {
      list.forEach((t, i) => { const c = i === 0 ? tpl : tpl.cloneNode(true); c.textContent = t; if (i) box.appendChild(c); });
      continue;
    }
    // v2.0.0 — 빈 배열(0개): 항목 틀까지 지운다 → 둘러싼 data-optional이 비어 상자째 빠진다
    if (n === 0) { tpl.remove(); continue; }
    for (let i = 1; i < n; i++) box.appendChild(tpl.cloneNode(true));
  }
  document.querySelectorAll(`[${doneMark}]`).forEach(e => e.removeAttribute(doneMark));

  // 2a. empty — v2.0.1 · 항목마다 값 유무가 다른 칸을 미리보기에서 흉내 낸다(선택자 안 슬롯 글자를 비움 → 아래 optional이 줄째 지운다).
  //     예: 인터뷰 Q4 근거 ".q:nth-child(-n+2) .basis". 렌더러는 데이터대로 비운다
  (cfg.empty || []).forEach(sel => document.querySelectorAll(sel).forEach(el => {
    (el.hasAttribute("data-slot") ? [el] : [...el.querySelectorAll("[data-slot]")]).forEach(s => { s.textContent = ""; });
  }));

  // 2a-2. v4.2.6 — 견본에서 비어 있는 슬롯(둘째 메모 · 물음마다의 AI 표시)에 값을 넣는 경우: optional이 지우기 전에 채운다(렌더러 순서와 같음)
  if (cfg.memo2 || cfg.ai2) document.querySelectorAll("[data-slot]").forEach(el => { const v = (cfg.text || {})[el.dataset.slot]; if (v) el.textContent = v; });

  // 2b. if — 참인 가지만 남긴다. cfg.ifs 에 없으면 지운다
  document.querySelectorAll("[data-if]").forEach(el => {
    if (!(cfg.ifs || []).includes(el.dataset.if)) el.remove();
  });

  // 3. optional — 안의 슬롯 값이 **전부** 비면 요소째 삭제.
  //    data-slot(글자)과 data-src(사진 경로)를 모두 센다.
  //    v2.1.0 — 반복 상자(data-repeat)도 슬롯으로 센다: 항목이 0개(또는 글자가 모두 빈)면 빈 칸이다.
  //    그래서 빈 글자 목록(`@note.notUsed` = [])이면 둘러싼 묶음이 **제목째** 빠진다 — 렌더러 slot_fill(항목 없는 반복 = 빈 슬롯)과 같다.
  //    안쪽부터 판정한다(문서 역순) — 안쪽 묶음이 빠진 뒤 바깥 묶음을 본다
  document.querySelectorAll('[data-optional="src"]').forEach(el => { el.__srcs = [...el.querySelectorAll("[data-src]")].map(n => n.dataset.src); });
  [...document.querySelectorAll("[data-optional]")].reverse().forEach(el => {
    if (!el.isConnected) return;
    // v4.2.2 — data-optional="src": 사진 묶음(사진 · 설명 · 번호). 안의 사진(data-src)이 하나도 없으면 글자가 남아 있어도 묶음째 지운다
    if (el.dataset.optional === "src") {
      const srcs = el.__srcs || [];
      if (srcs.length && !srcs.some(k => !!(cfg.src || {})[k])) el.remove();
      return;
    }
    const isSlot = n => n.hasAttribute("data-slot") || n.hasAttribute("data-src") || n.hasAttribute("data-repeat");
    const slots = isSlot(el) ? [el] : [...el.querySelectorAll("[data-slot],[data-src],[data-repeat]")];
    if (!slots.length) return;
    const filled = slots.some(n => n.hasAttribute("data-src")
      ? !!(cfg.src || {})[n.dataset.src]
      : n.hasAttribute("data-repeat") && !n.hasAttribute("data-slot")
        ? [...n.children].some(c => c.textContent.trim())
        : !!n.textContent.trim());
    if (!filled) el.remove();
  });

  // 3b. slot — 미리보기에서 몇 개만 실제 값으로 바꿔 본다(렌더러는 전부 바꾼다)
  document.querySelectorAll("[data-slot]").forEach(el => {
    const v = (cfg.text || {})[el.dataset.slot];
    if (v != null) el.textContent = v;
  });

  // 4. width — 값(0~100)을 width:% 로. optional 다음에 적용한다.
  //    값이 없거나(null·undefined) 숫자가 아니거나 범위 밖이면 **그 요소를 지운다**.
  //    박힌 폭을 남기면 안 된다 — 그게 v1.2가 고친 결함이다(R29-1).
  document.querySelectorAll("[data-width]").forEach(el => {
    const raw = (cfg.width || {})[el.dataset.width];
    const v = raw === null || raw === undefined || raw === "" ? NaN : Number(raw);
    if (!Number.isFinite(v) || v < 0 || v > 100) { el.remove(); return; }
    el.style.width = v + "%";
    el.style.flex = "none";
  });

  return document.querySelectorAll("[data-repeat] > *").length;
};
